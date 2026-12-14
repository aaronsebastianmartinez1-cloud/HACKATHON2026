'use strict';
/**
 * Usuarios y acceso (RF07):
 *  - Login básico con usuario y contraseña. Tras 5 intentos fallidos la cuenta se bloquea
 *    15 minutos; el Supervisor puede desbloquearla antes.
 *  - Cada usuario puede cambiar su contraseña.
 *  - El Supervisor activa o desactiva cuentas, cambia área y turno del Operario y restablece
 *    contraseñas. Cada uno de esos cambios cierra las sesiones abiertas del usuario.
 */
const crypto = require('crypto');
const { db, persistir, nombreArea } = require('../lib/store');
const { HttpError, solicitudInvalida } = require('../lib/errors');
const auth = require('../lib/auth');
const rbac = require('../lib/rbac');
const audit = require('../lib/audit');

const MAX_INTENTOS = 5;
const BLOQUEO_MS = 15 * 60 * 1000;
const TURNOS = ['Mañana', 'Tarde', 'Noche'];
const CREDENCIALES = 'Usuario o contraseña incorrectos.';

const porId = (id) => db.usuarios.find((u) => u.id === id);
const porUsuario = (nombre) => db.usuarios.find((u) => u.usuario === String(nombre ?? '').trim().toLowerCase());
const bloqueado = (u) => Boolean(u.bloqueadoHasta && u.bloqueadoHasta > Date.now());

function perfil(u) {
  return {
    usuario: {
      id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, rolNombre: rbac.ROLES[u.rol],
      area: u.area, areaNombre: u.area ? nombreArea(u.area) : null, turno: u.turno,
      permisos: rbac.PERMISOS[u.rol]
    },
    areas: db.areas.map((a) => ({ id: a.id, nombre: a.nombre, icono: a.icono })),
    sistema: { asistente: db.config.asistente }
  };
}

function login({ usuario, clave }) {
  const nombre = String(usuario ?? '').trim();
  if (!nombre || !clave) throw solicitudInvalida('Ingresa tu usuario y tu contraseña.');
  const u = porUsuario(nombre);
  const anonimo = { id: null, nombre: nombre.slice(0, 40), rol: null, area: null };

  if (!u) {
    audit.registrar(anonimo, { tipo: 'acceso', consulta: 'Inicio de sesión', resultado: 'fallido' });
    throw new HttpError(401, { mensaje: CREDENCIALES });
  }
  if (bloqueado(u)) {
    audit.registrar(u, { tipo: 'acceso', consulta: 'Inicio de sesión', resultado: 'bloqueado' });
    const min = Math.ceil((u.bloqueadoHasta - Date.now()) / 60000);
    throw new HttpError(423, { mensaje: `Cuenta bloqueada por intentos fallidos. Intenta en ${min} min o pide a tu supervisor que la desbloquee.` });
  }
  if (!auth.claveCorrecta(clave, u.clave)) {
    u.intentos = (u.intentos || 0) + 1;
    if (u.intentos >= MAX_INTENTOS) { u.bloqueadoHasta = Date.now() + BLOQUEO_MS; u.intentos = 0; }
    persistir();
    audit.registrar(u, { tipo: 'acceso', consulta: 'Inicio de sesión', resultado: 'fallido' });
    const quedan = u.bloqueadoHasta > Date.now() ? 0 : MAX_INTENTOS - u.intentos;
    throw new HttpError(401, { mensaje: quedan ? `${CREDENCIALES} Te quedan ${quedan} intentos.` : 'Cuenta bloqueada por 15 minutos tras 5 intentos fallidos.' });
  }
  if (!u.activo) {
    audit.registrar(u, { tipo: 'acceso', consulta: 'Inicio de sesión', resultado: 'inactivo' });
    throw new HttpError(403, { mensaje: 'Tu cuenta está desactivada. Contacta a tu supervisor.' });
  }

  Object.assign(u, { intentos: 0, bloqueadoHasta: null, ultimoAcceso: new Date().toISOString() });
  persistir();
  audit.registrar(u, { tipo: 'acceso', consulta: 'Inicio de sesión' });
  return { token: auth.firmar(u), ...perfil(u) };
}

/** Valida la sesión de cada consulta: token vigente, cuenta activa y versión de sesión al día. */
function sesion(token) {
  const datos = auth.verificar(token);
  const u = datos && porId(datos.sub);
  if (!u || !u.activo || (u.sv || 0) !== (datos.sv || 0)) return null;
  // El rol y el área se toman del token firmado (sección 4.2).
  return { ...u, rol: datos.rol, area: datos.area };
}

