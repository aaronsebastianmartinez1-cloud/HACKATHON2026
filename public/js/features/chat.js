/**
 * Mini-chat flotante (RF06, sección 6): saludo de una línea, tres categorías, consultas
 * preprogramadas por rol, respuestas breves con fuente y acción siguiente, y texto libre.
 * Solo informa y deriva: nunca modifica pedidos ni prioridades (RN03).
 */
import { api } from '../core/api.js';
import { session } from '../core/session.js';
import { ir } from '../core/router.js';
import { $, esc, haptico, toast } from '../core/dom.js';
import { icon } from '../ui/icons.js';
import { fuente, hilo, animarHilos, estado, valoracion } from '../ui/components.js';
import { vozDisponible, dictar } from './voice.js';
import { escanerDisponible, escanear } from './scanner.js';
import { instalar, momentoOportuno } from './install.js';

let panel, registro, entrada, boton, velo;
let catalogo = null;
let esperandoCodigo = false;
let ultimaPregunta = '';

export function montarChat(raiz) {
  raiz.insertAdjacentHTML('beforeend', `
    <button class="fab" id="fab" type="button" aria-label="Abrir asistente" aria-expanded="false" aria-controls="chat">${icon('chat')}</button>
    <section class="chat" id="chat" role="dialog" aria-modal="false" aria-labelledby="chat-t" hidden>
      <header class="chat-h" id="chat-h">
        <span class="chat-asa" aria-hidden="true"></span>
        <div><p class="chat-t" id="chat-t">Asistente TRAMA</p><p class="chat-st">Respuestas breves con fuente · solo informa y deriva</p></div>
        <button class="btn-icono" id="chat-x" type="button" aria-label="Cerrar asistente">${icon('cerrar')}</button>
      </header>
      <div class="chat-log" id="chat-log" aria-live="polite"></div>
      <form class="chat-f" id="chat-f" autocomplete="off">
        <label class="sr-only" for="chat-i">Escribe tu consulta</label>
        <input class="input" id="chat-i" maxlength="300" placeholder="Escribe tu consulta…">
        ${vozDisponible() ? `<button class="btn-icono" type="button" id="chat-mic" aria-label="Dictar consulta">${icon('mic')}</button>` : ''}
        <button class="btn-icono primario" type="submit" aria-label="Enviar">${icon('enviar')}</button>
      </form>
    </section>`);

  panel = $('#chat');
  registro = $('#chat-log');
  entrada = $('#chat-i');
  boton = $('#fab');

  boton.addEventListener('click', () => (panel.hidden ? abrir() : cerrar()));
  $('#chat-x').addEventListener('click', cerrar);
  $('#chat-f').addEventListener('submit', (e) => { e.preventDefault(); enviarTexto(entrada.value); });
  $('#chat-mic')?.addEventListener('click', () => dictar(entrada, { alTerminar: enviarTexto }));
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
  registro.addEventListener('click', alClic);
  deslizarParaCerrar($('#chat-h'));
}

export function abrir() {
  if (!panel.hidden) return;
  haptico();
  panel.hidden = false;
  panel.classList.remove('sale');
  boton.setAttribute('aria-expanded', 'true');
  if (innerWidth < 640) {
    velo = document.createElement('div');
    velo.className = 'chat-velo';
    velo.addEventListener('click', cerrar);
    panel.before(velo);
  }
  if (!registro.children.length) saludo();
  setTimeout(() => entrada.focus(), 50);
}

export function cerrar() {
  if (panel.hidden) return;
  panel.classList.add('sale');
  velo?.remove();
  velo = null;
  boton.setAttribute('aria-expanded', 'false');
  setTimeout(() => { panel.hidden = true; panel.classList.remove('sale'); panel.style.transform = ''; }, 190);
  boton.focus();
}

/** En celular, deslizar el encabezado hacia abajo cierra el panel (11.2). */
function deslizarParaCerrar(asa) {
  let y0 = null;
  asa.addEventListener('touchstart', (e) => { if (innerWidth < 640) y0 = e.touches[0].clientY; }, { passive: true });
  asa.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    const dy = Math.max(0, e.touches[0].clientY - y0);
    panel.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  asa.addEventListener('touchend', (e) => {
    if (y0 == null) return;
    const dy = e.changedTouches[0].clientY - y0;
    y0 = null;
    if (dy > 110) cerrar();
    else panel.style.transform = '';
  });
}

/* ---------------- Mensajes ---------------- */

function agregar(html, clase) {
  const m = document.createElement('div');
  m.className = `msg ${clase}`;
  m.innerHTML = html;
  registro.append(m);
  registro.scrollTop = registro.scrollHeight;
  animarHilos(m);
  return m;
}
const deUsuario = (texto) => agregar(`<p>${esc(texto)}</p>`, 'yo');

async function saludo() {
  const nombre = session.user?.nombre?.split(' ')[0] || '';
  const m = agregar(`<p>Hola, ${esc(nombre)}. ¿En qué te ayudo?</p><div class="opciones"><span class="escribiendo"><i></i><i></i><i></i></span></div>`, 'bot');
  try {
    catalogo ||= await api('/asistente/catalogo');
    m.querySelector('.opciones').innerHTML = botonesCategorias();
  } catch (e) {
    m.querySelector('.opciones').innerHTML = `<p>${esc(e.message)}</p>`;
  }
}

