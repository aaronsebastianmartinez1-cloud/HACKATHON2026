/** Utilidades de DOM, formato y retroalimentación. */
import { icon } from '../ui/icons.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const p2 = (n) => String(n).padStart(2, '0');
const aFecha = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00`) : new Date(v));

/** 14/12/2026 08:30 (formato de la sección 6.3) */
export function fmtFecha(v) {
  if (!v) return '—';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtDia(v);
  const d = aFecha(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
export function fmtDia(v) {
  if (!v) return '—';
  const d = aFecha(v);
  return Number.isNaN(d.getTime()) ? String(v) : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`;
}
export function hace(v) {
  const min = Math.round((Date.now() - aFecha(v).getTime()) / 6e4);
  if (min < 1) return 'hace instantes';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
}
export const fmtNum = (n) => Number(n).toLocaleString('es-PE');

export function toast(mensaje, { icono } = {}) {
  const caja = $('#toasts');
  if (!caja) return;
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.innerHTML = `${icono ? icon(icono) : ''}<span>${esc(mensaje)}</span>`;
  caja.append(t);
  requestAnimationFrame(() => t.classList.add('on'));
  setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.remove(), 300); }, 3400);
}

/** Retroalimentación háptica breve (10.6). */
export function haptico(ms = 10) {
  try { navigator.vibrate?.(ms); } catch { /* no disponible */ }
}

export async function copiar(texto, mensaje = 'Copiado') {
  try {
    await navigator.clipboard.writeText(texto);
    toast(mensaje, { icono: 'copiar' });
  } catch {
    toast(`Anexo: ${texto}`);
  }
}

export const movimientoReducido = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.movimiento === 'reducido';
