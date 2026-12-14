/** Gráficos minimalistas (10.5): barras de carga con la crítica en acento y tendencia con trazo de puntada. */
import { icon } from './icons.js';
import { esc, fmtNum } from '../core/dom.js';

export function barrasCarga(etapas) {
  const max = Math.max(0.01, ...etapas.map((e) => e.ocupacion));
  return `<ul class="barras">${etapas.map((e) => `
    <li class="barra${e.critica ? ' barra-critica' : ''}">
      <span class="barra-l">${icon(e.icono)}${esc(e.nombre)}</span>
      <span class="barra-v" aria-hidden="true"><i style="--w:${((e.ocupacion / max) * 100).toFixed(1)}%"></i></span>
      <span class="barra-n"><b>${e.ocupacion.toFixed(1)} días</b> de carga · ${fmtNum(e.prendas)} prendas · ${e.pedidos} pedidos${e.critica ? ' · <b>Cuello de botella</b>' : ''}</span>
    </li>`).join('')}</ul>`;
}

export function lineaTendencia(serie, { unidad = 'prendas' } = {}) {
  if (!serie?.length) return '';
  const W = 640, H = 200, px = 16, pt = 28, pb = 30;
  const vals = serie.map((s) => s.valor);
  const min = Math.min(...vals) * 0.9, max = Math.max(...vals) * 1.05;
  const x = (i) => px + (i / (serie.length - 1)) * (W - px * 2 - 70);
  const y = (v) => pt + (1 - (v - min) / (max - min || 1)) * (H - pt - pb);
  const puntos = serie.map((s, i) => `${x(i).toFixed(1)},${y(s.valor).toFixed(1)}`).join(' ');
  const ult = serie.at(-1);
  const dia = (iso) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const resumen = `Tendencia de ${serie.length} días: de ${fmtNum(serie[0].valor)} a ${fmtNum(ult.valor)} ${unidad} por día.`;
  return `<svg class="grafico-linea" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(resumen)}">
    <line class="base" x1="${px}" x2="${W - px - 70}" y1="${H - pb}" y2="${H - pb}"/>
    <polyline class="trazo" points="${puntos}"/>
    <circle class="punto" cx="${x(serie.length - 1)}" cy="${y(ult.valor)}" r="5"/>
    <text class="etq-fuerte" x="${x(serie.length - 1) + 10}" y="${y(ult.valor) + 5}">${fmtNum(ult.valor)}</text>
    <text x="${px}" y="${H - 8}">${dia(serie[0].fecha)}</text>
    <text x="${W - px - 70}" y="${H - 8}" text-anchor="end">${dia(ult.fecha)}</text>
  </svg>`;
}
