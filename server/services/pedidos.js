'use strict';
/**
 * Servicio de Pedidos (RF02, FS05, FS09): estado, etapa, avance, hilo por etapas y carga.
 * Los pedidos se generan con fechas relativas al arranque y avanzan solos (simulación).
 */
const { db, area, persistir } = require('../lib/store');
const { HttpError } = require('../lib/errors');
const rbac = require('../lib/rbac');
const audit = require('../lib/audit');

const DIA = 864e5;
const DURACION_ETAPA = 1.2 * DIA;
const N = () => db.areas.length;

const ESTADOS = { en_curso: 'En curso', retrasado: 'Retrasado', en_espera: 'En espera', completado: 'Completado' };
const RIESGOS = { a_tiempo: 'A tiempo', en_riesgo: 'En riesgo', retrasado: 'Retrasado', entregado: 'Entregado' };
const FUENTE = { doc: 'Registro de producción', version: 'v2' };
const ORDEN_ESTADO = { retrasado: 0, en_espera: 1, en_curso: 2, completado: 3 };

let pedidos = [];

const finDelDia = (t) => { const d = new Date(t); d.setHours(23, 59, 0, 0); return d.getTime(); };
const iso = (t) => (t == null ? null : new Date(t).toISOString());

function construirEtapas(p, ahora) {
  const inicioActual = p.etapa >= N() ? ahora - 0.5 * DIA : ahora - (p.avanceEtapa / 100) * DURACION_ETAPA;
  p.etapas = db.areas.map((a, i) => {
    if (i < p.etapa) {
      const fin = inicioActual - (p.etapa - 1 - i) * DURACION_ETAPA;
      return { area: a.id, estado: 'completado', inicio: iso(fin - DURACION_ETAPA), fin: iso(fin) };
    }
    if (i === p.etapa) return { area: a.id, estado: p.enEspera ? 'en_espera' : 'en_curso', inicio: iso(inicioActual), fin: null };
    return { area: a.id, estado: 'pendiente', inicio: null, fin: null };
  });
}

function iniciar() {
  const ahora = Date.now();
  pedidos = db.pedidosSemilla.map((s, i) => {
    const p = {
      ...s,
      ultimaActualizacion: ahora - (((i * 29) % 80) + 4) * 6e4,
      fechaCompromiso: finDelDia(ahora + s.compromisoDias * DIA)
    };
    construirEtapas(p, ahora);
    return p;
  });
  db.pedidos = pedidos; // estado vivo (se refleja en las tablas pedidos y pedido_etapas)
}

const restante = (p) => (p.etapa >= N() ? 0 : (N() - p.etapa - p.avanceEtapa / 100) * DURACION_ETAPA);
const avance = (p) => (p.etapa >= N() ? 100 : Math.round(((p.etapa + p.avanceEtapa / 100) / N()) * 100));

function estado(p) {
  if (p.etapa >= N()) return 'completado';
  if (p.enEspera) return 'en_espera';
  return Date.now() + restante(p) > p.fechaCompromiso ? 'retrasado' : 'en_curso';
}

function riesgo(p) {
  if (p.etapa >= N()) return 'entregado';
  const finEstimado = Date.now() + restante(p) + (p.enEspera ? DIA : 0);
  if (finEstimado > p.fechaCompromiso) return 'retrasado';
  if (p.fechaCompromiso - finEstimado < DIA) return 'en_riesgo';
  return 'a_tiempo';
}

/** Vista filtrada por rol: cliente y compromiso solo para Planeamiento (matriz 4.1). */
function vista(p, u) {
  const n = N();
  const e = estado(p);
  const conFechas = u.rol !== 'operario';
  const v = {
    codigo: p.codigo,
    producto: p.producto,
    cantidad: p.cantidad,
    etapa: p.etapa < n ? db.areas[p.etapa].id : null,
    etapaNombre: p.etapa < n ? db.areas[p.etapa].nombre : 'Despachado',
    avance: avance(p),
    avanceEtapa: p.etapa < n ? Math.round(p.avanceEtapa) : 100,
    estado: e,
    estadoNombre: ESTADOS[e],
    motivo: p.enEspera ? p.motivoEspera : null,
    ultimaActualizacion: iso(p.ultimaActualizacion),
    hilo: p.etapas.map((et) => ({
      area: et.area,
      nombre: area(et.area).nombre,
      estado: et.estado,
      ...(conFechas ? { inicio: et.inicio, fin: et.fin } : {})
    }))
  };
  if (rbac.puede(u, 'ver_cliente')) {
    const r = riesgo(p);
    Object.assign(v, { cliente: p.cliente, fechaCompromiso: iso(p.fechaCompromiso), riesgo: r, riesgoNombre: RIESGOS[r] });
  }
  return v;
}

function visibles(u) {
  if (!rbac.puede(u, 'pedidos')) throw rbac.restringido(u, 'Planeamiento');
  const areas = rbac.areasPedidos(u);
  return pedidos.filter((p) => (p.etapa < N() ? areas.includes(db.areas[p.etapa].id) : rbac.puede(u, 'ver_cliente')));
}

function normalizarCodigo(c) {
  const m = String(c ?? '').toUpperCase().match(/(\d{5})/);
  return m ? `PD-${m[1]}` : String(c ?? '').toUpperCase().trim().slice(0, 20);
}

