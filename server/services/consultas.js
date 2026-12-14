'use strict';
/**
 * Consultas sin respuesta (RF05, FS04): cola que atiende el Supervisor (Planeamiento la consulta).
 */
const { db, persistir, siguienteId } = require('../lib/store');
const { HttpError, solicitudInvalida } = require('../lib/errors');
const rbac = require('../lib/rbac');

function registrar(u, texto, origen) {
  const c = {
    id: siguienteId('consulta', 'CS-'),
    fecha: new Date().toISOString(),
    usuario: u.id, nombre: u.nombre, rol: u.rol, area: u.area,
    texto: String(texto).trim().slice(0, 300),
    origen,
    estado: 'pendiente',
    responsable: 'Supervisión',
    nota: ''
  };
  db.consultas.unshift(c);
  persistir();
  return c;
}

function crear(u, { texto, origen }) {
  const t = String(texto ?? '').trim();
  if (t.length < 3) throw solicitudInvalida('Escribe la consulta que no pudo resolverse.');
  const c = registrar(u, t, String(origen || 'manual').slice(0, 40));
  return { id: c.id, mensaje: `Registré tu consulta (${c.id}) para la Supervisión.` };
}

/** Operario solo registra; supervisor (las atiende) y planeamiento ven todas. */
function listar(u) {
  rbac.exigir(u, 'consultas_ver', 'tu supervisor de área');
  const lista = db.consultas;
  return {
    consultas: lista.slice(0, 200),
    pendientes: lista.filter((c) => c.estado === 'pendiente').length,
    gestionar: rbac.puede(u, 'consultas_gestionar')
  };
}

function actualizar(u, id, { estado, nota }) {
  rbac.exigir(u, 'consultas_gestionar');
  const c = db.consultas.find((x) => x.id === id);
  if (!c) throw new HttpError(404, { mensaje: 'Consulta no encontrada.' });
  if (estado && !['pendiente', 'atendida'].includes(estado)) throw solicitudInvalida('Estado no válido.');
  if (estado) c.estado = estado;
  if (nota !== undefined) c.nota = String(nota).slice(0, 300);
  c.atendidaPor = u.nombre;
  c.atendidaPorId = u.id;
  persistir();
  return { consulta: c };
}

module.exports = { registrar, crear, listar, actualizar };
