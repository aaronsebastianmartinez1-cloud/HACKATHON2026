/**
 * Reportar incidencias (FS02) y su seguimiento.
 * Reporte guiado en tres pasos: qué pasó, dónde (área o máquina) y una descripción breve.
 * TRAMA identifica al responsable y simula el aviso; no detiene máquinas ni cambia estados (RN03).
 * El Operario sigue sus propios reportes; Supervisor y Planeamiento ven los de toda la planta.
 */
import { api } from '../core/api.js';
import { session } from '../core/session.js';
import { $, esc, fmtFecha, toast } from '../core/dom.js';
import { icon } from '../ui/icons.js';
import { fuente, vacio } from '../ui/components.js';

export async function render(el, { query }) {
  const [matriz, maquinas, d] = await Promise.all([api('/matriz'), api('/maquinas'), api('/incidencias')]);
  const areas = matriz.areas.map((id) => session.area(id)).filter(Boolean);
  const maquinaFija = maquinas.maquinas.find((m) => m.id === query.maquina);
  let tipo = matriz.tipos.some((t) => t.id === query.tipo) ? query.tipo : '';
  let area = maquinaFija?.area || (matriz.areas.includes(query.area) ? query.area : session.user.area || areas[0]?.id);
  const tituloLista = d.todas ? 'Incidencias de planta' : 'Mis reportes';

  el.innerHTML = `<section class="vista">
    <header class="vista-h"><h1>Reportar incidencia</h1>
      <p>TRAMA avisa al responsable que corresponde (aviso simulado). No detiene máquinas ni cambia estados.</p></header>

    <form class="tarjeta tarjeta-acento form" id="f-reporte" novalidate>
      <fieldset class="paso-rep"><legend>1. ¿Qué pasó?</legend>
        <div class="tipos-rep" role="radiogroup" aria-label="Tipo de incidencia">
          ${matriz.tipos.map((t) => `<button class="tipo-rep" type="button" role="radio" aria-checked="${t.id === tipo}" data-tipo="${esc(t.id)}">${icon(t.icono)}<span>${esc(t.etiqueta)}</span></button>`).join('')}
        </div>
      </fieldset>

      <fieldset class="paso-rep"><legend>2. ¿Dónde?</legend>
        ${maquinaFija ? `<p class="maquina-fija">${icon('qr')} <b>${esc(maquinaFija.nombre)}</b> <span class="mono muted">${esc(maquinaFija.id)} · ${esc(maquinaFija.areaNombre)}</span>
            <a class="enlace" href="#/reportes${tipo ? `?tipo=${esc(tipo)}` : ''}">Cambiar</a></p>`
        : `<div class="form-2">
            ${areas.length > 1 ? `<label class="campo"><span>Área</span><select class="input" name="area" id="area">${areas.map((a) => `<option value="${esc(a.id)}" ${a.id === area ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select></label>`
              : `<p class="campo"><span>Área</span><span class="input input-fijo">${esc(areas[0]?.nombre || '')}</span></p>`}
            <label class="campo"><span>Máquina (opcional)</span><select class="input" name="maquina" id="maquina"></select></label>
          </div>`}
      </fieldset>

      <fieldset class="paso-rep"><legend>3. Cuéntalo en una frase</legend>
        <label class="campo"><span class="sr-only">Descripción</span>
          <textarea class="input" name="descripcion" maxlength="500" rows="3" placeholder="Ej.: La remalladora rompe el hilo cada pocos minutos."></textarea></label>
      </fieldset>
      <button class="btn primario bloque" type="submit">${icon('enviar')} Enviar aviso</button>
    </form>
    <div id="confirmacion" hidden></div>

    <section><h2 class="h-sec">${tituloLista}</h2>
      ${d.todas ? '<div class="chips" id="filtros"></div>' : ''}
      <div id="lista"></div>
    </section>
    ${fuente(d.fuente, d._cache)}
  </section>`;

  const form = $('#f-reporte', el);
  const selMaquina = $('#maquina', el);
  const pintarMaquinas = () => {
    if (!selMaquina) return;
    const propias = maquinas.maquinas.filter((m) => m.area === area);
    selMaquina.innerHTML = `<option value="">Ninguna en particular</option>${propias.map((m) => `<option value="${esc(m.id)}">${esc(m.nombre)} · ${esc(m.id)}</option>`).join('')}`;
    selMaquina.disabled = !propias.length;
  };
  pintarMaquinas();
  $('#area', el)?.addEventListener('change', (e) => { area = e.target.value; pintarMaquinas(); });

  $('.tipos-rep', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-tipo]');
    if (!b) return;
    tipo = b.dataset.tipo;
    el.querySelectorAll('[data-tipo]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const descripcion = form.descripcion.value.trim();
    if (!tipo) return toast('Elige qué pasó (paso 1).');
    if (descripcion.length < 5) { form.descripcion.focus(); return toast('Describe brevemente lo ocurrido (mínimo 5 caracteres).'); }
    const cuerpo = { tipo, area, descripcion, maquina: maquinaFija?.id || selMaquina?.value || undefined };
    const b = form.querySelector('[type=submit]');
    b.disabled = true;
    try {
      const r = await api('/incidencias', { metodo: 'POST', cuerpo });
      const c = $('#confirmacion', el);
      c.hidden = false;
      c.innerHTML = `<div class="aviso aviso-derivacion" role="status">${icon('check')}<div>
        <p class="aviso-t">Incidencia ${esc(r.id)} registrada</p><p>${esc(r.mensaje)}</p>
        <div class="fila-acciones"><a class="btn primario" href="tel:${esc(r.responsable.anexo)}">${icon('telefono')} Llamar a ${esc(r.responsable.nombre.split(' ')[0])} · ${esc(r.responsable.anexo)}</a>
        <a class="btn sutil" href="#/reportes">Reportar otra</a></div></div></div>`;
      form.hidden = true;
      toast('Aviso enviado al responsable (simulado).', { icono: 'campana' });
      const actual = await api('/incidencias');
      d.incidencias = actual.incidencias;
      pintar();
      c.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (err) {
      b.disabled = false;
      toast(err.message);
    }
  });

  /* --- Seguimiento --- */
  const lista = $('#lista', el);
  let filtro = '';
  function pintar() {
    const tipos = [...new Set(d.incidencias.map((i) => i.tipoNombre))];
    const filtros = $('#filtros', el);
    if (filtros) {
      filtros.hidden = tipos.length < 2;
      filtros.innerHTML = `<button class="chip" type="button" data-filtro="" aria-pressed="${!filtro}">Todas</button>${tipos.map((t) => `<button class="chip" type="button" data-filtro="${esc(t)}" aria-pressed="${t === filtro}">${esc(t)}</button>`).join('')}`;
    }
    const items = d.incidencias.filter((i) => !filtro || i.tipoNombre === filtro);
    lista.innerHTML = items.length ? `<ul class="lista">${items.map((i) => `<li class="fila">
      <span class="fila-top"><span class="mono">${esc(i.id)} · ${esc(fmtFecha(i.fecha))}</span><span class="fila-s">${icon('alerta')} ${esc(i.tipoNombre)}</span></span>
      <span class="fila-t">${esc(i.descripcion)}</span>
      <span class="fila-s">${esc(i.areaNombre)}${i.maquinaNombre ? ` · ${esc(i.maquinaNombre)}` : ''}${d.todas ? ` · reportó ${esc(i.nombre)}` : ''}${i.notificadoA ? ` · aviso a ${esc(i.notificadoA.nombre)}` : ''}</span>
    </li>`).join('')}</ul>` : vacio(d.todas ? 'No hay incidencias reportadas.' : 'Aún no reportaste incidencias.');
  }
  pintar();
  $('#filtros', el)?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-filtro]');
    if (b) { filtro = b.dataset.filtro; pintar(); }
  });
  return 'Reportar incidencia';
}
