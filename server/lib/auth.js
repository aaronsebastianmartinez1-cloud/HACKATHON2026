'use strict';
/**
 * Autenticación básica:
 *  - Contraseñas guardadas como hash scrypt con sal propia (nunca en texto plano).
 *  - Token firmado de corta duración (sección 4.2): lleva rol, área y versión de sesión.
 *    Formato: base64url(payload).base64url(HMAC-SHA256)
 *  - La versión de sesión (sv) permite al Supervisor cerrar las sesiones de un usuario
 *    al desactivarlo, cambiar su área o restablecer su contraseña.
 */
const crypto = require('crypto');

const SECRETO = process.env.HILO_SECRET || crypto.randomBytes(32).toString('hex');
const DURACION_MS = 2 * 60 * 60 * 1000; // 2 horas

const firmarTexto = (texto) => crypto.createHmac('sha256', SECRETO).update(texto).digest('base64url');

function hashClave(clave, sal = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(clave), sal, 32).toString('hex');
  return { sal, hash };
}

function claveCorrecta(clave, { sal, hash }) {
  if (!sal || !hash) return false;
  const calculado = Buffer.from(hashClave(clave, sal).hash, 'hex');
  const guardado = Buffer.from(hash, 'hex');
  return calculado.length === guardado.length && crypto.timingSafeEqual(calculado, guardado);
}

function firmar(usuario) {
  const payload = Buffer.from(JSON.stringify({
    sub: usuario.id,
    rol: usuario.rol,
    area: usuario.area,
    sv: usuario.sv || 0,
    exp: Date.now() + DURACION_MS
  })).toString('base64url');
  return `${payload}.${firmarTexto(payload)}`;
}

function verificar(token) {
  if (!token || typeof token !== 'string') return null;
  const [payload, firma] = token.split('.');
  if (!payload || !firma) return null;
  const esperada = firmarTexto(payload);
  if (firma.length !== esperada.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))) return null;
  try {
    const datos = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return datos.exp > Date.now() ? datos : null;
  } catch {
    return null;
  }
}

module.exports = { firmar, verificar, hashClave, claveCorrecta, DURACION_MS };
