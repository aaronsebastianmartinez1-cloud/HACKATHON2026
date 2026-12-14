/**
 * Fichas de máquina por QR (valor agregado de TRAMA).
 * Escaneas la etiqueta de la máquina y en una sola pantalla tienes: qué procedimiento seguir,
 * el bloqueo de energía obligatorio, a quién llamar y el reporte de falla ya precargado.
 */
import { api } from '../core/api.js';
import { ir } from '../core/router.js';
import { $, esc, hace } from '../core/dom.js';
import { icon, logo } from '../ui/icons.js';
import { qrSvg } from '../ui/qr.js';
import { estado, etiquetaProc, fuente, vacio } from '../ui/components.js';
import { escanerDisponible, escanear, destinoEscaneo } from '../features/scanner.js';
import { registrarReciente } from '../features/recientes.js';

/** Lista de máquinas visibles y botón para escanear. Supervisor y Planeamiento ven además los códigos QR. */
export async function lista(el, { query = {} } = {}) {
  const d = await api('/maquinas');
  const conQr = Boolean(d.etiquetas);
  const pestana = conQr && query.vista === 'qr' ? 'qr' : 'lista';
  el.innerHTML = `<section class="vista">
    <header class="vista-h"><h1>Máquinas</h1>
      <p>Escanea el código QR pegado en la máquina, o elígela de la lista: verás sus procedimientos, a quién llamar y podrás reportar una falla en un toque.</p></header>
    ${conQr ? `<div class="seg seg-pestanas" role="tablist" aria-label="Vista">
      <a role="tab" href="#/maquinas" aria-selected="${pestana === 'lista'}">${icon('herramienta')} Lista</a>
      <a role="tab" href="#/maquinas?vista=qr" aria-selected="${pestana === 'qr'}">${icon('qr')} Códigos QR</a>
    </div>` : ''}
    ${pestana === 'qr' ? codigosQr(d.maquinas) : `${botonEscanear()}
      ${d.maquinas.length ? `<ul class="maquinas">${d.maquinas.map(filaMaquina).join('')}</ul>` : vacio('No hay máquinas en tu área.')}`}
  </section>`;
  if (pestana === 'qr') conectarQr(el, d.maquinas); else conectarEscaneo(el);
  return pestana === 'qr' ? 'Códigos QR de máquinas' : 'Máquinas';
}

/** Dirección que abre la ficha: la del sitio actual, para que funcione con la cámara de cualquier celular. */
export const urlMaquina = (id) => `${location.origin}/#/maquina/${encodeURIComponent(id)}`;
const enEquipoLocal = () => /^(localhost|127\.)/.test(location.hostname);

/** Etiqueta QR de una máquina (también la usa Control › Máquinas QR). */
export const etiquetaQr = (m) => `<li class="etiqueta-qr">
  ${qrSvg(urlMaquina(m.id), { titulo: `Código QR de ${m.nombre}` })}
  <div><p class="eq-marca">${logo()} TRAMA · TDV</p><p class="eq-nombre">${esc(m.nombre)}</p>
    <p class="mono">${esc(m.id)}</p><p class="fila-s">${esc(m.areaNombre)} · ${esc(m.ubicacion)}</p>
    <span class="eq-acciones no-imprimir">
      <button class="btn sutil" type="button" data-ampliar="${esc(m.id)}">${icon('qr')} Ampliar</button>
      <a class="enlace" href="#/maquina/${esc(m.id)}">Ver ficha</a></span></div>
</li>`;

/** Códigos agrupados por área en el orden del flujo (el servidor ya los entrega ordenados). */
export function codigosQr(maquinas) {
  if (!maquinas.length) return vacio('No hay máquinas registradas.');
  const grupos = [];
  for (const m of maquinas) {
    const g = grupos.at(-1);
    if (g && g.area === m.area) g.items.push(m); else grupos.push({ area: m.area, nombre: m.areaNombre, items: [m] });
  }
  return `<div class="aviso">${icon('qr')}<div><p class="aviso-t">Escanea con la cámara del celular</p>
      <p>Cada código abre la ficha de su máquina en TRAMA. Toca <b>Ampliar</b> para leerlo desde esta pantalla, o imprímelos para pegarlos en planta.</p>
      ${enEquipoLocal() ? `<p class="fila-s">Estos códigos apuntan a este equipo (${esc(location.origin)}). Para leerlos desde un celular, abre TRAMA con su dirección pública.</p>` : ''}
      <div class="fila-acciones"><button class="btn primario" type="button" id="imprimir-qr">${icon('doc')} Imprimir etiquetas</button></div></div></div>
    ${grupos.map((g) => `<section class="qr-grupo"><h2 class="h-sec">${esc(g.nombre)} <span class="muted">· ${g.items.length}</span></h2>
      <ul class="etiquetas-qr">${g.items.map(etiquetaQr).join('')}</ul></section>`).join('')}`;
}

/** Ampliar un código (para escanearlo desde la pantalla) e imprimir. */
export function conectarQr(el, maquinas) {
  $('#imprimir-qr', el)?.addEventListener('click', () => print());
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ampliar]');
    if (!b) return;
    const m = maquinas.find((x) => x.id === b.dataset.ampliar);
    if (m) ampliarQr(m, b);
  });
}

