'use strict';
/**
 * Servicio de Procedimientos (RF01, RF04, RF05): búsqueda en lenguaje natural con umbral de
 * confianza, detalle versionado con fuente, y edición con historial (Supervisor).
 */
const { db, persistir, nombreArea } = require('../lib/store');
const { HttpError, solicitudInvalida } = require('../lib/errors');
const { tokens, puntuar } = require('../lib/text');
const rbac = require('../lib/rbac');
const audit = require('../lib/audit');
const consultas = require('./consultas');
const responsables = require('./responsables');

const UMBRAL = 0.5;
const DIA = 864e5;
const ICONOS_PASO = ['power', 'herramienta', 'aguja', 'tijera', 'carrete', 'telar', 'prenda', 'etiqueta', 'caja', 'gota',
  'termometro', 'regla', 'escudo', 'check', 'alerta', 'buscar', 'celular', 'persona', 'reloj', 'info'];

const indices = new Map();
function indice(p) {
  const clave = `${p.id}@${p.version}`;
  if (!indices.has(clave)) {
    indices.set(clave, [
      { t: new Set(tokens(p.titulo)), w: 1 },
      { t: new Set((p.palabrasClave || []).flatMap(tokens)), w: 1 },
      { t: new Set(p.pasos.flatMap((s) => tokens(s.texto))), w: 0.6 },
      { t: new Set(tokens(nombreArea(p.area))), w: 0.5 }
    ]);
  }
  return indices.get(clave);
}

const porActualizar = (p) => Date.now() - new Date(p.vigencia).getTime() > 365 * DIA;
const fuente = (p) => ({ doc: p.fuente, version: `v${p.version}`, fecha: p.vigencia });

function resumen(p, confianza) {
  return {
    id: p.id, titulo: p.titulo, area: p.area, areaNombre: p.area === 'general' ? 'Toda la planta' : nombreArea(p.area),
    version: p.version, vigencia: p.vigencia, estado: p.estado, pasosN: p.pasos.length,
    fuente: fuente(p), porActualizar: porActualizar(p),
    ...(confianza != null ? { confianza: +confianza.toFixed(2) } : {})
  };
}

const permitidos = (u) => {
  const areas = rbac.areasProcedimientos(u);
  return db.procedimientos.filter((p) => areas.includes(p.area));
};

/** Mejor coincidencia dentro del alcance del rol (uso del asistente). */
function mejor(u, consultaTokens) {
  let m = { p: null, conf: 0 };
  for (const p of permitidos(u)) {
    const c = puntuar(consultaTokens, indice(p));
    if (c > m.conf) m = { p, conf: c };
  }
  return m;
}

function buscar(u, q, { registrar = false } = {}) {
  const consulta = String(q ?? '').trim().slice(0, 200);
  const lista = permitidos(u);
  if (!consulta) {
    return { consulta: '', resultados: lista.map((p) => resumen(p)), suficiente: true, confianza: null, umbral: UMBRAL };
  }
  const qt = tokens(consulta);
  const resultados = lista
    .map((p) => ({ p, c: puntuar(qt, indice(p)) }))
    .filter((x) => x.c >= 0.25)
    .sort((a, b) => b.c - a.c)
    .slice(0, 8);
  const confianza = resultados[0]?.c || 0;
  const suficiente = confianza >= UMBRAL;

  let derivacion = null;
  if (!suficiente) {
    derivacion = {
      mensaje: 'No tengo información suficiente para responder con seguridad.',
      contacto: responsables.contactoDerivacion(u)
    };
    if (registrar) derivacion.consultaId = consultas.registrar(u, consulta, 'procedimientos').id;
  }
  const auditId = audit.registrar(u, {
    tipo: 'procedimiento-busqueda', consulta,
    fuente: suficiente ? fuente(resultados[0].p) : null,
    confianza: +confianza.toFixed(2),
    resultado: suficiente ? 'ok' : 'sin_respuesta'
  });
  return {
    consulta, umbral: UMBRAL, suficiente, confianza: +confianza.toFixed(2), derivacion, auditId,
    resultados: resultados.map((x) => resumen(x.p, x.c))
  };
}

function detalle(u, id) {
  const p = db.procedimientos.find((x) => x.id === id);
  const visible = p && rbac.areasProcedimientos(u).includes(p.area);
  if (!visible) {
    audit.registrar(u, { tipo: 'procedimiento', consulta: id, resultado: p ? 'restringido' : 'sin_datos' });
    if (!p && u.rol !== 'operario') throw new HttpError(404, { mensaje: 'Procedimiento no encontrado.' });
    throw rbac.restringido(u);
  }
  const auditId = audit.registrar(u, { tipo: 'procedimiento', consulta: id, fuente: fuente(p) });
  return {
    procedimiento: { ...resumen(p), pasos: p.pasos, palabrasClave: p.palabrasClave, historial: p.historial || [] },
    fuente: fuente(p),
    editable: rbac.puede(u, 'editar_contenido'),
    auditId
  };
}

function subirVersion(v) {
  const [mayor, menor = '0'] = String(v).split('.');
  return `${mayor}.${Number(menor) + 1}`;
}

/** Edición (Supervisor): guarda la versión anterior como obsoleta y publica una nueva vigente. */
function actualizar(u, id, datos) {
  rbac.exigir(u, 'editar_contenido');
  const p = db.procedimientos.find((x) => x.id === id);
  if (!p) throw new HttpError(404, { mensaje: 'Procedimiento no encontrado.' });

  const titulo = String(datos.titulo ?? '').trim();
  if (titulo.length < 5 || titulo.length > 120) throw solicitudInvalida('El título debe tener entre 5 y 120 caracteres.');
  if (!Array.isArray(datos.pasos) || datos.pasos.length < 1 || datos.pasos.length > 15) throw solicitudInvalida('Incluye entre 1 y 15 pasos.');
  const pasos = datos.pasos.map((s) => ({
    icono: ICONOS_PASO.includes(s?.icono) ? s.icono : 'info',
    texto: String(s?.texto ?? '').trim().slice(0, 200)
  }));
  if (pasos.some((s) => s.texto.length < 3)) throw solicitudInvalida('Cada paso necesita un texto.');
  const palabrasClave = (Array.isArray(datos.palabrasClave) ? datos.palabrasClave : [])
    .map((k) => String(k).trim().slice(0, 40)).filter(Boolean).slice(0, 20);

  p.historial = [{ version: p.version, vigencia: p.vigencia, estado: 'obsoleto' }, ...(p.historial || [])].slice(0, 10);
  Object.assign(p, {
    titulo, pasos, palabrasClave,
    version: subirVersion(p.version),
    vigencia: new Date().toISOString().slice(0, 10),
    estado: 'vigente'
  });
  persistir();
  audit.registrar(u, { tipo: 'edicion-procedimiento', consulta: id, fuente: fuente(p) });
  return detalle(u, id);
}

module.exports = { porActualizar, buscar, detalle, actualizar, mejor, resumen, fuente, UMBRAL, ICONOS_PASO };
