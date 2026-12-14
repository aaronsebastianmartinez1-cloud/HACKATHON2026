'use strict';
/**
 * Persistencia en MySQL / MariaDB (XAMPP).
 *
 * Los servicios siguen trabajando sobre el objeto `db` en memoria (rápido y síncrono);
 * esta capa lo traduce a tablas normalizadas:
 *   - cargar():      SQL  → db   (al arrancar)
 *   - sincronizar(): db   → SQL  (tras cada cambio; solo las filas que cambiaron, en una transacción)
 * Si la base está vacía se siembra con los datos actuales (JSON semilla + runtime.json).
 */
const fs = require('fs');
const path = require('path');

const ESQUEMA = path.join(__dirname, '..', '..', 'database', 'esquema.sql');

let mysql = null;
try { mysql = require('mysql2/promise'); } catch { /* sin el paquete: modo JSON */ }

// ---------- conversiones ----------
const aSql = (v) => (v == null ? null : new Date(v).toISOString().replace('T', ' ').replace('Z', '')); // UTC, ms
const deSql = (s) => (s == null ? null : `${s.replace(' ', 'T')}Z`);
const bool = (v) => (v == null ? null : v ? 1 : 0);
const num = (v) => (v == null ? null : Number(v));
const area = (id) => (id === 'general' || id === 'planta' || !id ? null : id);

