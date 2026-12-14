/**
 * Panel (FS04, FS09): carga por etapa y cuellos de botella, pedidos en riesgo y consultas
 * sin respuesta. Planeamiento ve el total; el Supervisor, el resumen de su área.
 */
import { api } from '../core/api.js';
import { session } from '../core/session.js';
import { esc, fmtFecha, fmtNum } from '../core/dom.js';
import { fuente, filaPedido, vacio, estado } from '../ui/components.js';
import { barrasCarga, lineaTendencia } from '../ui/charts.js';

export async function render(el, { query }) {
  const plan = session.puede('carga_total');
  const pestanas = [
    { id: 'carga', l: 'Carga por etapa' },
    ...(plan ? [{ id: 'riesgo', l: 'Pedidos en riesgo' }] : []),
    { id: 'consultas', l: 'Consultas sin respuesta' }
  ];
  const tab = pestanas.some((p) => p.id === query.tab) ? query.tab : 'carga';

  el.innerHTML = `<section class="vista">
    <header class="vista-h">
      <h1>${plan ? 'Panel de Planeamiento' : `Mi área · ${esc(session.user.areaNombre)}`}</h1>
      <p>${plan ? 'Visión global de pedidos, cuellos de botella y consultas que el sistema no pudo resolver.' : 'Resumen de carga y consultas de tu área.'}</p>
    </header>
    <div class="chips" role="tablist">${pestanas.map((p) => `<a class="chip" role="tab" href="#/panel?tab=${p.id}" aria-selected="${p.id === tab}" aria-pressed="${p.id === tab}">${esc(p.l)}</a>`).join('')}</div>
    <div id="panel-c"></div>
  </section>`;
  const c = el.querySelector('#panel-c');

  if (tab === 'carga') {
    const d = await api('/carga');
    const total = d.etapas.reduce((s, e) => s + e.pedidos, 0);
    const critica = d.etapas.find((e) => e.critica);
    c.innerHTML = `<div class="vista">
      <div class="kpis">
        <div class="kpi"><b>${total}</b><span>Pedidos en proceso</span></div>
        <div class="kpi"><b>${fmtNum(d.etapas.reduce((s, e) => s + e.prendas, 0))}</b><span>Prendas por procesar</span></div>
        <div class="kpi"><b>${d.etapas.reduce((s, e) => s + e.retrasados, 0)}</b><span>Pedidos con retraso</span></div>
        <div class="kpi kpi-acento"><b>${critica ? esc(critica.nombre) : `${d.etapas[0]?.ocupacion.toFixed(1) ?? 0} d`}</b><span>${critica ? 'Cuello de botella' : 'Días de carga'}</span></div>
      </div>
      <section class="tarjeta"><h2 class="h-sec">Carga por etapa (días de trabajo)</h2>${barrasCarga(d.etapas)}</section>
      <section class="tarjeta"><h2 class="h-sec">Avance diario · prendas ${plan ? 'terminadas' : 'procesadas'}</h2>${lineaTendencia(d.tendencia)}</section>
      ${fuente(d.fuente, d._cache)}
    </div>`;
  }

  if (tab === 'riesgo') {
    const d = await api('/pedidos?filtro=riesgo');
    c.innerHTML = d.pedidos.length
      ? `<ul class="lista">${d.pedidos.map(filaPedido).join('')}</ul><div style="margin-top:12px">${fuente(d.fuente, d._cache)}</div>`
      : vacio('No hay pedidos en riesgo.');
  }

  if (tab === 'consultas') {
    const d = await api('/consultas');
    c.innerHTML = `<p class="muted" style="margin-bottom:12px">${d.pendientes} pendientes. ${d.gestionar ? '<a href="#/control?tab=consultas">Atenderlas en Control</a>' : 'Supervisión las atiende y completa la base.'}</p>
      ${d.consultas.length ? `<div class="tabla-c"><table class="tabla">
        <thead><tr><th>Código</th><th>Consulta</th><th>Quién</th><th>Fecha</th><th>Estado</th></tr></thead>
        <tbody>${d.consultas.map((q) => `<tr><td class="mono">${esc(q.id)}</td><td>${esc(q.texto)}</td><td>${esc(q.nombre)}<br><small class="muted">${esc(q.rol)}</small></td><td class="mono">${esc(fmtFecha(q.fecha))}</td><td>${estado(q.estado === 'atendida' ? 'completado' : 'pendiente', q.estado === 'atendida' ? 'Atendida' : 'Pendiente')}</td></tr>`).join('')}</tbody>
      </table></div>` : vacio('No hay consultas sin respuesta. Cuando TRAMA no sepa algo, aparecerá aquí.')}`;
  }
  return plan ? 'Panel' : 'Mi área';
}