function ampliarQr(m, origen) {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `<div class="modal-c qr-ampliado" role="dialog" aria-modal="true" aria-label="Código QR de ${esc(m.nombre)}">
    ${qrSvg(urlMaquina(m.id), { titulo: `Código QR de ${m.nombre}` })}
    <div><p class="eq-nombre">${esc(m.nombre)}</p><p class="mono muted">${esc(m.id)} · ${esc(m.areaNombre)}</p></div>
    <p class="fila-s">Apunta la cámara del celular a este código para abrir la ficha de la máquina.</p>
    <button class="btn" type="button" data-cerrar>Cerrar</button></div>`;
  document.body.append(modal);
  const cerrar = () => { modal.remove(); document.removeEventListener('keydown', tecla); window.removeEventListener('hashchange', cerrar); origen?.focus(); };
  const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
  modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('[data-cerrar]')) cerrar(); });
  document.addEventListener('keydown', tecla);
  window.addEventListener('hashchange', cerrar);
  modal.querySelector('[data-cerrar]').focus();
}

export function botonEscanear() {
  return escanerDisponible()
    ? `<button class="escanear-hero" type="button" data-escanear>${icon('qr')}<span><b>Escanear máquina</b><small>Apunta la cámara al código QR de la etiqueta</small></span>${icon('flecha')}</button>`
    : `<div class="escanear-hero escanear-sin" role="note">${icon('qr')}<span><b>Escanea con la cámara del celular</b><small>Los códigos de las máquinas abren TRAMA directamente. En este navegador elige la máquina de la lista.</small></span></div>`;
}

export function conectarEscaneo(el) {
  $('[data-escanear]', el)?.addEventListener('click', async () => {
    const leido = await escanear({ mensaje: 'Apunta al código QR de la máquina' });
    if (!leido) return;
    const destino = destinoEscaneo(leido);
    if (destino) ir(destino);
  });
}

const filaMaquina = (m) => `<li><a class="maquina-fila" href="#/maquina/${esc(m.id)}">
  <span class="maquina-ic">${icon('herramienta')}</span>
  <span class="maquina-t"><b>${esc(m.nombre)}</b><small class="mono">${esc(m.id)} · ${esc(m.areaNombre)} · ${esc(m.ubicacion)}</small></span>
  ${estado(m.estado.id, m.estado.nombre)}
</a></li>`;

/** Ficha de una máquina. */
export async function detalle(el, { params }) {
  const d = await api(`/maquinas/${encodeURIComponent(params.id)}`);
  const m = d.maquina;
  registrarReciente({ tipo: 'maquina', id: m.id, titulo: m.nombre });
  const r = d.responsable;
  const seguridad = d.procedimientos.find((p) => p.seguridad);
  const propios = d.procedimientos.filter((p) => !p.seguridad);

  el.innerHTML = `<section class="vista">
    <a class="volver" href="#/maquinas">${icon('flecha')} Máquinas</a>
    <header class="ficha-h">
      <span class="ficha-qr" aria-hidden="true">${icon('qr')}</span>
      <div><p class="eyebrow">${esc(m.id)} · ${esc(m.areaNombre)} · ${esc(m.ubicacion)}</p>
        <h1>${esc(m.nombre)}</h1><p class="muted">${esc(m.tipo)}</p></div>
      ${estado(m.estado.id, m.estado.nombre)}
    </header>

    <div class="ficha-acciones">
      <a class="btn primario" href="#/reportes?tipo=maquina&maquina=${encodeURIComponent(m.id)}">${icon('alerta')} Reportar falla de esta máquina</a>
      ${r ? `<a class="btn" href="tel:${esc(r.anexo)}">${icon('telefono')} Llamar a ${esc(r.nombre.split(' ')[0])} · anexo ${esc(r.anexo)}</a>` : ''}
    </div>

    ${seguridad ? `<a class="aviso aviso-derivacion ficha-seguridad" href="#/procedimientos/${esc(seguridad.id)}">${icon('escudo')}<div>
      <p class="aviso-t">Antes de intervenir: ${esc(seguridad.titulo)}</p>
      <p>Apaga, bloquea con tu candado y verifica energía cero. Toca para ver los pasos.</p></div></a>` : ''}

    <section><h2 class="h-sec">Procedimientos de esta máquina</h2>
      ${propios.length ? `<ul class="etiquetas">${propios.map(etiquetaProc).join('')}</ul>` : vacio('Esta máquina no tiene procedimientos propios.')}</section>

    <div class="columnas">
      <section class="tarjeta"><h2 class="h-sec">Si falla, avisa a</h2>
        ${r ? `<p><b>${esc(r.nombre)}</b></p><p class="muted">${esc(r.cargo)} · turno ${esc(r.turno)}</p>
          <p class="mono" style="margin-top:6px">Anexo ${esc(r.anexo)}</p>
          ${d.escalamiento.length ? `<p class="fila-s" style="margin-top:10px">Sin respuesta en 15 min: ${d.escalamiento.map((c) => esc(c.cargo)).join(' → ')}</p>` : ''}` : vacio('Sin responsable asignado.')}
      </section>
      <section class="tarjeta"><h2 class="h-sec">Últimos avisos</h2>
        ${d.recientes.length ? `<ul class="lista-simple">${d.recientes.map((i) => `<li><span class="mono">${esc(i.id)}</span> · ${esc(hace(i.fecha))}<br>${esc(i.descripcion)}</li>`).join('')}</ul>`
          : '<p class="muted">Sin avisos registrados para esta máquina.</p>'}
      </section>
    </div>
    ${fuente(d.fuente, d._cache)}
  </section>`;
  return m.nombre;
}
