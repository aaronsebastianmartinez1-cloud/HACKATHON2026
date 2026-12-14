'use strict';
/**
 * Prueba de la persistencia MySQL/MariaDB (XAMPP): siembra, operación por la API y
 * recarga desde SQL. Lo cargado debe ser idéntico a la memoria (ida y vuelta sin pérdidas).
 * Usa una base temporal (trama_prueba) y se omite si MySQL no está encendido.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

process.env.DB_NAME = 'trama_prueba';
delete process.env.TRAMA_DB;

const RUNTIME = path.join(__dirname, '..', 'server', 'data', 'runtime.json');
const respaldo = fs.existsSync(RUNTIME) ? fs.readFileSync(RUNTIME) : null;
if (respaldo) fs.rmSync(RUNTIME);

const mysql = require('mysql2/promise');
const sql = require('../server/lib/sql');
const store = require('../server/lib/store');
const { servidor } = require('../server/index.js');
const pedidos = require('../server/services/pedidos');

const CLAVES = ['avisos', 'areas', 'usuarios', 'contactos', 'matriz', 'intents', 'procedimientos', 'pedidosSemilla', 'maquinas',
  'incidencias', 'consultas', 'auditoria', 'valoraciones', 'config', 'matrizVersion', 'seq'];
// intentos 0 / bloqueadoHasta null equivalen a no tenerlos (así los trata usuarios.js).
const foto = (db) => {
  const f = JSON.parse(JSON.stringify(Object.fromEntries(CLAVES.map((k) => [k, db[k]]))));
  for (const u of f.usuarios) { if (!u.intentos) delete u.intentos; if (u.bloqueadoHasta == null) delete u.bloqueadoHasta; }
  return f;
};

let admin = null;
let base;

test.before(async () => {
  const c = sql.config();
  try {
    admin = await mysql.createConnection({ host: c.host, port: c.port, user: c.user, password: c.password, connectTimeout: 2000 });
  } catch { return; }
  await admin.query('DROP DATABASE IF EXISTS trama_prueba');
  assert.match(await store.iniciar(), /sembrada/);
  pedidos.iniciar();
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${servidor.address().port}`; ok(); }));
});

test.after(async () => {
  servidor.close();
  await sql.cerrar();
  if (admin) { await admin.query('DROP DATABASE IF EXISTS trama_prueba'); await admin.end(); }
  fs.rmSync(RUNTIME, { force: true });
  if (respaldo) fs.writeFileSync(RUNTIME, respaldo);
});

async function llamar(ruta, { token, metodo = 'GET', cuerpo } = {}) {
  const res = await fetch(base + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: cuerpo && JSON.stringify(cuerpo)
  });
  return { status: res.status, datos: await res.json() };
}
const entrar = async (usuario) => (await llamar('/api/login', { metodo: 'POST', cuerpo: { usuario, clave: `${usuario}2026` } })).datos.token;

test('MySQL: siembra, operación y recarga sin pérdidas', async (t) => {
  if (!admin) return t.skip('MySQL/MariaDB no está encendido');
  const { db } = store;

  // La siembra reproduce exactamente los catálogos JSON.
  const semilla = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'data', f), 'utf8'));
  const copia = {};
  await sql.cargar(copia);
  assert.deepEqual(copia.intents, semilla('intents.json'));
  assert.deepEqual(copia.matriz, semilla('matriz.json'));
  assert.deepEqual(copia.maquinas, semilla('maquinas.json'));
  assert.deepEqual(copia.pedidosSemilla, semilla('pedidos.json'));
  assert.deepEqual(copia.areas, semilla('areas.json'));

  // Operación real por la API.
  const op = await entrar('operario');
  const sup = await entrar('supervisor');
  await llamar('/api/login', { metodo: 'POST', cuerpo: { usuario: 'nadie', clave: 'x' } });
  const inc = await llamar('/api/incidencias', { token: op, metodo: 'POST', cuerpo: { tipo: 'maquina', maquina: 'MQ-COS-04', descripcion: 'Ruido fuerte en el motor' } });
  assert.equal(inc.status, 200);
  const cs = await llamar('/api/consultas', { token: op, metodo: 'POST', cuerpo: { texto: 'No encuentro el procedimiento de remallado' } });
  await llamar(`/api/consultas/${cs.datos.id}`, { token: sup, metodo: 'PATCH', cuerpo: { estado: 'atendida', nota: 'Se agregará' } });
  await llamar('/api/sistema', { token: sup, metodo: 'PATCH', cuerpo: { aviso: 'Cambio de turno 14:00', simulacion: false } });
  await llamar('/api/sistema', { token: sup, metodo: 'PATCH', cuerpo: { aviso: 'Charla de seguridad 15:00' } });
  const proc = db.procedimientos.find((p) => p.id === 'PR-COS-001');
  await llamar('/api/procedimientos/PR-COS-001', { token: sup, metodo: 'PUT', cuerpo: { titulo: proc.titulo, pasos: proc.pasos.slice(0, 3), palabrasClave: ['aguja', 'cambio'] } });
  await llamar('/api/contactos/C-TEJ-SUP', { token: sup, metodo: 'PUT', cuerpo: { nombre: 'Marco Villanueva R.', anexo: '1199', turno: 'Tarde' } });
  await llamar('/api/usuarios/U01', { token: sup, metodo: 'PATCH', cuerpo: { turno: 'Noche' } });
  pedidos.simularAvance();
  await store.guardarYa();

  // Recarga desde SQL: debe coincidir con la memoria.
  const recarga = {};
  await sql.cargar(recarga);
  const a = foto(recarga), b = foto(db);
  for (const k of CLAVES) assert.deepEqual(a[k], b[k], `difiere: ${k}`);

  // Integridad referencial y cardinalidades en la base.
  const q = async (s, p) => (await admin.query(s, p))[0];
  await admin.query('USE trama_prueba');
  const [fila] = await q('SELECT i.maquina_id, m.area_id, c.cargo FROM incidencias i JOIN maquinas m ON m.id = i.maquina_id JOIN contactos c ON c.id = i.notificado_id WHERE i.id = ?', [inc.datos.id]);
  assert.equal(fila.maquina_id, 'MQ-COS-04');
  assert.equal(fila.area_id, 'costura');
  assert.equal((await q('SELECT COUNT(*) n FROM procedimiento_pasos WHERE procedimiento_id = ?', ['PR-COS-001']))[0].n, 3);
  assert.equal((await q('SELECT COUNT(*) n FROM avisos'))[0].n, 2, 'el historial de avisos se conserva');
  assert.equal((await q('SELECT COUNT(*) n FROM avisos WHERE vigente = 1'))[0].n, 1, 'solo un aviso vigente');
  assert.equal((await q("SELECT COUNT(*) n FROM auditoria WHERE usuario_id IS NULL AND nombre = 'nadie'"))[0].n, 1);
  assert.equal((await q('SELECT COUNT(*) n FROM pedido_etapas'))[0].n, db.pedidosSemilla.length * db.areas.length);
  await assert.rejects(q("INSERT INTO incidencias (id, fecha, usuario_id, tipo_id, area_id, notificado_id, descripcion) VALUES ('IN-9999', NOW(), 'U99', 'maquina', 'costura', 'C-ALM', 'x')"), /foreign key/i);
  await assert.rejects(q("UPDATE tipos_incidencia SET responsable_contacto_id = 'C-ALM' WHERE id = 'maquina'"), /CONSTRAINT/i);
});
