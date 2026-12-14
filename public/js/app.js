/**
 * TRAMA · punto de entrada del cliente: splash, sesión, rutas, eventos globales y service worker.
 */
import { session, prefs } from './core/session.js';
import { ruta, iniciar, ir } from './core/router.js';
import { api, ApiError } from './core/api.js';
import { $, copiar, toast, movimientoReducido } from './core/dom.js';
import { montarShell, desmontarShell, shellMontado, marcarActivo, transicion, estadoRed } from './ui/shell.js';
import { restringido, errorCaja, esqueleto } from './ui/components.js';
import { vigilar } from './features/follow.js';
import './features/install.js';

import * as acceso from './views/acceso.js';
import * as inicio from './views/inicio.js';
import * as pedidos from './views/pedidos.js';
import * as procedimientos from './views/procedimientos.js';
import * as responsables from './views/responsables.js';
import * as perfil from './views/perfil.js';
import * as panel from './views/panel.js';
import * as control from './views/control.js';
import * as reportes from './views/reportes.js';
import * as maquinas from './views/maquinas.js';

const t0 = performance.now();
session.cargar();
prefs.cargar();

ruta('/inicio', inicio.render, 'inicio');
ruta('/pedidos', pedidos.lista, 'pedidos');
ruta('/pedidos/:codigo', pedidos.detalle, 'pedidos');
ruta('/procedimientos', procedimientos.lista, 'procedimientos');
ruta('/procedimientos/:id', procedimientos.detalle, 'procedimientos');
ruta('/responsables', responsables.render, 'responsables');
ruta('/perfil', perfil.render, 'perfil');
ruta('/panel', panel.render, 'panel');
ruta('/reportes', reportes.render, 'reportes');
ruta('/maquinas', maquinas.lista, 'maquinas');
ruta('/maquina/:id', maquinas.detalle, 'maquinas');
ruta('/control', control.render, 'control');
ruta('/control/editar/:id', control.editar, 'control');

const raiz = $('#root');
let turno = 0;

async function alNavegar({ path, query, coincidencia }) {
  const mio = ++turno;
  if (!session.token) {
    if (path !== '/acceso') return ir('#/acceso');
    desmontarShell(raiz);
    await acceso.render(raiz);
    return ocultarSplash();
  }
  if (path === '/acceso') return ir('#/inicio');
  if (!coincidencia) return ir('#/inicio');

  if (!shellMontado()) { montarShell(raiz); vigilar(); }
  const vista = $('#vista');
  transicion();
  marcarActivo(coincidencia.nav);
  vista.innerHTML = esqueleto(4);
  scrollTo(0, 0);

  try {
    const titulo = await coincidencia.vista(vista, { params: coincidencia.params, query });
    if (mio !== turno) return;
    document.title = `${titulo ? `${titulo} · ` : ''}TRAMA`;
  } catch (e) {
    if (mio !== turno) return;
    if (e instanceof ApiError && e.status === 401) return;
    vista.innerHTML = `<section class="vista">${e instanceof ApiError && e.status === 403 ? restringido(e.datos.mensaje) : errorCaja(e)}
      <div class="fila-acciones"><a class="btn" href="#/inicio">Volver al inicio</a></div></section>`;
    document.title = 'TRAMA';
  }
  vista.focus({ preventScroll: true });
  ocultarSplash();
}

function ocultarSplash() {
  const s = $('#splash');
  if (!s || s.dataset.saliendo) return;
  s.dataset.saliendo = '1';
  const espera = movimientoReducido() ? 0 : Math.max(0, 1150 - (performance.now() - t0));
  setTimeout(() => { s.classList.add('fuera'); setTimeout(() => s.remove(), 400); }, espera);
}

/* ---------- Eventos globales ---------- */
document.addEventListener('click', async (e) => {
  const copia = e.target.closest('[data-copiar]');
  if (copia) return copiar(copia.dataset.copiar, `Anexo ${copia.dataset.copiar} copiado`);

  const util = e.target.closest('[data-util]');
  if (util) {
    const caja = util.closest('[data-audit]');
    try {
      await api('/valoracion', { metodo: 'POST', cuerpo: { auditId: caja.dataset.audit, util: util.dataset.util === '1' } });
      caja.innerHTML = '<span>Gracias por tu valoración.</span>';
    } catch (err) { toast(err.message); }
  }
});
addEventListener('online', estadoRed);
addEventListener('offline', estadoRed);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => prefs.aplicar());

/* ---------- Sesión: se valida en segundo plano (el rol viaja firmado en el token) ---------- */
if (session.token) {
  api('/me').then((r) => session.guardar(null, r)).catch(() => { /* sin red: se usa la sesión local */ });
}

/* ---------- PWA ---------- */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

iniciar(alNavegar);
