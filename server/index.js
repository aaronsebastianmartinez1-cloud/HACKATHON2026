'use strict';
/**
 * TRAMA · servidor sin dependencias externas.
 *  - Sirve la PWA (carpeta public/).
 *  - Expone la API segura /api/*: autenticación, control de acceso por rol y área, auditoría.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const store = require('./lib/store');
const { db, persistir } = store;
const { HttpError, solicitudInvalida } = require('./lib/errors');
const rbac = require('./lib/rbac');
const pedidos = require('./services/pedidos');
const procedimientos = require('./services/procedimientos');
const responsables = require('./services/responsables');
const consultas = require('./services/consultas');
const asistente = require('./services/asistente');
const usuarios = require('./services/usuarios');
const sistema = require('./services/sistema');
const maquinas = require('./services/maquinas');

const PUBLIC = path.resolve(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 8080;
const LIMITE_CUERPO = 64 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8'
};

const CSP = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:", "media-src 'self' blob:",
  "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com",
  "manifest-src 'self'", "worker-src 'self'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'"
].join('; ');

function cabecerasSeguridad(res) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
}

function json(res, status, cuerpo) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(cuerpo));
}

function leerCuerpo(req) {
  return new Promise((ok, ko) => {
    const partes = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > LIMITE_CUERPO) { ko(new HttpError(413, { mensaje: 'Solicitud demasiado grande.' })); req.destroy(); }
      else partes.push(c);
    });
    req.on('end', () => {
      if (!partes.length) return ok({});
      try { ok(JSON.parse(Buffer.concat(partes).toString('utf8'))); }
      catch { ko(solicitudInvalida('JSON no válido.')); }
    });
    req.on('error', ko);
  });
}

/* ---------------- Rutas de la API ---------------- */

const rutas = [];
function ruta(metodo, patron, fn, publica = false) {
  rutas.push({ metodo, re: new RegExp(`^/api${patron.replace(/:(\w+)/g, '(?<$1>[^/]+)')}/?$`), fn, publica });
}

// Acceso (RF07): login básico con usuario y contraseña.
ruta('POST', '/login', ({ body }) => usuarios.login(body), true);
ruta('GET', '/me', ({ user }) => usuarios.perfil(user));
ruta('PUT', '/me/clave', ({ user, body }) => usuarios.cambiarClave(user, body));
ruta('GET', '/aviso', () => sistema.aviso());

// Control del sistema (Supervisor): usuarios y parámetros
ruta('GET', '/usuarios', ({ user }) => usuarios.listar(user));
ruta('PATCH', '/usuarios/:id', ({ user, params, body }) => usuarios.actualizar(user, params.id, body));
ruta('POST', '/usuarios/:id/clave', ({ user, params }) => usuarios.restablecerClave(user, params.id));
ruta('GET', '/sistema', ({ user }) => sistema.obtener(user));
ruta('PATCH', '/sistema', ({ user, body }) => sistema.actualizar(user, body));

// Pedidos (RF02)
ruta('GET', '/pedidos', ({ user, query }) => pedidos.listar(user, { q: query.get('q') || '', filtro: query.get('filtro') || '' }));
ruta('GET', '/pedidos/:codigo', ({ user, params, query }) => pedidos.detalle(user, params.codigo, { seguimiento: query.get('seguimiento') === '1' }));
ruta('GET', '/carga', ({ user }) => pedidos.carga(user));

// Procedimientos (RF01, RF04, RF05)
ruta('GET', '/procedimientos', ({ user, query }) => procedimientos.buscar(user, query.get('q'), { registrar: query.get('registrar') === '1' }));
ruta('GET', '/procedimientos/:id', ({ user, params }) => procedimientos.detalle(user, params.id));
ruta('PUT', '/procedimientos/:id', ({ user, params, body }) => procedimientos.actualizar(user, params.id, body));

// Responsables (RF03, RF09, FS02)
ruta('GET', '/matriz', ({ user }) => responsables.matriz(user));
ruta('GET', '/responsables', ({ user, query }) => responsables.buscar(user, query.get('tipo'), query.get('area')));
ruta('GET', '/directorio', ({ user }) => responsables.directorio(user));
ruta('PUT', '/contactos/:id', ({ user, params, body }) => responsables.editarContacto(user, params.id, body));
ruta('GET', '/incidencias', ({ user }) => responsables.incidencias(user));
ruta('POST', '/incidencias', ({ user, body }) => responsables.reportar(user, body));

// Fichas de máquina por QR (valor agregado)
ruta('GET', '/maquinas', ({ user }) => maquinas.listar(user));
ruta('GET', '/maquinas/:id', ({ user, params }) => maquinas.detalle(user, params.id));

// Asistente (RF06)
ruta('GET', '/asistente/catalogo', ({ user }) => asistente.catalogo(user));
ruta('POST', '/asistente', ({ user, body }) => asistente.responder(user, body));

