'use strict';
/**
 * Administración de la base MySQL/MariaDB (XAMPP).
 *   npm run db:estado      → conexión y filas por tabla
 *   npm run db:reiniciar   → borra la base y la vuelve a sembrar desde los JSON (borra runtime.json)
 *   npm run db:exportar    → genera database/trama.sql (esquema + datos semilla) para importar en phpMyAdmin
 * Conexión: DB_HOST, DB_PORT, DB_USER, DB_PASS, DB_NAME (por defecto 127.0.0.1:3306, root sin clave, base «trama»).
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const RAIZ = path.join(__dirname, '..');
const RUNTIME = path.join(RAIZ, 'server', 'data', 'runtime.json');
const accion = process.argv[2];

async function conexion(cfg) {
  try {
    return await mysql.createConnection({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, connectTimeout: 3000, dateStrings: true });
  } catch (err) {
    console.error(`No hay conexión con MySQL en ${cfg.host}:${cfg.port} (${err.code || err.message}).\nEnciende MySQL en el panel de XAMPP y vuelve a intentar.`);
    process.exit(1);
  }
}

async function sembrar(nombre, { sinRuntime }) {
  process.env.DB_NAME = nombre;
  delete process.env.TRAMA_DB;
  if (sinRuntime) process.env.TRAMA_SIN_RUNTIME = '1';
  const store = require('../server/lib/store');
  require('../server/services/pedidos'); // genera el escenario de pedidos
  const modo = await store.iniciar();
  await store.guardarYa();
  await require('../server/lib/sql').cerrar();
  return modo;
}

async function main() {
  const sql = require('../server/lib/sql');
  const cfg = sql.config();
  const cx = await conexion(cfg);

  if (accion === 'estado') {
    const [tablas] = await cx.query(
      `SELECT table_name AS t, table_rows AS n FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE' ORDER BY table_name`, [cfg.database]);
    if (!tablas.length) console.log(`La base «${cfg.database}» no existe o está vacía. Se crea sola al iniciar TRAMA (npm start).`);
    else {
      console.log(`Base «${cfg.database}» en ${cfg.host}:${cfg.port}`);
      for (const { t } of tablas) {
        const [[{ n }]] = await cx.query(`SELECT COUNT(*) AS n FROM \`${cfg.database}\`.\`${t}\``);
        console.log(`  ${t.padEnd(26)} ${n}`);
      }
    }
  } else if (accion === 'reiniciar') {
    await cx.query(`DROP DATABASE IF EXISTS \`${cfg.database}\``);
    fs.rmSync(RUNTIME, { force: true });
    await cx.end();
    console.log(`Base «${cfg.database}» recreada: ${await sembrar(cfg.database, { sinRuntime: true })}`);
    return;
  } else if (accion === 'exportar') {
    const tmp = 'trama_exportacion';
    await cx.query(`DROP DATABASE IF EXISTS ${tmp}`);
    await sembrar(tmp, { sinRuntime: true });
    const out = await volcar(cx, tmp);
    await cx.query(`DROP DATABASE IF EXISTS ${tmp}`);
    fs.writeFileSync(path.join(RAIZ, 'database', 'trama.sql'), out);
    console.log('Generado database/trama.sql (esquema + datos semilla). Impórtalo en phpMyAdmin › Importar.');
  } else {
    console.log('Uso: node tools/db.js estado | reiniciar | exportar');
  }
  await cx.end();
}

/** Volcado: esquema (esquema.sql) + INSERT de cada tabla en orden padre → hijo. */
async function volcar(cx, bd) {
  const { TABLAS } = require('../server/lib/sql');
  const lineas = [
    '-- TRAMA · Textil del Valle — base de datos completa (esquema + datos semilla)',
    '-- Importar en phpMyAdmin (pestaña Importar) o: mysql -u root < database/trama.sql',
    '-- Contraseñas guardadas con scrypt + sal (no en texto plano).',
    '',
    'CREATE DATABASE IF NOT EXISTS trama CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;',
    'USE trama;',
    '',
    fs.readFileSync(path.join(RAIZ, 'database', 'esquema.sql'), 'utf8'),
    '',
    '-- ---------------------------------------------------------------------',
    '-- DATOS SEMILLA (simulados)',
    '-- ---------------------------------------------------------------------',
    'SET FOREIGN_KEY_CHECKS = 0;',
    'START TRANSACTION;'
  ];
  for (const { t } of TABLAS) {
    const [filas] = await cx.query(`SELECT * FROM \`${bd}\`.\`${t}\``);
    if (!filas.length) continue;
    const cols = Object.keys(filas[0]);
    lineas.push('', `INSERT INTO ${t} (${cols.join(', ')}) VALUES`);
    lineas.push(filas.map((f) => `  (${cols.map((c) => cx.escape(f[c])).join(', ')})`).join(',\n') + ';');
  }
  lineas.push('', 'COMMIT;', 'SET FOREIGN_KEY_CHECKS = 1;', '');
  return lineas.join('\n');
}

main().catch((err) => { console.error(err.message); process.exit(1); });
