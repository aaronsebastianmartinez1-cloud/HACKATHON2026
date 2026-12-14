'use strict';
/**
 * Bitácora de auditoría (RNF09, FS11): usuario, rol, consulta, fuente, versión y confianza.
 */
const { db, persistir, siguienteId } = require('./store');

const LIMITE = 2000;

function registrar(u, { tipo, consulta, fuente = null, confianza = null, resultado = 'ok' }) {
  const r = {
    id: siguienteId('auditoria', 'AU-'),
    fecha: new Date().toISOString(),
    usuario: u.id,
    nombre: u.nombre,
    rol: u.rol,
    area: u.area,
    tipo,
    consulta: String(consulta ?? '').slice(0, 200),
    fuente: fuente ? fuente.doc : null,
    version: fuente ? fuente.version : null,
    confianza,
    resultado
  };
  db.auditoria.unshift(r);
  if (db.auditoria.length > LIMITE) db.auditoria.length = LIMITE;
  persistir();
  return r.id;
}

module.exports = { registrar };