// Consultas sin respuesta (RF05, FS04)
ruta('GET', '/consultas', ({ user }) => consultas.listar(user));
ruta('POST', '/consultas', ({ user, body }) => consultas.crear(user, body));
ruta('PATCH', '/consultas/:id', ({ user, params, body }) => consultas.actualizar(user, params.id, body));

// Valoración (FS08) y auditoría (FS11)
ruta('POST', '/valoracion', ({ user, body }) => {
  const reg = db.auditoria.find((a) => a.id === body.auditId && a.usuario === user.id);
  if (!reg) throw solicitudInvalida('Respuesta no encontrada.');
  reg.util = Boolean(body.util);
  db.valoraciones.unshift({ auditId: reg.id, usuario: user.id, util: reg.util, fecha: new Date().toISOString() });
  persistir();
  return { ok: true };
});
ruta('GET', '/auditoria', ({ user }) => {
  rbac.exigir(user, 'auditoria');
  const registros = db.auditoria.slice(0, 300);
  const conValoracion = db.auditoria.filter((a) => a.util !== undefined);
  return {
    registros,
    resumen: {
      total: db.auditoria.length,
      sinRespuesta: db.auditoria.filter((a) => a.resultado === 'sin_respuesta').length,
      restringidas: db.auditoria.filter((a) => a.resultado === 'restringido').length,
      utiles: conValoracion.filter((a) => a.util).length,
      valoradas: conValoracion.length
    }
  };
});

async function atenderApi(req, res, url) {
  const r = rutas.find((x) => x.metodo === req.method && x.re.test(url.pathname));
  if (!r) return json(res, 404, { mensaje: 'Ruta no encontrada.' });
  try {
    const params = {};
    for (const [k, v] of Object.entries(url.pathname.match(r.re).groups || {})) params[k] = decodeURIComponent(v);

    let user = null;
    if (!r.publica) {
      user = usuarios.sesion((req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
      if (!user) return json(res, 401, { mensaje: 'Tu sesión expiró o fue cerrada. Vuelve a ingresar.' });
    }
    const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await leerCuerpo(req) : {};
    json(res, 200, await r.fn({ user, params, query: url.searchParams, body }));
  } catch (e) {
    if (e instanceof HttpError) return json(res, e.status, e.body);
    console.error(e);
    json(res, 500, { mensaje: 'Ocurrió un error interno.' });
  }
}

/* ---------------- Archivos estáticos ---------------- */

function servirArchivo(res, archivo, status = 200) {
  const ext = path.extname(archivo).toLowerCase();
  res.writeHead(status, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    ...(path.basename(archivo) === 'sw.js' ? { 'Service-Worker-Allowed': '/' } : {})
  });
  fs.createReadStream(archivo).pipe(res);
}

function atenderEstatico(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { mensaje: 'Método no permitido.' });
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { return json(res, 400, { mensaje: 'Ruta no válida.' }); }
  if (rel === '/') rel = '/index.html';
  const archivo = path.resolve(PUBLIC, `.${rel}`);
  if (!archivo.startsWith(PUBLIC + path.sep)) return json(res, 403, { mensaje: 'Prohibido.' });
  fs.stat(archivo, (err, st) => {
    if (!err && st.isFile()) return servirArchivo(res, archivo);
    if (!path.extname(rel)) return servirArchivo(res, path.join(PUBLIC, 'index.html'));
    json(res, 404, { mensaje: 'No encontrado.' });
  });
}

const servidor = http.createServer((req, res) => {
  cabecerasSeguridad(res);
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) return atenderApi(req, res, url);
  atenderEstatico(req, res, url);
});

async function arrancar() {
  let modo;
  try {
    modo = await store.iniciar();
  } catch (err) {
    console.error(`  [SQL] Error al preparar la base de datos: ${err.message}\n  Se continúa con archivos JSON.`);
    modo = 'json';
  }
  pedidos.iniciar(); // la simulación arranca desde el escenario guardado
  persistir();
  setInterval(pedidos.simularAvance, 40000).unref();
  const cerrar = async () => { await store.guardarYa().catch(() => {}); process.exit(0); };
  process.on('SIGINT', cerrar);
  process.on('SIGTERM', cerrar);
  servidor.listen(PORT, '0.0.0.0', () => {
    const redes = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal);
    console.log(`\n  TRAMA listo en http://localhost:${PORT}`);
    console.log(modo.startsWith('mysql')
      ? `  Datos: MySQL/MariaDB · base «${process.env.DB_NAME || 'trama'}» (${modo === 'mysql' ? 'datos cargados' : 'creada y sembrada'})`
      : '  Datos: archivos JSON (MySQL no disponible o TRAMA_DB=json)');
    redes.forEach((i) => console.log(`  En la red local: http://${i.address}:${PORT}  (para instalar como PWA en el celular se requiere HTTPS)`));
    console.log('');
  });
}

if (require.main === module) arrancar();

module.exports = { servidor };
