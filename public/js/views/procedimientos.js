/**
 * Procedimientos (RF01, RF04, RF05, FS01): búsqueda en lenguaje natural dentro de las áreas
 * permitidas, derivación cuando la confianza es baja y detalle paso a paso con fuente y versión.
 */
import { api } from '../core/api.js';
import { session } from '../core/session.js';
import { ir } from '../core/router.js';
import { $, esc, fmtDia } from '../core/dom.js';
import { icon } from '../ui/icons.js';
import { contacto, etiquetaProc, fuente, valoracion, segmentado, vacio, iconoArea } from '../ui/components.js';
import { vozDisponible, dictar } from '../features/voice.js';
import { recientes, registrarReciente } from '../features/recientes.js';
import { momentoOportuno } from '../features/install.js';
import { local } from '../core/local.js';

function formularioBusqueda(q) {
  return `<form class="buscador" id="f" role="search">
    <div class="buscador-campo">${icon('buscar')}
      <label class="sr-only" for="q">Pregunta</label>
      <input class="input" id="q" autocomplete="off" maxlength="200" value="${esc(q)}" placeholder="Ej. ¿cómo cambio la aguja de la máquina de costura?">
    </div>
    ${vozDisponible() ? `<button class="btn-icono" type="button" id="mic" aria-label="Dictar pregunta">${icon('mic')}</button>` : ''}
    <button class="btn primario" type="submit">${icon('buscar')}<span>Buscar</span></button>
  </form>`;
}

function agrupar(lista) {
  const grupos = new Map();
  for (const p of lista) {
    if (!grupos.has(p.areaNombre)) grupos.set(p.areaNombre, []);
    grupos.get(p.areaNombre).push(p);
  }
  return [...grupos.entries()].map(([nombre, ps]) => `<section><h2 class="h-sec">${icon(iconoArea(ps[0].area))} ${esc(nombre)}</h2>
    <ul class="etiquetas">${ps.map(etiquetaProc).join('')}</ul></section>`).join('');
}

export async function lista(el, { query }) {
  const q = (query.q || '').trim();
  const soloRecientes = query.recientes === '1';
  const u = session.user;

  el.innerHTML = `<section class="vista">
    <header class="vista-h">
      <h1>Procedimientos</h1>
      <p>${u.rol === 'operario' ? `Procedimientos vigentes de ${esc(u.areaNombre)} y de seguridad.` : u.rol === 'supervisor' ? `De ${esc(u.areaNombre)} y sus áreas vinculadas.` : 'Todos los procedimientos vigentes de la planta.'}</p>
    </header>
    ${formularioBusqueda(q)}
    <div id="res"></div>
  </section>`;

  const input = $('#q', el);
  const buscar = (t) => ir(t.trim() ? `#/procedimientos?q=${encodeURIComponent(t.trim())}` : '#/procedimientos');
  $('#f', el).addEventListener('submit', (e) => { e.preventDefault(); buscar(input.value); });
  $('#mic', el)?.addEventListener('click', () => dictar(input, { alTerminar: buscar }));
  const res = $('#res', el);

  if (soloRecientes) {
    const r = recientes('proc');
    res.innerHTML = `<h2 class="h-sec">Mis procedimientos recientes</h2>${r.length
      ? `<ul class="lista">${r.map((x) => `<li><a class="fila" href="#/procedimientos/${esc(x.id)}"><span class="mono muted">${esc(x.id)}</span><span class="fila-t">${esc(x.titulo)}</span></a></li>`).join('')}</ul>`
      : vacio('Aún no has abierto procedimientos.')}`;
    return 'Procedimientos recientes';
  }

  // Solo se registra la consulta sin respuesta al enviar una búsqueda (RF05).
  const datos = await api(`/procedimientos?registrar=${q ? 1 : 0}&q=${encodeURIComponent(q)}`);

  if (!q) {
    res.innerHTML = agrupar(datos.resultados) || vacio('No hay procedimientos disponibles para tu rol.');
    return 'Procedimientos';
  }

  if (datos.suficiente) {
    const [mejor, ...otros] = datos.resultados;
    res.innerHTML = `<section class="vista" style="gap:16px">
      <h2 class="h-sec">Procedimiento aplicable</h2>
      <ul class="etiquetas">${etiquetaProc(mejor)}</ul>
      ${fuente(mejor.fuente, datos._cache)}
      ${otros.length ? `<h2 class="h-sec">Otras coincidencias</h2><ul class="etiquetas">${otros.map(etiquetaProc).join('')}</ul>` : ''}
    </section>`;
    momentoOportuno();
  } else {
    const d = datos.derivacion;
    res.innerHTML = `<div class="vista" style="gap:16px">
      <div class="aviso aviso-derivacion" role="status">${icon('info')}<div>
        <p class="aviso-t">${esc(d.mensaje)}</p>
        <p>No encontré un procedimiento vigente que responda «${esc(q)}» dentro de tu alcance.${d.consultaId ? ` Registré la consulta <span class="mono">${esc(d.consultaId)}</span> para Supervisión.` : ''}</p>
        <p>Te sugiero consultar a:</p>
      </div></div>
      ${contacto(d.contacto)}
      ${datos.resultados.length ? `<h2 class="h-sec">Coincidencias parciales (baja confianza)</h2><ul class="etiquetas">${datos.resultados.map(etiquetaProc).join('')}</ul>` : ''}
    </div>`;
  }
  return `Buscar: ${q}`;
}

