/**
 * Marco de la aplicación (10.7): barra inferior de cinco accesos en celular,
 * barra lateral compacta en tablet y con etiquetas en escritorio. El chat flota sobre ella.
 */
import { session } from '../core/session.js';
import { $, $$, esc, movimientoReducido } from '../core/dom.js';
import { icon, logo } from './icons.js';
import { montarChat } from '../features/chat.js';

/**
 * Menú por rol. La barra inferior del celular muestra los cinco primeros sin «extra»;
 * el resto queda en el riel lateral y en los accesos del inicio.
 */
function itemsNavegacion() {
  const u = session.user;
  const rol = u.rol;
  const items = [
    { id: 'inicio', label: 'Inicio', icono: 'casa', href: '#/inicio' },
    session.puede('pedidos') && { id: 'pedidos', label: 'Pedidos', icono: 'carrete', href: '#/pedidos' },
    session.puede('control') && { id: 'control', label: 'Control', icono: 'escudo', href: '#/control' },
    // Guion suave (\u00AD): en la barra inferior de 360 px la palabra parte en dos líneas.
    { id: 'procedimientos', label: 'Procedi\u00ADmientos', icono: 'etiqueta', href: '#/procedimientos' },
    { id: 'reportes', label: rol === 'operario' ? 'Reportar' : 'Incidencias', icono: 'alerta', href: '#/reportes', extra: rol !== 'operario' },
    { id: 'responsables', label: 'Respon\u00ADsables', icono: 'telefono', href: '#/responsables', extra: rol === 'supervisor' },
    { id: 'maquinas', label: 'Máquinas', icono: 'qr', href: '#/maquinas', extra: true },
    session.puede('panel') && { id: 'panel', label: rol === 'planeamiento' ? 'Panel' : 'Mi área', icono: 'barras', href: '#/panel', extra: true },
    { id: 'perfil', label: 'Perfil', icono: 'ajustes', href: '#/perfil' }
  ];
  return items.filter(Boolean);
}

let montado = false;
export const shellMontado = () => montado && Boolean($('#vista'));

export function montarShell(raiz) {
  const u = session.user;
  const items = itemsNavegacion();
  const iniciales = u.nombre.split(' ').map((p) => p[0]).slice(0, 2).join('');
  const detalleRol = `${u.rolNombre}${u.areaNombre ? ` · ${u.areaNombre}` : ''}`;
  const enlace = (i, clase) => `<a class="${clase}" href="${i.href}" data-nav="${i.id}">${icon(i.icono)}<span>${esc(i.label)}</span></a>`;

  raiz.innerHTML = `<div class="app">
    <a class="saltar" href="#vista" data-saltar>Saltar al contenido</a>
    <aside class="riel" aria-label="Navegación principal">
      <a class="marca" href="#/inicio" aria-label="TRAMA, inicio">${logo()}<span>TRAMA</span></a>
      <nav><ul>${items.map((i) => `<li>${enlace(i, 'nav-i')}</li>`).join('')}</ul></nav>
      <div class="riel-u"><span class="avatar" aria-hidden="true">${esc(iniciales)}</span><span class="riel-txt"><b>${esc(u.nombre)}</b><small>${esc(detalleRol)}</small></span></div>
    </aside>
    <div class="principal">
      <header class="barra-sup">
        <a class="marca marca-movil" href="#/inicio" aria-label="TRAMA, inicio">${logo()}<span>TRAMA</span></a>
        <span class="red" id="red" hidden>${icon('nube')} Sin conexión</span>
        <span class="sup-rol">${esc(detalleRol)}<br>Datos simulados</span>
      </header>
      <main id="vista" class="vista-c" tabindex="-1"></main>
    </div>
    <nav class="barra-inf" aria-label="Navegación inferior"><ul>${items.filter((i) => !i.extra).slice(0, 5).map((i) => `<li>${enlace(i, '')}</li>`).join('')}</ul></nav>
    <div class="tejido" id="tejido" aria-hidden="true">${'<i></i>'.repeat(6)}</div>
  </div>`;

  $('[data-saltar]').addEventListener('click', (e) => { e.preventDefault(); $('#vista').focus(); });
  // Si Supervisión deshabilitó el asistente, solo el Supervisor conserva el mini-chat.
  if (session.sistema?.asistente !== false || u.rol === 'supervisor') montarChat(raiz.querySelector('.app'));
  estadoRed();
  montado = true;
}

export function desmontarShell(raiz) {
  montado = false;
  raiz.innerHTML = '';
}

export function marcarActivo(id) {
  $$('[data-nav]').forEach((a) => {
    if (a.dataset.nav === id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

/** Transición tipo tejido en escritorio, lateral en celular y solo opacidad con movimiento reducido. */
export function transicion() {
  const vista = $('#vista');
  const clase = movimientoReducido() ? 'entra-fade' : innerWidth < 640 ? 'entra-lateral' : 'entra-tejido';
  vista.classList.remove('entra-fade', 'entra-lateral', 'entra-tejido');
  void vista.offsetWidth;
  vista.classList.add(clase);
  if (clase === 'entra-tejido') {
    const t = $('#tejido');
    t.classList.remove('on');
    void t.offsetWidth;
    t.classList.add('on');
    setTimeout(() => t.classList.remove('on'), 480);
  }
}

export function estadoRed() {
  const r = $('#red');
  if (r) r.hidden = navigator.onLine;
}