function validarClave(nueva) {
  const c = String(nueva ?? '');
  if (c.length < 8 || c.length > 64) throw solicitudInvalida('La contraseña debe tener entre 8 y 64 caracteres.');
  if (!/[a-zA-Z]/.test(c) || !/\d/.test(c)) throw solicitudInvalida('La contraseña debe combinar letras y números.');
  return c;
}

function cambiarClave(user, { actual, nueva }) {
  const u = porId(user.id);
  if (!auth.claveCorrecta(actual ?? '', u.clave)) throw solicitudInvalida('La contraseña actual no es correcta.');
  const c = validarClave(nueva);
  if (c === actual) throw solicitudInvalida('La nueva contraseña debe ser distinta de la actual.');
  u.clave = auth.hashClave(c);
  u.sv = (u.sv || 0) + 1;
  persistir();
  audit.registrar(u, { tipo: 'cuenta', consulta: 'Cambio de contraseña' });
  return { mensaje: 'Contraseña actualizada.', token: auth.firmar(u), ...perfil(u) };
}

/* ---------------- Administración (Supervisor) ---------------- */

function vistaAdmin(u) {
  return {
    id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, rolNombre: rbac.ROLES[u.rol],
    area: u.area, areaNombre: u.area ? nombreArea(u.area) : null, turno: u.turno,
    activo: u.activo, bloqueado: bloqueado(u), intentos: u.intentos || 0,
    ultimoAcceso: u.ultimoAcceso || null
  };
}

function listar(user) {
  rbac.exigir(user, 'usuarios');
  return { usuarios: db.usuarios.map(vistaAdmin), areas: db.areas.map((a) => ({ id: a.id, nombre: a.nombre })), turnos: TURNOS };
}

function objetivo(user, id) {
  rbac.exigir(user, 'usuarios');
  const u = porId(id);
  if (!u) throw new HttpError(404, { mensaje: 'Usuario no encontrado.' });
  return u;
}

function actualizar(user, id, { activo, area, turno, desbloquear }) {
  const u = objetivo(user, id);
  const cambios = [];
  let cerrarSesiones = false;

  if (activo !== undefined && Boolean(activo) !== u.activo) {
    if (u.id === user.id) throw solicitudInvalida('No puedes desactivar tu propia cuenta.');
    u.activo = Boolean(activo);
    cambios.push(u.activo ? 'activada' : 'desactivada');
    cerrarSesiones = true;
  }
  if (area !== undefined && area !== u.area) {
    if (u.rol !== 'operario') throw solicitudInvalida('Solo se puede reasignar el área de un Operario.');
    if (!db.areas.some((a) => a.id === area)) throw solicitudInvalida('Área no válida.');
    u.area = area;
    cambios.push(`área ${nombreArea(area)}`);
    cerrarSesiones = true;
  }
  if (turno !== undefined && turno !== u.turno) {
    if (!TURNOS.includes(turno)) throw solicitudInvalida('Turno no válido.');
    u.turno = turno;
    cambios.push(`turno ${turno}`);
  }
  if (desbloquear && (u.bloqueadoHasta || u.intentos)) {
    Object.assign(u, { bloqueadoHasta: null, intentos: 0 });
    cambios.push('desbloqueada');
  }
  if (!cambios.length) return { usuario: vistaAdmin(u), mensaje: 'Sin cambios.' };

  if (cerrarSesiones) u.sv = (u.sv || 0) + 1;
  persistir();
  audit.registrar(user, { tipo: 'admin-usuario', consulta: `${u.usuario}: ${cambios.join(', ')}` });
  return { usuario: vistaAdmin(u), mensaje: `Cuenta de ${u.nombre}: ${cambios.join(', ')}.` };
}

/** Genera una contraseña temporal; se muestra una sola vez al Supervisor. */
function restablecerClave(user, id) {
  const u = objetivo(user, id);
  if (u.id === user.id) throw solicitudInvalida('Para tu propia cuenta usa «Cambiar contraseña» en tu perfil.');
  const temporal = `trama${crypto.randomInt(1000, 10000)}${crypto.randomBytes(2).toString('hex')}`;
  u.clave = auth.hashClave(temporal);
  Object.assign(u, { sv: (u.sv || 0) + 1, bloqueadoHasta: null, intentos: 0 });
  persistir();
  audit.registrar(user, { tipo: 'admin-usuario', consulta: `${u.usuario}: contraseña restablecida` });
  return { usuario: vistaAdmin(u), temporal, mensaje: `Entrega a ${u.nombre} esta contraseña temporal. Podrá cambiarla en su perfil.` };
}

module.exports = { login, sesion, perfil, cambiarClave, listar, actualizar, restablecerClave };
