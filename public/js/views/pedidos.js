/** Pedidos (RF02, RF04, FS05, FS06): lista permitida por rol y detalle con el hilo de avance. */
import { api } from '../core/api.js';
import { session } from '../core/session.js';
import { ir } from '../core/router.js';
import { $, esc, fmtFecha, fmtDia, fmtNum, hace, toast } from '../core/dom.js';
import { icon } from '../ui/icons.js';
import { estado, fuente, hilo, animarHilos, filaPedido, vacio, esqueleto, iconoArea } from '../ui/components.js';
import { escanerDisponible, escanear } from '../features/scanner.js';
import { siguiendo, alternar } from '../features/follow.js';
import { registrarReciente } from '../features/recientes.js';
import { momentoOportuno } from '../features/install.js';

const FILTROS = [
  { v: '', l: 'Todos' }, { v: 'riesgo', l: 'En riesgo' }, { v: 'activos', l: 'Activos' }, { v: 'completados', l: 'Completados' }
];

export async function lista(el, { query }) {
  const u = session.user;
  const plan = u.rol === 'planeamiento';
  const filtro = plan ? (query.filtro || '') : '';

  el.innerHTML = `<section class="vista">
    <header class="vista-h">
      <h1>Pedidos</h1>
      <p>${plan ? 'Todos los pedidos de la planta.' : `Pedidos que hoy están en ${esc(u.areaNombre)}.`}</p>
    </header>
    <form class="buscador" id="f" role="search">
      <div class="buscador-campo">${icon('carrete')}
        <label class="sr-only" for="codigo">Código del pedido</label>
        <input class="input mono" id="codigo" autocomplete="off" maxlength="20" placeholder="Código del pedido, ej. PD-24860" value="${esc(query.q || '')}">
      </div>
      ${escanerDisponible() ? `<button class="btn-icono" type="button" id="scan" aria-label="Escanear código">${icon('qr')}</button>` : ''}
      <button class="btn primario" type="submit">${icon('buscar')}<span>Consultar</span></button>
    </form>
    ${plan ? `<div class="chips" role="group" aria-label="Filtro">${FILTROS.map((f) =>
      `<a class="chip" href="#/pedidos${f.v ? `?filtro=${f.v}` : ''}" aria-pressed="${filtro === f.v}">${esc(f.l)}</a>`).join('')}</div>` : ''}
    <div id="resumen"></div>
    <div id="lista">${esqueleto(5)}</div>
  </section>`;

  const input = $('#codigo', el);
  const consultar = (valor) => {
    const t = String(valor || '').trim();
    if (!t) return input.focus();
    ir(`#/pedidos/${encodeURIComponent(t.toUpperCase())}`);
  };
  $('#f', el).addEventListener('submit', (e) => { e.preventDefault(); consultar(input.value); });
  $('#scan', el)?.addEventListener('click', async () => { const c = await escanear(); if (c) consultar(c); });

  const datos = await api(`/pedidos?filtro=${encodeURIComponent(filtro)}`);
  $('#lista', el).innerHTML = datos.pedidos.length
    ? `<ul class="lista">${datos.pedidos.map(filaPedido).join('')}</ul><div style="margin-top:12px">${fuente(datos.fuente, datos._cache)}</div>`
    : vacio(plan ? 'No hay pedidos con ese filtro.' : 'No hay pedidos en tu área en este momento.');

  // Supervisor: resumen de carga de su área (matriz 4.1).
  if (session.puede('carga_area')) {
    api('/carga').then((c) => {
      const e = c.etapas[0];
      if (!e) return;
      $('#resumen', el).innerHTML = `<div class="kpis">
        <div class="kpi"><b>${e.pedidos}</b><span>Pedidos en ${esc(e.nombre)}</span></div>
        <div class="kpi"><b>${fmtNum(e.prendas)}</b><span>Prendas por procesar</span></div>
        <div class="kpi kpi-acento"><b>${e.ocupacion.toFixed(1)} d</b><span>Días de carga</span></div>
        <div class="kpi"><b>${e.retrasados}</b><span>Con retraso</span></div>
      </div>`;
    }).catch(() => {});
  }
  return 'Pedidos';
}

