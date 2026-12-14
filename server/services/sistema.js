'use strict';
/**
 * Parámetros del sistema que controla el Supervisor:
 *  - Simulación de avance de pedidos (encendida o pausada).
 *  - Mini-chat asistente habilitado para Operario y Planeamiento.
 *  - Aviso de turno visible en el inicio de todos los usuarios.
 * Ninguno ejecuta acciones sobre la planta (RN03): solo cambian lo que TRAMA muestra.
 */
const { db, persistir } = require('../lib/store');
const { solicitudInvalida } = require('../lib/errors');
const rbac = require('../lib/rbac');
const audit = require('../lib/audit');
const { porActualizar } = require('./procedimientos');

function resumen() {
  const hoy = new Date().toISOString().slice(0, 10);
  const deHoy = db.auditoria.filter((a) => a.fecha.startsWith(hoy));
  return {
    usuariosActivos: db.usuarios.filter((u) => u.activo).length,
    usuariosTotal: db.usuarios.length,
    consultasPendientes: db.consultas.filter((c) => c.estado === 'pendiente').length,
    procedimientosPorActualizar: db.procedimientos.filter(porActualizar).length,
    incidenciasHoy: db.incidencias.filter((i) => i.fecha.startsWith(hoy)).length,
    accesosFallidosHoy: deHoy.filter((a) => a.tipo === 'acceso' && a.resultado !== 'ok').length
  };
}

function obtener(user) {
  rbac.exigir(user, 'sistema');
  return { config: db.config, resumen: resumen() };
}

function actualizar(user, { simulacion, asistente, aviso }) {
  rbac.exigir(user, 'sistema');
  const cambios = [];
  if (simulacion !== undefined && Boolean(simulacion) !== db.config.simulacion) {
    db.config.simulacion = Boolean(simulacion);
    cambios.push(`simulación ${db.config.simulacion ? 'reanudada' : 'pausada'}`);
  }
  if (asistente !== undefined && Boolean(asistente) !== db.config.asistente) {
    db.config.asistente = Boolean(asistente);
    cambios.push(`asistente ${db.config.asistente ? 'habilitado' : 'deshabilitado'}`);
  }
  if (aviso !== undefined) {
    const texto = String(aviso ?? '').trim();
    if (texto.length > 200) throw solicitudInvalida('El aviso admite hasta 200 caracteres.');
    db.config.aviso = texto ? { texto, autor: user.nombre, autorId: user.id, fecha: new Date().toISOString() } : null;
    if (db.config.aviso) { db.avisos.unshift(db.config.aviso); db.avisos.length = Math.min(db.avisos.length, 50); }
    cambios.push(texto ? 'aviso publicado' : 'aviso retirado');
  }
  if (cambios.length) {
    persistir();
    audit.registrar(user, { tipo: 'sistema', consulta: cambios.join(', ') });
  }
  return obtener(user);
}

/** Aviso de turno: visible para todos los roles. */
const aviso = () => {
  const a = db.config.aviso;
  return { aviso: a && { texto: a.texto, autor: a.autor, fecha: a.fecha } };
};

module.exports = { obtener, actualizar, aviso };