const botonesCategorias = () => catalogo.categorias.map((c) =>
  `<button class="opcion" type="button" data-cat="${esc(c.id)}">${icon(c.icono)}<span>${esc(c.nombre)}</span>${icon('flecha')}</button>`).join('');

function mostrarCategoria(id) {
  const c = catalogo.categorias.find((x) => x.id === id);
  if (!c) return;
  deUsuario(c.nombre);
  agregar(`<p>Elige una consulta:</p><div class="opciones">${c.consultas.map((q) =>
    `<button class="opcion" type="button" data-intent="${esc(q.id)}">${esc(q.texto)}</button>`).join('')}
    <button class="opcion" type="button" data-volver>${icon('flecha')}<span>Otras categorías</span></button></div>`, 'bot');
}

async function consultar(cuerpo, textoUsuario) {
  if (textoUsuario) { deUsuario(textoUsuario); ultimaPregunta = textoUsuario; }
  const espera = agregar('<span class="escribiendo" aria-label="Escribiendo"><i></i><i></i><i></i></span>', 'bot');
  try {
    const r = await api('/asistente', { metodo: 'POST', cuerpo });
    espera.remove();
    esperandoCodigo = r.tipo === 'pedir_codigo';
    respuesta(r);
    if (r.tipo === 'respuesta') momentoOportuno();
  } catch (e) {
    espera.remove();
    agregar(`<p>${esc(e.message)}</p>`, 'bot sin_respuesta');
  }
}

function respuesta(r) {
  const cab = r.tipo === 'restringido' ? `<p class="msg-cab">${icon('candado')} Acceso restringido</p>`
    : r.tipo === 'sin_respuesta' ? `<p class="msg-cab">${icon('info')} Sin información suficiente</p>` : '';
  const pasos = r.pasos ? `<ol class="msg-pasos">${r.pasos.map((p) => `<li>${icon(p.icono)}<span>${esc(p.texto)}</span></li>`).join('')}</ol>` : '';
  const lista = r.lista?.length ? `<ul class="msg-lista">${r.lista.map((i) =>
    `<li><a href="${esc(i.ruta)}" data-ruta="${esc(i.ruta)}"><span><b class="mono">${esc(i.codigo)}</b> · ${esc(i.texto)}</span><small>${esc(i.sub)} · ${estado(i.estado, i.estadoNombre)}</small></a></li>`).join('')}</ul>` : '';
  const acciones = r.acciones?.length ? `<div class="fila-acciones">${r.acciones.map((a, i) =>
    `<button class="btn${i === 0 ? ' primario' : ''}" type="button" data-accion="${esc(a.tipo)}" data-valor="${esc(a.valor || '')}">${esc(a.label)}</button>`).join('')}</div>` : '';
  const cierre = r.tipo === 'respuesta' ? valoracion(r.id, { noEra: true }) : '';
  agregar(`${cab}<p>${esc(r.texto)}</p>${pasos}${lista}${r.hilo ? hilo(r.hilo, { compacto: true }) : ''}${fuente(r.fuente)}${acciones}${cierre}`, `bot ${r.tipo}`);
  if (r.mostrarCategorias && catalogo) agregar(`<div class="opciones">${botonesCategorias()}</div>`, 'bot');
}

function enviarTexto(texto) {
  const t = String(texto || '').trim();
  if (!t) return;
  entrada.value = '';
  if (esperandoCodigo) {
    esperandoCodigo = false;
    consultar({ intent: 'ped_estado', codigo: t }, t);
  } else {
    consultar({ texto: t }, t);
  }
}

/* ---------------- Interacciones ---------------- */

async function alClic(e) {
  const b = e.target.closest('button, a[data-ruta]');
  if (!b) return;
  if (b.dataset.cat) return mostrarCategoria(b.dataset.cat);
  if (b.hasAttribute('data-volver')) return agregar(`<div class="opciones">${botonesCategorias()}</div>`, 'bot');
  if (b.dataset.intent) {
    const q = catalogo.categorias.flatMap((c) => c.consultas).find((x) => x.id === b.dataset.intent);
    return consultar({ intent: b.dataset.intent }, q?.texto);
  }
  if (b.dataset.ruta) { e.preventDefault(); return navegar(b.dataset.ruta); }
  if (b.hasAttribute('data-no-era')) return noEraEsto(b);
  if (b.dataset.accion) return accion(b.dataset.accion, b.dataset.valor);
}

function navegar(ruta) {
  ir(ruta);
  if (innerWidth < 1024) cerrar();
}

async function accion(tipo, valor) {
  if (tipo === 'ruta') return navegar(valor);
  if (tipo === 'tel') { location.href = `tel:${valor}`; return; }
  if (tipo === 'instalar') return instalar();
  if (tipo === 'escanear') {
    const codigo = await escanear();
    if (codigo) { esperandoCodigo = false; consultar({ intent: 'ped_estado', codigo }, codigo); }
    else if (!escanerDisponible()) toast('Escribe el código: este navegador no permite escanear.');
  }
}

/** “No era esto” lleva a RF05: registra la consulta para Supervisión. */
async function noEraEsto(b) {
  b.disabled = true;
  try {
    const r = await api('/consultas', { metodo: 'POST', cuerpo: { texto: ultimaPregunta || 'Consulta del chat', origen: 'chat-no-era-esto' } });
    agregar(`<p>${esc(r.mensaje)} Mientras tanto, puedes elegir otra consulta.</p><div class="opciones">${botonesCategorias()}</div>`, 'bot');
  } catch (e) {
    toast(e.message);
  }
}
