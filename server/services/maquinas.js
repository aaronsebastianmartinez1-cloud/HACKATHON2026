'use strict';
/**
 * Ficha de máquina por QR (valor agregado de TRAMA).
 * Cada máquina lleva una etiqueta con un código QR. Al escanearla, el operario ve en una sola
 * pantalla: sus procedimientos, el bloqueo de energía obligatorio, a quién llamar si falla y
 * sus incidencias recientes, con el reporte de falla ya precargado.
 * Respeta el alcance por rol: el operario solo abre las máquinas de su área (RNF02).
 */
const { db, nombreArea } = require('../lib/store');
const rbac = require('../lib/rbac');
const audit = require('../lib/audit');
const procedimientos = require('./procedimientos');
const responsables = require('./responsables');

const DIA = 864e5;
const LOTO = 'PR-SST-001'; // bloqueo y etiquetado de energía: aplica a toda intervención

const porId = (id) => db.maquinas.find((m) => m.id === String(id ?? '').trim().toUpperCase());
const visible = (u, m) => rbac.areasProcedimientos(u).includes(m.area);

function incidenciasDe(m) {
  return db.incidencias.filter((i) => i.maquina === m.id);
}

/** Con incidencia en las últimas 24 h se marca «con aviso» (solo informa, no cambia el estado real). */
function estado(m) {
  const ultima = incidenciasDe(m)[0];
  const reciente = ultima && Date.now() - new Date(ultima.fecha).getTime() < DIA;
  return reciente ? { id: 'en_riesgo', nombre: 'Con aviso reciente' } : { id: 'completado', nombre: 'Sin avisos' };
}

function resumen(m) {
  return {
    id: m.id, nombre: m.nombre, tipo: m.tipo, area: m.area, areaNombre: nombreArea(m.area),
    ubicacion: m.ubicacion, estado: estado(m), incidencias: incidenciasDe(m).length
  };
}

function listar(u) {
  return { maquinas: db.maquinas.filter((m) => visible(u, m)).map(resumen), etiquetas: rbac.puede(u, 'maquinas_qr') };
}

function detalle(u, id) {
  const m = porId(id);
  if (!m || !visible(u, m)) {
    audit.registrar(u, { tipo: 'maquina', consulta: String(id).slice(0, 20), resultado: m ? 'restringido' : 'sin_datos' });
    throw rbac.restringido(u);
  }
  const procs = [...m.procedimientos, LOTO]
    .map((pid) => db.procedimientos.find((p) => p.id === pid))
    .filter((p) => p && rbac.areasProcedimientos(u).includes(p.area))
    .map((p) => ({ ...procedimientos.resumen(p), seguridad: p.id === LOTO }));
  const r = responsables.resolver(u, 'maquina', m.area);
  audit.registrar(u, { tipo: 'maquina', consulta: m.id, fuente: r.fuente });
  return {
    maquina: resumen(m),
    procedimientos: procs,
    responsable: r.responsable,
    escalamiento: r.escalamiento,
    recientes: incidenciasDe(m).slice(0, 3).map((i) => ({ id: i.id, fecha: i.fecha, descripcion: i.descripcion, nombre: i.nombre })),
    fuente: r.fuente
  };
}

module.exports = { listar, detalle, porId };