// ---------- memoria → filas (orden padre → hijo) ----------
// pk: columnas que identifican la fila (clave primaria o única).
// historica: nunca se borra en SQL aunque salga de la memoria (auditoría, valoraciones).
const TABLAS = [
  { t: 'roles', pk: ['id'], filas: ({ roles }) => Object.entries(roles).map(([id, nombre]) => ({ id, nombre })) },
  { t: 'areas', pk: ['id'], filas: (db) => db.areas.map((a, i) => ({ id: a.id, nombre: a.nombre, icono: a.icono, capacidad: a.capacidad, orden: i })) },
  { t: 'area_vinculada', pk: ['area_id', 'vinculada_id'], filas: (db) => db.areas.flatMap((a) => (a.vinculadas || []).map((v, i) => ({ area_id: a.id, vinculada_id: v, orden: i }))) },
  {
    t: 'usuarios', pk: ['id'],
    filas: (db) => db.usuarios.map((u) => ({
      id: u.id, usuario: u.usuario, nombre: u.nombre, rol_id: u.rol, area_id: area(u.area), turno: u.turno,
      activo: bool(u.activo), version_sesion: u.sv || 0, clave_sal: u.clave.sal, clave_hash: u.clave.hash,
      intentos: u.intentos || 0, bloqueado_hasta: u.bloqueadoHasta ? aSql(u.bloqueadoHasta) : null, ultimo_acceso: aSql(u.ultimoAcceso)
    }))
  },
  {
    t: 'contactos', pk: ['id'],
    filas: (db) => db.contactos.map((c, i) => ({ orden: i, id: c.id, nombre: c.nombre, cargo: c.cargo, funcion: c.rolKey, area_id: area(c.area), turno: c.turno, anexo: c.anexo, nivel: c.nivel }))
  },
  {
    t: 'tipos_incidencia', pk: ['id'],
    filas: (db) => Object.entries(db.matriz).map(([id, m], i) => {
      const esContacto = db.contactos.some((c) => c.id === m.responsable);
      return { id, etiqueta: m.etiqueta, icono: m.icono, responsable_funcion: esContacto ? null : m.responsable, responsable_contacto_id: esContacto ? m.responsable : null, responsable_texto: m.responsableTexto, orden: i };
    })
  },
  { t: 'escalamiento', pk: ['tipo_id', 'orden'], filas: (db) => Object.entries(db.matriz).flatMap(([id, m]) => m.escalamiento.map((c, i) => ({ tipo_id: id, orden: i, contacto_id: c }))) },
  {
    t: 'procedimientos', pk: ['id'],
    filas: (db) => db.procedimientos.map((p, i) => ({ orden: i, id: p.id, titulo: p.titulo, area_id: area(p.area), version: p.version, vigencia: p.vigencia, fuente: p.fuente, estado: p.estado }))
  },
  { t: 'procedimiento_pasos', pk: ['procedimiento_id', 'orden'], filas: (db) => db.procedimientos.flatMap((p) => p.pasos.map((s, i) => ({ procedimiento_id: p.id, orden: i, icono: s.icono, texto: s.texto }))) },
  { t: 'procedimiento_palabras', pk: ['procedimiento_id', 'orden'], filas: (db) => db.procedimientos.flatMap((p) => (p.palabrasClave || []).map((k, i) => ({ procedimiento_id: p.id, orden: i, palabra: k }))) },
  {
    t: 'procedimiento_historial', pk: ['procedimiento_id', 'version'],
    filas: (db) => db.procedimientos.flatMap((p) => {
      const vistas = new Set();
      return (p.historial || []).filter((h) => !vistas.has(h.version) && vistas.add(h.version))
        .map((h, i) => ({ procedimiento_id: p.id, version: h.version, vigencia: h.vigencia, estado: h.estado || 'obsoleto', orden: i }));
    })
  },
  { t: 'maquinas', pk: ['id'], filas: (db) => db.maquinas.map((m, i) => ({ orden: i, id: m.id, nombre: m.nombre, tipo: m.tipo, area_id: m.area, ubicacion: m.ubicacion })) },
  { t: 'maquina_procedimiento', pk: ['maquina_id', 'procedimiento_id'], filas: (db) => db.maquinas.flatMap((m) => m.procedimientos.map((p, i) => ({ maquina_id: m.id, procedimiento_id: p, orden: i }))) },
  {
    t: 'pedidos', pk: ['codigo'],
    filas: (db) => {
      const vivos = new Map((db.pedidos || []).map((p) => [p.codigo, p]));
      return db.pedidosSemilla.map((s, i) => {
        const p = vivos.get(s.codigo);
        const n = db.areas.length;
        return {
          orden: i, codigo: s.codigo, producto: s.producto, cantidad: s.cantidad, cliente: s.cliente,
          escenario_area_id: s.etapa < n ? db.areas[s.etapa].id : null,
          escenario_avance: s.avanceEtapa, escenario_dias: s.compromisoDias,
          en_espera: bool(Boolean(s.enEspera)), motivo_espera: s.motivoEspera || null,
          etapa_actual_id: p ? (p.etapa < n ? db.areas[p.etapa].id : null) : null,
          avance_etapa: p ? Math.round(Math.min(100, p.avanceEtapa) * 100) / 100 : 0,
          fecha_compromiso: p ? aSql(p.fechaCompromiso) : null,
          ultima_actualizacion: p ? aSql(p.ultimaActualizacion) : null
        };
      });
    }
  },
  {
    t: 'pedido_etapas', pk: ['pedido_codigo', 'area_id'],
    filas: (db) => (db.pedidos || []).flatMap((p) => (p.etapas || []).map((e) => ({ pedido_codigo: p.codigo, area_id: e.area, estado: e.estado, inicio: aSql(e.inicio), fin: aSql(e.fin) })))
  },
  {
    t: 'intents', pk: ['id'],
    filas: (db) => db.intents.map((x, i) => ({
      id: x.id, categoria: x.categoria, texto: x.texto, palabras: x.palabras, para_todos: bool((x.roles || []).includes('todos')),
      respuesta: x.respuesta ?? null, tipo_incidencia_id: x.tipoIncidencia ?? null, contacto_restringido: x.contactoRestringido ?? null,
      accion_tipo: x.accion?.tipo ?? null, accion_label: x.accion?.label ?? null, accion_valor: x.accion?.valor ?? null, orden: i
    }))
  },
  { t: 'intent_rol', pk: ['intent_id', 'rol_id'], filas: (db) => db.intents.flatMap((x) => (x.roles || []).filter((r) => r !== 'todos').map((r) => ({ intent_id: x.id, rol_id: r }))) },
  { t: 'intent_pasos', pk: ['intent_id', 'orden'], filas: (db) => db.intents.flatMap((x) => (x.pasos || []).map((s, i) => ({ intent_id: x.id, orden: i, icono: s.icono, texto: s.texto }))) },
  {
    t: 'incidencias', pk: ['id'],
    filas: (db) => db.incidencias.map((x) => ({ id: x.id, fecha: aSql(x.fecha), usuario_id: x.usuario, tipo_id: x.tipo, area_id: x.area, maquina_id: x.maquina || null, notificado_id: x.notificado, descripcion: x.descripcion }))
  },
  {
    t: 'consultas', pk: ['id'],
    filas: (db) => db.consultas.map((c) => ({
      id: c.id, fecha: aSql(c.fecha), usuario_id: c.usuario, area_id: area(c.area), texto: c.texto, origen: c.origen,
      estado: c.estado, responsable: c.responsable, nota: c.nota || '',
      atendida_por_id: c.atendidaPorId || (c.atendidaPor ? db.usuarios.find((u) => u.nombre === c.atendidaPor)?.id ?? null : null)
    }))
  },
  {
    t: 'auditoria', pk: ['id'], historica: true,
    filas: (db) => db.auditoria.map((a) => ({
      id: a.id, fecha: aSql(a.fecha), usuario_id: a.usuario, nombre: a.nombre || '', rol_id: a.rol || null, area_id: area(a.area),
      tipo: a.tipo, consulta: a.consulta, fuente: a.fuente, version: a.version, confianza: a.confianza ?? null, resultado: a.resultado,
      util: a.util === undefined ? null : bool(a.util)
    }))
  },
  {
    t: 'valoraciones', pk: ['auditoria_id', 'usuario_id', 'fecha'], historica: true,
    filas: (db, enSql) => {
      const existe = new Set([...db.auditoria.map((a) => a.id), ...(enSql.get('auditoria')?.keys() || [])]);
      return db.valoraciones.filter((v) => existe.has(v.auditId))
        .map((v) => ({ auditoria_id: v.auditId, usuario_id: v.usuario, util: bool(v.util), fecha: aSql(v.fecha) }));
    }
  },
  {
    t: 'sistema_config', pk: ['clave'],
    filas: (db) => [
      { clave: 'simulacion', valor: String(Boolean(db.config.simulacion)) },
      { clave: 'asistente', valor: String(Boolean(db.config.asistente)) },
      { clave: 'matriz_version', valor: String(db.matrizVersion.version) },
      { clave: 'matriz_fecha', valor: db.matrizVersion.fecha }
    ]
  },
  {
    // Historial de avisos; solo el que está en config.aviso queda vigente.
    t: 'avisos', pk: ['fecha'], historica: true,
    filas: (db) => {
      const actual = db.config.aviso;
      const lista = [...(db.avisos || [])];
      if (actual && !lista.some((a) => a.fecha === actual.fecha)) lista.unshift(actual);
      return lista.map((a) => ({
        texto: a.texto, autor_id: a.autorId || db.usuarios.find((u) => u.nombre === a.autor)?.id || null,
        fecha: aSql(a.fecha), vigente: bool(Boolean(actual && a.fecha === actual.fecha))
      }));
    }
  }
];

