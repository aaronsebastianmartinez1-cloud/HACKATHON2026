'use strict';
/**
 * Almacén de datos simulados (RNF: sin conexión a sistemas reales).
 * Carga la semilla JSON y persiste los cambios de ejecución en data/runtime.json.
 * Si MySQL/MariaDB (XAMPP) está disponible, la fuente de verdad pasa a ser la base de datos
 * (lib/sql.js) y runtime.json queda como respaldo. Con TRAMA_DB=json se fuerza el modo archivo.
 */
const fs = require('fs');
const sql = require('./sql');
const path = require('path');

const DIR = path.join(__dirname, '..', 'data');
const RUNTIME = path.join(DIR, 'runtime.json');
const leer = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));

const db = {
  areas: leer('areas.json'),
  usuarios: leer('usuarios.json'),
  contactos: leer('contactos.json'),
  matriz: leer('matriz.json'),
  intents: leer('intents.json'),
  procedimientos: leer('procedimientos.json'),
  pedidosSemilla: leer('pedidos.json'),
  maquinas: leer('maquinas.json'),
  consultas: [],
  auditoria: [],
  incidencias: [],
  valoraciones: [],
  avisos: [], // historial de avisos de turno (el vigente está en config.aviso)
  matrizVersion: { version: 3, fecha: '2026-12-01' },
  // Controles del sistema que administra el Supervisor.
  config: { simulacion: true, asistente: true, aviso: null },
  seq: { consulta: 1, auditoria: 1, incidencia: 1 }
};

// Datos que cambian durante el uso y se conservan entre reinicios.
const PERSISTENTES = ['usuarios', 'config', 'procedimientos', 'contactos', 'consultas', 'auditoria', 'incidencias', 'valoraciones', 'avisos', 'matrizVersion', 'seq'];

try {
  if (process.env.TRAMA_SIN_RUNTIME) throw new Error('solo semilla');
  const guardado = JSON.parse(fs.readFileSync(RUNTIME, 'utf8'));
  for (const k of PERSISTENTES) if (guardado[k] !== undefined) db[k] = guardado[k];
} catch { /* primera ejecución: se usa la semilla */ }

let pendiente = null;
function persistir() {
  clearTimeout(pendiente);
  pendiente = setTimeout(() => {
    const salida = {};
    for (const k of PERSISTENTES) salida[k] = db[k];
    fs.writeFile(RUNTIME, JSON.stringify(salida), (err) => err && console.error('No se pudo guardar runtime.json', err));
    sql.sincronizar(db);
  }, 300);
}

/** Fuerza el guardado pendiente (útil al cerrar y en pruebas). */
async function guardarYa() {
  if (pendiente) { clearTimeout(pendiente); pendiente = null; }
  await sql.sincronizar(db);
}

/**
 * Arranque de la persistencia: intenta MySQL; si la base está vacía la siembra con los
 * datos actuales, si no, carga todo desde ella. Devuelve 'mysql' o 'json'.
 */
async function iniciar() {
  if ((process.env.TRAMA_DB || '').toLowerCase() === 'json') return 'json';
  if (!(await sql.conectar(require('./rbac').ROLES))) return 'json';
  try {
    if (await sql.vacia()) {
      await sql.sincronizar(db);
      if (!(await sql.vacia())) return 'mysql (base sembrada)';
      throw new Error('no se pudo sembrar la base');
    }
    await sql.cargar(db);
    return 'mysql';
  } catch (err) {
    await sql.cerrar().catch(() => {});
    throw err;
  }
}

const area = (id) => db.areas.find((a) => a.id === id) || null;
const nombreArea = (id) => (id === 'general' || id === 'planta') ? 'Planta' : (area(id)?.nombre || '—');
const siguienteId = (clave, prefijo) => prefijo + String(db.seq[clave]++).padStart(4, '0');

module.exports = { db, persistir, guardarYa, iniciar, area, nombreArea, siguienteId };