/** Busca un pedido dentro del alcance; fuera de él responde igual que si no existiera (flujo E). */
function buscarVisible(u, codigo) {
  const cod = normalizarCodigo(codigo);
  const p = visibles(u).find((x) => x.codigo === cod);
  if (p) return p;
  if (u.rol === 'planeamiento') throw new HttpError(404, { mensaje: `No existe un pedido con el código ${cod}.`, codigo: cod });
  throw rbac.restringido(u);
}

const fuentePedido = (p) => ({ ...FUENTE, fecha: iso(p.ultimaActualizacion) });
const fuenteLista = (l) => ({ ...FUENTE, fecha: iso(l.reduce((m, p) => Math.max(m, p.ultimaActualizacion), 0) || Date.now()) });

function listar(u, { q = '', filtro = '' } = {}) {
  rbac.exigir(u, 'pedidos');
  let l = visibles(u);
  const texto = String(q).trim().toLowerCase();
  if (texto) l = l.filter((p) => p.codigo.toLowerCase().includes(texto) || p.producto.toLowerCase().includes(texto));
  if (filtro === 'activos') l = l.filter((p) => p.etapa < N());
  if (filtro === 'completados') l = l.filter((p) => p.etapa >= N());
  if (filtro === 'riesgo') {
    rbac.exigir(u, 'riesgo', 'Planeamiento');
    l = l.filter((p) => ['en_riesgo', 'retrasado'].includes(riesgo(p)));
  }
  l = [...l].sort((a, b) => ORDEN_ESTADO[estado(a)] - ORDEN_ESTADO[estado(b)] || avance(b) - avance(a));
  if (texto) audit.registrar(u, { tipo: 'pedido-busqueda', consulta: texto, fuente: fuenteLista(l) });
  return { pedidos: l.map((p) => vista(p, u)), total: l.length, fuente: fuenteLista(l) };
}

function detalle(u, codigo, { seguimiento = false } = {}) {
  try {
    rbac.exigir(u, 'pedidos');
    const p = buscarVisible(u, codigo);
    const fuente = fuentePedido(p);
    const auditId = audit.registrar(u, { tipo: seguimiento ? 'pedido-seguimiento' : 'pedido', consulta: codigo, fuente });
    return { pedido: vista(p, u), fuente, auditId };
  } catch (e) {
    audit.registrar(u, { tipo: 'pedido', consulta: codigo, resultado: e.status === 403 ? 'restringido' : 'sin_datos' });
    throw e;
  }
}

/** Carga por etapa: total para Planeamiento, resumen del área para Supervisor. */
function carga(u) {
  let alcance;
  if (rbac.puede(u, 'carga_total')) alcance = db.areas.map((a) => a.id);
  else if (rbac.puede(u, 'carga_area')) alcance = [u.area];
  else throw rbac.restringido(u, 'Planeamiento');

  const etapas = db.areas.filter((a) => alcance.includes(a.id)).map((a) => {
    const idx = db.areas.indexOf(a);
    const ps = pedidos.filter((p) => p.etapa === idx);
    const prendas = Math.round(ps.reduce((s, p) => s + p.cantidad * (1 - p.avanceEtapa / 100), 0));
    return {
      area: a.id, nombre: a.nombre, icono: a.icono,
      pedidos: ps.length, prendas, capacidad: a.capacidad,
      ocupacion: +(prendas / a.capacidad).toFixed(2),
      retrasados: ps.filter((p) => estado(p) === 'retrasado').length
    };
  });
  const max = Math.max(0, ...etapas.map((e) => e.ocupacion));
  etapas.forEach((e) => { e.critica = etapas.length > 1 && max > 0 && e.ocupacion === max; });

  const factor = alcance.length > 1 ? 1 : 0.7;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const tendencia = Array.from({ length: 14 }, (_, i) => ({
    fecha: iso(hoy.getTime() - (13 - i) * DIA),
    valor: Math.round((3600 + 520 * Math.sin(i / 2.1) + ((i * 137) % 420)) * factor)
  }));

  const fuente = { ...FUENTE, fecha: iso(Date.now()) };
  audit.registrar(u, { tipo: 'carga', consulta: alcance.length > 1 ? 'total' : u.area, fuente });
  return { alcance: alcance.length > 1 ? 'total' : 'area', etapas, tendencia, fuente };
}

/** Simulación: un pedido activo avanza cada cierto tiempo y puede cambiar de etapa. */
function simularAvance() {
  if (!db.config.simulacion) return; // pausada por el Supervisor
  const activos = pedidos.filter((p) => p.etapa < N() && !p.enEspera);
  if (!activos.length) return;
  const p = activos[Math.floor(Math.random() * activos.length)];
  const ahora = Date.now();
  p.avanceEtapa += 4 + Math.random() * 10;
  if (p.avanceEtapa >= 100) {
    Object.assign(p.etapas[p.etapa], { estado: 'completado', fin: iso(ahora) });
    p.etapa += 1;
    p.avanceEtapa = 0;
    if (p.etapa < N()) Object.assign(p.etapas[p.etapa], { estado: 'en_curso', inicio: iso(ahora) });
  }
  p.ultimaActualizacion = ahora;
  persistir();
}

iniciar();

module.exports = { iniciar, listar, detalle, carga, buscarVisible, vista, fuentePedido, simularAvance, ESTADOS };