function vistaTarjetas(p, i) {
  const s = p.pasos[i];
  return `<div class="paso-card" aria-live="polite">
    <div class="paso-puntos" aria-hidden="true">${p.pasos.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>
    <p class="paso-num">Paso ${i + 1} de ${p.pasos.length}</p>
    <div class="paso-icono">${icon(s.icono)}</div>
    <p class="paso-texto">${esc(s.texto)}</p>
    <div class="paso-nav">
      <button class="btn" type="button" data-paso="${i - 1}" ${i === 0 ? 'disabled' : ''}>Anterior</button>
      ${i < p.pasos.length - 1
        ? `<button class="btn primario" type="button" data-paso="${i + 1}">Siguiente ${icon('flecha')}</button>`
        : `<button class="btn primario" type="button" data-paso="0">${icon('check')} Volver al inicio</button>`}
    </div>
  </div>`;
}

const vistaLista = (p) => `<ol class="pasos-lista">${p.pasos.map((s) => `<li><span class="paso-li">${icon(s.icono)}<span>${esc(s.texto)}</span></span></li>`).join('')}</ol>`;

export async function detalle(el, { params }) {
  const { procedimiento: p, fuente: f, editable, auditId, _cache } = await api(`/procedimientos/${encodeURIComponent(params.id)}`);
  registrarReciente({ tipo: 'proc', id: p.id, titulo: p.titulo });
  let modo = local.get('modoPasos') || (session.user.rol === 'operario' ? 'tarjetas' : 'lista');
  let paso = 0;

  el.innerHTML = `<section class="vista">
    <a class="volver" href="#/procedimientos">${icon('flecha')} Procedimientos</a>
    <header class="detalle-h">
      <p class="eyebrow">${esc(p.id)} · ${esc(p.areaNombre)}</p>
      <h1>${esc(p.titulo)}</h1>
      <div class="fila-acciones">
        <span class="estado">${icon('check')} Vigente · v${esc(p.version)} · desde ${esc(fmtDia(p.vigencia))}</span>
        ${p.porActualizar ? `<span class="estado estado-en_riesgo">${icon('reloj')} Por actualizar</span>` : ''}
      </div>
      ${fuente(f, _cache)}
    </header>
    <div class="fila-acciones" style="justify-content:space-between;align-items:center">
      ${segmentado('Modo de lectura', [{ v: 'tarjetas', l: 'Paso a paso' }, { v: 'lista', l: 'Lista completa' }], modo)}
      ${editable ? `<a class="btn" href="#/control/editar/${esc(p.id)}">${icon('editar')} Editar y publicar versión</a>` : ''}
    </div>
    <div id="pasos"></div>
    ${valoracion(auditId)}
    ${p.historial?.length ? `<section><h2 class="h-sec">Historial de versiones</h2><ul class="lista">
      ${p.historial.map((h) => `<li class="fila"><span class="fila-top"><span class="mono">v${esc(h.version)}</span><span class="estado">${icon('circulo')} Obsoleta</span></span><span class="fila-s">Vigente desde ${esc(fmtDia(h.vigencia))}</span></li>`).join('')}
    </ul></section>` : ''}
  </section>`;

  const caja = $('#pasos', el);
  const pintar = () => { caja.innerHTML = modo === 'tarjetas' ? vistaTarjetas(p, paso) : vistaLista(p); };
  pintar();

  el.querySelector('.seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    modo = b.dataset.v;
    local.set('modoPasos', modo);
    el.querySelectorAll('.seg [role=radio]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    pintar();
  });
  caja.addEventListener('click', (e) => {
    const b = e.target.closest('[data-paso]');
    if (!b) return;
    paso = Math.max(0, Math.min(p.pasos.length - 1, Number(b.dataset.paso)));
    pintar();
    caja.querySelector('[data-paso]:not([disabled]).primario, [data-paso]:not([disabled])')?.focus();
  });
  caja.addEventListener('keydown', (e) => {
    if (modo !== 'tarjetas') return;
    if (e.key === 'ArrowRight' && paso < p.pasos.length - 1) { paso += 1; pintar(); }
    if (e.key === 'ArrowLeft' && paso > 0) { paso -= 1; pintar(); }
  });
  return p.titulo;
}