export async function detalle(el, { params }) {
  const { pedido: p, fuente: f, auditId, _cache } = await api(`/pedidos/${encodeURIComponent(params.codigo)}`);
  const u = session.user;
  registrarReciente({ tipo: 'pedido', id: p.codigo, titulo: p.producto });
  const conFechas = u.rol !== 'operario';

  el.innerHTML = `<section class="vista">
    <a class="volver" href="#/pedidos">${icon('flecha')} Pedidos</a>
    <header class="detalle-h">
      <p class="eyebrow">Pedido</p>
      <p class="codigo-grande">${esc(p.codigo)}</p>
      <h1>${esc(p.producto)}</h1>
      <div class="fila-acciones">${estado(p.estado, p.estadoNombre)}${p.riesgo ? estado(p.riesgo, p.riesgoNombre) : ''}</div>
    </header>

    <div class="tarjeta tarjeta-acento">
      <div class="avance-grande"><b>${p.avance} %</b><span>de avance total · ${p.etapa ? `en ${esc(p.etapaNombre)} (${p.avanceEtapa} % de la etapa)` : 'despachado'}</span></div>
      ${p.motivo ? `<p style="margin-top:10px">${icon('pausa')} <b>En espera:</b> ${esc(p.motivo)}</p>` : ''}
      <div style="margin-top:22px">${hilo(p.hilo, { detalle: conFechas })}</div>
    </div>

    <dl class="meta">
      <div><dt>Etapa actual</dt><dd>${esc(p.etapaNombre)}</dd></div>
      <div><dt>Cantidad</dt><dd>${fmtNum(p.cantidad)} prendas</dd></div>
      <div><dt>Última actualización</dt><dd>${esc(fmtFecha(p.ultimaActualizacion))}<br><small class="muted">${hace(p.ultimaActualizacion)}</small></dd></div>
      ${p.cliente ? `<div><dt>Cliente</dt><dd>${esc(p.cliente)}</dd></div><div><dt>Compromiso</dt><dd>${esc(fmtDia(p.fechaCompromiso))}</dd></div>` : ''}
    </dl>

    ${conFechas ? `<section><h2 class="h-sec">Avance por etapa</h2><div class="tabla-c"><table class="tabla">
      <thead><tr><th>Etapa</th><th>Estado</th><th>Inicio</th><th>Fin</th></tr></thead>
      <tbody>${p.hilo.map((e) => `<tr><td>${icon(iconoArea(e.area))} ${esc(e.nombre)}</td><td>${estado(e.estado)}</td><td class="mono">${esc(fmtFecha(e.inicio))}</td><td class="mono">${esc(fmtFecha(e.fin))}</td></tr>`).join('')}</tbody>
    </table></div></section>` : ''}

    <div class="fila-acciones">
      <button class="btn" type="button" id="seguir">${icon(siguiendo(p.codigo) ? 'marcador' : 'marcadorVacio')}<span>${siguiendo(p.codigo) ? 'Dejar de seguir' : 'Seguir pedido'}</span></button>
      ${p.etapa ? `<a class="btn" href="#/responsables?area=${esc(p.etapa)}">${icon('telefono')} Contactar responsable de ${esc(p.etapaNombre)}</a>` : ''}
    </div>
    ${fuente(f, _cache)}
  </section>`;

  animarHilos(el);
  $('#seguir', el).addEventListener('click', (e) => {
    const on = alternar(p);
    e.currentTarget.innerHTML = `${icon(on ? 'marcador' : 'marcadorVacio')}<span>${on ? 'Dejar de seguir' : 'Seguir pedido'}</span>`;
    toast(on ? `Te avisaremos cuando ${p.codigo} cambie de etapa.` : `Dejaste de seguir ${p.codigo}.`, { icono: 'campana' });
  });
  if (auditId) momentoOportuno();
  return p.codigo;
}