const clave = (spec, fila) => spec.pk.map((c) => fila[c]).join('\u0001');

// ---------- conexión ----------
let pool = null;
let roles = {};
let esMariaDB = true; // MySQL 8.0.19+ usa alias de fila en lugar de VALUES()
const enSql = new Map(); // tabla → Map(clave → JSON de la fila ya escrita)

const config = () => ({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASS || '',
  database: process.env.DB_NAME || 'trama'
});

/** Conecta, crea la base y las tablas si faltan. Devuelve false si MySQL no está disponible. */
async function conectar(rolesSistema) {
  roles = rolesSistema;
  if (!mysql) return false;
  const c = config();
  if (!/^\w+$/.test(c.database)) throw new Error('DB_NAME no válido');
  const opciones = { host: c.host, port: c.port, user: c.user, password: c.password, charset: 'utf8mb4', dateStrings: true, timezone: 'Z', connectTimeout: 3000,
    // MySQL 8+/9 (caching_sha2_password) sin TLS: pedir la clave pública del servidor.
    // Solo se activa con DB_CLAVE_PUBLICA=true, pensado para redes privadas (p. ej. Railway).
    allowPublicKeyRetrieval: process.env.DB_CLAVE_PUBLICA === 'true' };
  // En la nube la red interna puede tardar unos segundos en estar lista: se reintenta.
  const intentos = Number(process.env.DB_REINTENTOS || 5);
  let admin;
  for (let i = 1; !admin; i++) {
    try {
      admin = await mysql.createConnection({ ...opciones, multipleStatements: true });
    } catch (err) {
      console.error(`  [SQL] Sin conexión con ${c.host}:${c.port} (${err.code || err.message}) · intento ${i}/${intentos}`);
      if (i >= intentos) return false;
      await new Promise((ok) => setTimeout(ok, 2000));
    }
  }
  try {
    const [[{ v }]] = await admin.query('SELECT VERSION() AS v');
    esMariaDB = /mariadb/i.test(v);
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${c.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await admin.query(`USE \`${c.database}\``);
    await admin.query(fs.readFileSync(ESQUEMA, 'utf8'));
  } finally {
    await admin.end();
  }
  pool = mysql.createPool({ ...opciones, database: c.database, connectionLimit: 4 });
  return true;
}

const conectado = () => Boolean(pool);

async function vacia() {
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM usuarios');
  return n === 0;
}

// ---------- SQL → memoria ----------
async function cargar(db) {
  const q = async (sql, p) => (await pool.query(sql, p))[0];
  const agrupar = (filas, k) => filas.reduce((m, f) => (m.get(f[k]) || m.set(f[k], []).get(f[k])).push(f) && m, new Map());

  const areas = await q('SELECT * FROM areas ORDER BY orden');
  const vinc = agrupar(await q('SELECT * FROM area_vinculada ORDER BY area_id, orden'), 'area_id');
  db.areas = areas.map((a) => ({ id: a.id, nombre: a.nombre, icono: a.icono, capacidad: a.capacidad, vinculadas: (vinc.get(a.id) || []).map((v) => v.vinculada_id) }));
  const ordenArea = new Map(db.areas.map((a, i) => [a.id, i]));

  db.usuarios = (await q('SELECT * FROM usuarios ORDER BY id')).map((u) => {
    const r = { id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol_id, area: u.area_id, turno: u.turno, activo: Boolean(u.activo), sv: u.version_sesion, clave: { sal: u.clave_sal, hash: u.clave_hash } };
    if (u.intentos) r.intentos = u.intentos;
    if (u.bloqueado_hasta) r.bloqueadoHasta = Date.parse(deSql(u.bloqueado_hasta));
    if (u.ultimo_acceso) r.ultimoAcceso = deSql(u.ultimo_acceso);
    return r;
  });

  db.contactos = (await q('SELECT * FROM contactos ORDER BY orden, id')).map((c) => ({ id: c.id, nombre: c.nombre, cargo: c.cargo, rolKey: c.funcion, area: c.area_id || 'planta', turno: c.turno, anexo: c.anexo, nivel: c.nivel }));

  const esc = agrupar(await q('SELECT * FROM escalamiento ORDER BY tipo_id, orden'), 'tipo_id');
  db.matriz = {};
  for (const t of await q('SELECT * FROM tipos_incidencia ORDER BY orden')) {
    db.matriz[t.id] = { etiqueta: t.etiqueta, icono: t.icono, responsable: t.responsable_funcion || t.responsable_contacto_id, responsableTexto: t.responsable_texto, escalamiento: (esc.get(t.id) || []).map((e) => e.contacto_id) };
  }

  const pasos = agrupar(await q('SELECT * FROM procedimiento_pasos ORDER BY procedimiento_id, orden'), 'procedimiento_id');
  const palabras = agrupar(await q('SELECT * FROM procedimiento_palabras ORDER BY procedimiento_id, orden'), 'procedimiento_id');
  const hist = agrupar(await q('SELECT * FROM procedimiento_historial ORDER BY procedimiento_id, orden'), 'procedimiento_id');
  db.procedimientos = (await q('SELECT * FROM procedimientos ORDER BY orden, id')).map((p) => ({
    id: p.id, titulo: p.titulo, area: p.area_id || 'general', version: p.version, vigencia: p.vigencia, fuente: p.fuente, estado: p.estado,
    palabrasClave: (palabras.get(p.id) || []).map((k) => k.palabra),
    pasos: (pasos.get(p.id) || []).map((s) => ({ icono: s.icono, texto: s.texto })),
    historial: (hist.get(p.id) || []).map((h) => ({ version: h.version, vigencia: h.vigencia, estado: h.estado }))
  }));

  const mp = agrupar(await q('SELECT * FROM maquina_procedimiento ORDER BY maquina_id, orden'), 'maquina_id');
  db.maquinas = (await q('SELECT * FROM maquinas ORDER BY orden, id')).map((m) => ({ id: m.id, nombre: m.nombre, tipo: m.tipo, area: m.area_id, ubicacion: m.ubicacion, procedimientos: (mp.get(m.id) || []).map((x) => x.procedimiento_id) }));

  db.pedidosSemilla = (await q('SELECT * FROM pedidos ORDER BY orden, codigo')).map((p) => {
    const s = { codigo: p.codigo, producto: p.producto, cantidad: p.cantidad, etapa: p.escenario_area_id ? ordenArea.get(p.escenario_area_id) : db.areas.length, avanceEtapa: num(p.escenario_avance), cliente: p.cliente, compromisoDias: p.escenario_dias };
    if (p.en_espera) Object.assign(s, { enEspera: true, motivoEspera: p.motivo_espera });
    return s;
  });

  const iRoles = agrupar(await q('SELECT * FROM intent_rol'), 'intent_id');
  const iPasos = agrupar(await q('SELECT * FROM intent_pasos ORDER BY intent_id, orden'), 'intent_id');
  db.intents = (await q('SELECT * FROM intents ORDER BY orden')).map((x) => {
    const r = { id: x.id, categoria: x.categoria, texto: x.texto, roles: x.para_todos ? ['todos'] : (iRoles.get(x.id) || []).map((y) => y.rol_id).sort((a, b) => Object.keys(roles).indexOf(a) - Object.keys(roles).indexOf(b)), palabras: x.palabras };
    if (x.tipo_incidencia_id) r.tipoIncidencia = x.tipo_incidencia_id;
    if (x.contacto_restringido) r.contactoRestringido = x.contacto_restringido;
    if (x.respuesta != null) r.respuesta = x.respuesta;
    if (iPasos.has(x.id)) r.pasos = iPasos.get(x.id).map((s) => ({ icono: s.icono, texto: s.texto }));
    if (x.accion_tipo) r.accion = { tipo: x.accion_tipo, label: x.accion_label, ...(x.accion_valor != null && { valor: x.accion_valor }) };
    return r;
  });

  db.incidencias = (await q(`SELECT i.*, u.nombre, u.rol_id FROM incidencias i JOIN usuarios u ON u.id = i.usuario_id ORDER BY i.fecha DESC, i.id DESC`))
    .map((i) => ({ id: i.id, fecha: deSql(i.fecha), usuario: i.usuario_id, nombre: i.nombre, rol: i.rol_id, tipo: i.tipo_id, area: i.area_id, descripcion: i.descripcion, maquina: i.maquina_id, notificado: i.notificado_id }));

  db.consultas = (await q(`SELECT c.*, u.nombre, u.rol_id, a.nombre AS atendida FROM consultas c JOIN usuarios u ON u.id = c.usuario_id
                           LEFT JOIN usuarios a ON a.id = c.atendida_por_id ORDER BY c.fecha DESC, c.id DESC`))
    .map((c) => {
      const r = { id: c.id, fecha: deSql(c.fecha), usuario: c.usuario_id, nombre: c.nombre, rol: c.rol_id, area: c.area_id, texto: c.texto, origen: c.origen, estado: c.estado, responsable: c.responsable, nota: c.nota };
      if (c.atendida_por_id) Object.assign(r, { atendidaPor: c.atendida, atendidaPorId: c.atendida_por_id });
      return r;
    });

  db.auditoria = (await q('SELECT * FROM auditoria ORDER BY fecha DESC, id DESC LIMIT 2000')).map((a) => {
    const r = { id: a.id, fecha: deSql(a.fecha), usuario: a.usuario_id, nombre: a.nombre, rol: a.rol_id, area: a.area_id, tipo: a.tipo, consulta: a.consulta, fuente: a.fuente, version: a.version, confianza: num(a.confianza), resultado: a.resultado };
    if (a.util != null) r.util = Boolean(a.util);
    return r;
  });
  db.valoraciones = (await q('SELECT * FROM valoraciones ORDER BY fecha DESC, id DESC')).map((v) => ({ auditId: v.auditoria_id, usuario: v.usuario_id, util: Boolean(v.util), fecha: deSql(v.fecha) }));

  const cfg = Object.fromEntries((await q('SELECT * FROM sistema_config')).map((r) => [r.clave, r.valor]));
  const avisos = await q('SELECT a.*, u.nombre FROM avisos a LEFT JOIN usuarios u ON u.id = a.autor_id ORDER BY a.fecha DESC LIMIT 50');
  const vistaAviso = (a) => ({ texto: a.texto, autor: a.nombre || 'Supervisión', autorId: a.autor_id, fecha: deSql(a.fecha) });
  db.avisos = avisos.map(vistaAviso);
  const vigente = db.avisos[avisos.findIndex((a) => a.vigente)];
  db.config = {
    simulacion: cfg.simulacion !== 'false',
    asistente: cfg.asistente !== 'false',
    aviso: vigente || null
  };
  db.matrizVersion = { version: Number(cfg.matriz_version || 1), fecha: cfg.matriz_fecha || new Date().toISOString().slice(0, 10) };

  // Correlativos: siguen al mayor id guardado (no se repiten aunque la memoria recorte la auditoría).
  const siguiente = async (tabla, prefijo) => Number((await q(`SELECT COALESCE(MAX(CAST(SUBSTRING(id, ${prefijo.length + 1}) AS UNSIGNED)), 0) AS m FROM ${tabla}`))[0].m) + 1;
  db.seq = { consulta: await siguiente('consultas', 'CS-'), auditoria: await siguiente('auditoria', 'AU-'), incidencia: await siguiente('incidencias', 'IN-') };

  // Lo cargado ya está en SQL: se toma como punto de partida de las diferencias.
  enSql.clear();
  for (const spec of TABLAS) enSql.set(spec.t, new Map(spec.filas({ ...db, roles }, enSql).map((f) => [clave(spec, f), JSON.stringify(f)])));
}

// ---------- memoria → SQL ----------
let enCurso = null;
let otraVez = false;

/** Escribe en una transacción solo lo que cambió: altas/cambios (padre → hijo) y bajas (hijo → padre). */
async function escribir(db) {
  const actual = TABLAS.map((spec) => {
    const filas = spec.filas({ ...db, roles }, enSql);
    return { spec, filas: new Map(filas.map((f) => [clave(spec, f), f])) };
  });
  const cx = await pool.getConnection();
  try {
    await cx.beginTransaction();
    for (const { spec, filas } of actual) {
      const previas = enSql.get(spec.t) || new Map();
      const cambiadas = [...filas].filter(([k, f]) => previas.get(k) !== JSON.stringify(f)).map(([, f]) => f);
      for (let i = 0; i < cambiadas.length; i += 200) {
        const lote = cambiadas.slice(i, i + 200);
        const cols = Object.keys(lote[0]);
        const actualizar = cols.filter((c) => !spec.pk.includes(c));
        await cx.query(
          `INSERT INTO ${spec.t} (${cols.join(', ')}) VALUES ?${esMariaDB ? '' : ' AS nuevo'} ON DUPLICATE KEY UPDATE ${(actualizar.length ? actualizar : spec.pk).map((c) => (esMariaDB ? `${c} = VALUES(${c})` : `${c} = nuevo.${c}`)).join(', ')}`,
          [lote.map((f) => cols.map((c) => f[c]))]
        );
      }
    }
    for (const { spec, filas } of [...actual].reverse()) {
      if (spec.historica) continue;
      const sobran = [...(enSql.get(spec.t) || new Map()).keys()].filter((k) => !filas.has(k));
      for (const k of sobran) {
        const valores = k.split('\u0001');
        await cx.query(`DELETE FROM ${spec.t} WHERE ${spec.pk.map((c) => `${c} = ?`).join(' AND ')}`, valores);
      }
    }
    await cx.commit();
    for (const { spec, filas } of actual) {
      const previas = spec.historica ? (enSql.get(spec.t) || new Map()) : new Map();
      for (const [k, f] of filas) previas.set(k, JSON.stringify(f));
      enSql.set(spec.t, previas);
    }
  } catch (err) {
    await cx.rollback().catch(() => {});
    throw err;
  } finally {
    cx.release();
  }
}

/** Sincroniza; si llega otro cambio mientras escribe, vuelve a pasar al terminar. */
function sincronizar(db) {
  if (!pool) return Promise.resolve();
  if (enCurso) { otraVez = true; return enCurso; }
  enCurso = (async () => {
    do {
      otraVez = false;
      try { await escribir(db); } catch (err) { console.error('[SQL] No se pudo guardar:', err.message); break; }
    } while (otraVez);
    enCurso = null;
  })();
  return enCurso;
}

async function cerrar() {
  if (enCurso) await enCurso;
  if (pool) await pool.end();
  pool = null;
  enSql.clear();
}

module.exports = { conectar, conectado, vacia, cargar, sincronizar, cerrar, config, TABLAS };
