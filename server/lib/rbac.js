'use strict';
/**
 * Control de acceso por rol y área (sección 4, RNF02).
 * Toda ruta de consulta —pantallas y mini-chat— pasa por estas funciones.
 *
 * Tres roles:
 *  - Operario: ejecuta. Consulta procedimientos de su área, reporta incidencias y contacta
 *    responsables. No ve pedidos.
 *  - Supervisor: controla el sistema. Además de su área, administra usuarios, contenido,
 *    responsables, consultas sin respuesta, avisos y parámetros del sistema; revisa la auditoría.
 *  - Planeamiento: planifica. Visión global de pedidos, clientes, riesgo y carga de planta.
 */
const { db } = require('./store');
const { HttpError } = require('./errors');

const ROLES = {
  operario: 'Operario',
  supervisor: 'Supervisor',
  planeamiento: 'Planeamiento'
};

const PERMISOS = {
  operario: ['reportar'],
  supervisor: [
    'pedidos', 'reportar', 'carga_area', 'panel', 'incidencias_ver', 'consultas_ver', 'maquinas_qr',
    // Control del sistema
    'control', 'usuarios', 'sistema', 'contenido', 'editar_contenido', 'consultas_gestionar', 'auditoria'
  ],
  planeamiento: ['pedidos', 'reportar', 'ver_cliente', 'carga_total', 'panel', 'riesgo', 'incidencias_ver', 'consultas_ver', 'maquinas_qr']
};

const todas = () => db.areas.map((a) => a.id);
const vinculadas = (id) => db.areas.find((a) => a.id === id)?.vinculadas || [];
const puede = (u, permiso) => (PERMISOS[u.rol] || []).includes(permiso);

/** Procedimientos: operario su área; supervisor (administra el contenido) y planeamiento, todas. */
function areasProcedimientos(u) {
  if (u.rol === 'operario') return [u.area, 'general'];
  return [...todas(), 'general'];
}

/** Pedidos: el operario no los ve; supervisor su área; planeamiento todos. */
function areasPedidos(u) {
  if (u.rol === 'supervisor') return [u.area];
  if (u.rol === 'planeamiento') return todas();
  return [];
}

/** Matriz de responsables: operario su línea; supervisor (la mantiene) y planeamiento, completa. */
function areasResponsables(u) {
  if (u.rol === 'operario') return [u.area];
  return todas();
}

function contactoPorDefecto(u) {
  return {
    operario: 'tu supervisor de área',
    supervisor: 'Planeamiento',
    planeamiento: 'la Supervisión de área'
  }[u.rol] || 'tu supervisor de área';
}

/** Respuesta de acceso restringido: no revela si el dato existe (sección 4.2). */
function restringido(u, contacto) {
  return new HttpError(403, {
    restringido: true,
    mensaje: `No tienes acceso a esa información. Contacta a ${contacto || contactoPorDefecto(u)}.`
  });
}

function exigir(u, permiso, contacto) {
  if (!puede(u, permiso)) throw restringido(u, contacto);
}

module.exports = {
  ROLES, PERMISOS, puede, exigir, restringido, contactoPorDefecto, vinculadas,
  areasProcedimientos, areasPedidos, areasResponsables
};
