/**
 * Responsables (RF03, RF09): «¿a quién acudo?» con la menor carga visual posible.
 *  - Por incidencia: eliges qué pasó y ves UNA respuesta: la persona, su anexo y un botón
 *    para llamar. El escalamiento queda plegado hasta que se necesita.
 *  - Directorio: buscador y filas compactas agrupadas por área (solo la propia abierta).
 * El reporte de incidencias vive en su propia pantalla (#/reportes).
 */
import { api } from '../core/api.js';
import { session } from '../core/session.js';
import { ir } from '../core/router.js';
import { $, esc, toast } from '../core/dom.js';
import { icon } from '../ui/icons.js';
import { fuente, errorCaja, restringido, esqueleto, valoracion } from '../ui/components.js';
import { momentoOportuno } from '../features/install.js';

export async function render(el, { query }) {
  if (query.reportar === '1') { ir('#/reportes'); return 'Reportar incidencia'; }
  const u = session.user;
  const matriz = await api('/matriz');
  const areas = matriz.areas.map((id) => session.area(id)).filter(Boolean);
  let tipo = matriz.tipos.some((t) => t.id === query.tipo) ? query.tipo : 'maquina';
  let area = matriz.areas.includes(query.area) ? query.area : (u.area && matriz.areas.includes(u.area) ? u.area : areas[0]?.id);
  const fuera = query.area && !matriz.areas.includes(query.area);
  const pestana = query.tab === 'directorio' ? 'directorio' : 'incidencia';

  el.innerHTML = `<section class="vista vista-estrecha">
    <header class="vista-h"><h1>¿A quién acudo?</h1></header>
    <div class="seg seg-pestanas" role="tablist" aria-label="Vista">
      <a role="tab" href="#/responsables" aria-selected="${pestana === 'incidencia'}">${icon('alerta')} Por incidencia</a>
      <a role="tab" href="#/responsables?tab=directorio" aria-selected="${pestana === 'directorio'}">${icon('persona')} Directorio</a>
    </div>
    ${fuera ? restringido('No tienes acceso a los responsables de esa área. Contacta a tu supervisor de área.') : ''}
    <div id="contenido-resp"></div>
  </section>`;
  const caja = $('#contenido-resp', el);

  if (pestana === 'directorio') {
    await directorio(caja, u);
    return 'Directorio';
  }

  caja.innerHTML = `<div class="vista" style="gap:16px">
    <div class="tipos-rep tipos-compactos" role="radiogroup" aria-label="¿Qué pasó?">
      ${matriz.tipos.map((t) => `<button class="tipo-rep" type="button" role="radio" aria-checked="${t.id === tipo}" data-tipo="${esc(t.id)}">${icon(t.icono)}<span>${esc(t.etiqueta)}</span></button>`).join('')}
    </div>
    ${areas.length > 1 ? `<label class="campo campo-linea"><span>Área</span><select class="input" id="area">
      ${areas.map((a) => `<option value="${esc(a.id)}" ${a.id === area ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select></label>` : ''}
    <div id="resultado">${esqueleto(2)}</div>
  </div>`;

  const resultado = $('#resultado', el);
  async function cargar() {
    resultado.innerHTML = esqueleto(2);
    try {
      const r = await api(`/responsables?tipo=${encodeURIComponent(tipo)}&area=${encodeURIComponent(area)}`);
      const c = r.responsable;
      resultado.innerHTML = `<article class="respuesta-resp">
        <p class="eyebrow">${esc(r.etiqueta)} · ${esc(r.areaNombre)}</p>
        <p class="resp-nombre">${esc(c.nombre)}</p>
        <p class="muted">${esc(c.cargo)} · turno ${esc(c.turno)}</p>
        <div class="fila-acciones">
          <a class="btn primario" href="tel:${esc(c.anexo)}">${icon('telefono')} Llamar · anexo ${esc(c.anexo)}</a>
          <button class="btn-icono" type="button" data-copiar="${esc(c.anexo)}" aria-label="Copiar anexo">${icon('copiar')}</button>
        </div>
        ${r.escalamiento.length ? `<details class="escala">
          <summary>Si no responde en 15 minutos (${r.escalamiento.length})</summary>
          <ol>${r.escalamiento.map((e) => filaContacto(e)).join('')}</ol>
        </details>` : ''}
        <div class="resp-pie">
          <a class="enlace" href="#/reportes?tipo=${encodeURIComponent(tipo)}&area=${encodeURIComponent(area)}">${icon('alerta')} Reportar esta incidencia</a>
          ${fuente(r.fuente, r._cache)}
        </div>
        ${valoracion(r.auditId)}
      </article>`;
      momentoOportuno();
    } catch (e) {
      resultado.innerHTML = e.status === 403 ? restringido(e.datos.mensaje) : errorCaja(e);
    }
  }

  $('.tipos-rep', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-tipo]');
    if (!b) return;
    tipo = b.dataset.tipo;
    el.querySelectorAll('[data-tipo]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    cargar();
  });
  $('#area', el)?.addEventListener('change', (e) => { area = e.target.value; cargar(); });
  cargar();
  return 'Responsables';
}

/** Fila compacta de contacto: nombre, cargo y anexo en una sola línea con acción de llamar. */
function filaContacto(c, { editable = false } = {}) {
  return `<li class="contacto-fila" data-contacto="${esc(c.id)}">
    <span class="cf-t"><b>${esc(c.nombre)}</b><small>${esc(c.cargo)}${c.turno ? ` · ${esc(c.turno)}` : ''}</small></span>
    <a class="cf-anexo mono" href="tel:${esc(c.anexo)}" aria-label="Llamar a ${esc(c.nombre)}, anexo ${esc(c.anexo)}">${icon('telefono')}${esc(c.anexo)}</a>
    ${editable ? `<button class="btn-icono btn-mini" type="button" data-editar-contacto="${esc(c.id)}" aria-label="Editar ${esc(c.nombre)}">${icon('editar')}</button>` : ''}
  </li>`;
}

/* --- Directorio (RF09) con edición para el Supervisor --- */
async function directorio(caja, u) {
  caja.innerHTML = `<div class="vista" style="gap:14px">
    <div class="buscador-campo">${icon('buscar')}<label class="sr-only" for="filtro">Buscar contacto</label>
      <input class="input" id="filtro" placeholder="Buscar por nombre, cargo, área o anexo" autocomplete="off"></div>
    <div id="directorio">${esqueleto(3)}</div>
  </div>`;
  const lista = $('#directorio', caja);
  let datos;
  try { datos = await api('/directorio'); } catch (e) { lista.innerHTML = errorCaja(e); return; }
  const propia = u.areaNombre;

  const pintar = (filtro = '') => {
    const f = filtro.trim().toLowerCase();
    const hallados = datos.contactos.filter((c) => !f || `${c.nombre} ${c.cargo} ${c.areaNombre} ${c.anexo}`.toLowerCase().includes(f));
    const grupos = new Map();
    hallados.forEach((c) => { if (!grupos.has(c.areaNombre)) grupos.set(c.areaNombre, []); grupos.get(c.areaNombre).push(c); });
    lista.innerHTML = hallados.length
      ? [...grupos.entries()].map(([g, cs]) => `<details class="grupo-dir" ${f || g === propia || grupos.size === 1 ? 'open' : ''}>
          <summary><span>${esc(g)}</span><small>${cs.length}</small></summary>
          <ul>${cs.map((c) => filaContacto(c, { editable: datos.editable })).join('')}</ul></details>`).join('') + `<div style="margin-top:6px">${fuente(datos.fuente, datos._cache)}</div>`
      : '<p class="vacio">Sin coincidencias.</p>';
  };
  pintar();
  $('#filtro', caja).addEventListener('input', (e) => pintar(e.target.value));

  lista.addEventListener('click', (e) => {
    const b = e.target.closest('[data-editar-contacto]');
    if (!b) return;
    const c = datos.contactos.find((x) => x.id === b.dataset.editarContacto);
    b.closest('.contacto-fila').outerHTML = `<li><form class="tarjeta form" data-form-contacto="${esc(c.id)}">
      <div class="form-2">
        <label class="campo"><span>Nombre</span><input class="input" name="nombre" value="${esc(c.nombre)}" required minlength="3" maxlength="60"></label>
        <label class="campo"><span>Anexo</span><input class="input mono" name="anexo" value="${esc(c.anexo)}" required pattern="\\d{3,5}" inputmode="numeric"></label>
      </div>
      <label class="campo"><span>Turno</span><select class="input" name="turno">${['Mañana', 'Tarde', 'Noche'].map((t) => `<option ${t === c.turno ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <div class="fila-acciones"><button class="btn primario" type="submit">Guardar</button><button class="btn sutil" type="button" data-cancelar-contacto>Cancelar</button></div>
    </form></li>`;
  });
  lista.addEventListener('click', (e) => { if (e.target.closest('[data-cancelar-contacto]')) pintar($('#filtro', caja).value); });
  lista.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = e.target.dataset.formContacto;
    try {
      const r = await api(`/contactos/${encodeURIComponent(id)}`, { metodo: 'PUT', cuerpo: Object.fromEntries(new FormData(e.target)) });
      Object.assign(datos.contactos.find((x) => x.id === id), r.contacto);
      datos.fuente = r.fuente;
      toast(`Contacto actualizado · matriz ${r.fuente.version}`, { icono: 'check' });
      pintar($('#filtro', caja).value);
    } catch (err) { toast(err.message); }
  });
}
