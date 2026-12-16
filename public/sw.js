/**
 * TRAMA · service worker (11.3):
 *  - Precarga la estructura de la app.
 *  - Procedimientos: caché con revalidación.
 *  - Pedidos y demás consultas: red primero con respaldo en caché y sello de última actualización.
 */
const VERSION = 'trama-v6';
const SHELL = `${VERSION}-shell`;
const DATOS = `${VERSION}-datos`;
const FUENTES = `${VERSION}-fuentes`;

const ARCHIVOS = [
  '/', '/index.html', '/manifest.webmanifest',
  '/css/tokens.css', '/css/base.css', '/css/layout.css', '/css/components.css', '/css/chat.css', '/css/motion.css',
  '/js/app.js',
  '/js/core/api.js', '/js/core/dom.js', '/js/core/local.js', '/js/core/router.js', '/js/core/session.js',
  '/js/ui/icons.js', '/js/ui/components.js', '/js/ui/charts.js', '/js/ui/shell.js',
  '/js/features/chat.js', '/js/features/follow.js', '/js/features/install.js', '/js/features/recientes.js',
  '/js/features/scanner.js', '/js/features/voice.js',
  '/js/views/acceso.js', '/js/views/inicio.js', '/js/views/pedidos.js', '/js/views/procedimientos.js',
  '/js/views/responsables.js', '/js/views/perfil.js', '/js/views/panel.js', '/js/views/control.js',
  '/js/views/reportes.js', '/js/views/maquinas.js', '/js/ui/qr.js', '/img/tdv-logo.png', '/img/login-costura.jpg',
  '/vendor/barcode-detector.js', '/vendor/zxing_reader.wasm',
  '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Al cerrar sesión se borran los datos guardados en el dispositivo.
self.addEventListener('message', (e) => {
  if (e.data?.tipo === 'limpiar-datos') caches.delete(DATOS);
});

const sinConexion = () => new Response(
  JSON.stringify({ mensaje: 'Sin conexión y sin datos guardados para esta consulta.', sinRed: true }),
  { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
);

async function guardarConFecha(cache, req, res) {
  if (!res.ok) return;
  const h = new Headers(res.headers);
  h.set('X-Hilo-Fecha', new Date().toISOString());
  await cache.put(req, new Response(await res.clone().blob(), { status: res.status, statusText: res.statusText, headers: h }));
}

function marcarCache(res) {
  const h = new Headers(res.headers);
  h.set('X-Hilo-Cache', res.headers.get('X-Hilo-Fecha') || new Date().toISOString());
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

async function redPrimero(req) {
  const cache = await caches.open(DATOS);
  try {
    const res = await fetch(req);
    await guardarConFecha(cache, req, res);
    return res;
  } catch {
    const guardada = await cache.match(req);
    return guardada ? marcarCache(guardada) : sinConexion();
  }
}

/**
 * Procedimientos: se revalida siempre contra el servidor, pero si la red tarda más de 2,5 s
 * se responde con la copia guardada (y la red sigue actualizando la caché en segundo plano).
 */
async function cacheConRevalidacion(req) {
  const cache = await caches.open(DATOS);
  const red = fetch(req).then(async (res) => { await guardarConFecha(cache, req, res); return res; });
  const limite = new Promise((ok) => setTimeout(ok, 2500, null));
  try {
    const res = await Promise.race([red, limite]);
    if (res) return res;
    const guardada = await cache.match(req);
    return guardada ? marcarCache(guardada) : await red;
  } catch {
    const guardada = await cache.match(req);
    return guardada ? marcarCache(guardada) : sinConexion();
  }
}

/** Estructura de la app: red primero para recibir cambios; sin red, la copia precargada. */
async function shellRedPrimero(req) {
  try {
    const res = await fetch(req);
    if (res.ok) (await caches.open(SHELL)).put(req, res.clone());
    return res;
  } catch {
    return (await caches.match(req)) || Response.error();
  }
}

async function cachePrimero(req, nombre = SHELL) {
  const guardada = await caches.match(req);
  if (guardada) return guardada;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') (await caches.open(nombre)).put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  if (url.origin === location.origin && url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET') { e.respondWith(fetch(req).catch(sinConexion)); return; }
    // Sesión y administración: siempre en vivo, nunca desde caché.
    if (url.pathname === '/api/me' || url.pathname.startsWith('/api/usuarios') || url.pathname === '/api/sistema') { e.respondWith(fetch(req).catch(sinConexion)); return; }
    e.respondWith(url.pathname.startsWith('/api/procedimientos') ? cacheConRevalidacion(req) : redPrimero(req));
    return;
  }
  if (req.method !== 'GET') return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(async () => (await caches.match('/index.html')) || Response.error()));
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(cachePrimero(req, FUENTES));
    return;
  }
  if (url.origin === location.origin) e.respondWith(shellRedPrimero(req));
});
