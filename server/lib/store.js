'use strict';
/**
 * Almacén de datos simulados (RNF: sin conexión a sistemas reales).
 * Carga la semilla JSON y persiste los cambios de ejecución en data/runtime.json.
 */
const fs = require('fs');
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
  matrizVersion: { version: 3, fecha: '2026-12-01' },
  // Controles del sistema que administra el Supervisor.
  config: { simulacion: true, asistente: true, aviso: null },
  seq: { consulta: 1, auditoria: 1, incidencia: 1 }
};

// Datos que cambian durante el uso y se conservan entre reinicios.
const PERSISTENTES = ['usuarios', 'config', 'procedimientos', 'contactos', 'consultas', 'auditoria', 'incidencias', 'valoraciones', 'matrizVersion', 'seq'];

try {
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
  }, 300);
}

const area = (id) => db.areas.find((a) => a.id === id) || null;
const nombreArea = (id) => (id === 'general' || id === 'planta') ? 'Planta' : (area(id)?.nombre || '—');
const siguienteId = (clave, prefijo) => prefijo + String(db.seq[clave]++).padStart(4, '0');

module.exports = { db, persistir, area, nombreArea, siguienteId };
