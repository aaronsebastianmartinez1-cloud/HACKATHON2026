/** Componentes de interfaz reutilizables (HTML como texto, siempre escapado). */
import { icon } from './icons.js';
import { esc, fmtFecha, fmtDia } from '../core/dom.js';
import { session } from '../core/session.js';

export const ESTADO_ICONO = {
  en_curso: 'progreso', retrasado: 'arena', en_espera: 'pausa', completado: 'check', pendiente: 'circulo',
  a_tiempo: 'check', en_riesgo: 'alerta', entregado: 'caja'
};
const ESTADO_NOMBRE = { en_curso: 'En curso', retrasado: 'Retrasado', en_espera: 'En espera', completado: 'Completado', pendiente: 'Pendiente' };

export const iconoArea = (id) => (id === 'general' || id === 'planta' ? 'escudo' : session.area(id)?.icono || 'info');

/** Estado con icono de silueta y texto (los estados no usan colores adicionales, 10.2). */
export function estado(id, nombre) {
  return `<span class="estado estado-${esc(id)}">${icon(ESTADO_ICONO[id] || 'circulo')}<span>${esc(nombre || ESTADO_NOMBRE[id] || id)}</span></span>`;
}

/** Etiqueta “Fuente: documento · versión · fecha” (RF04) y sello sin conexión (FS03). */
export function fuente(f, cache) {
  if (!f) return cache ? selloOffline(cache) : '';
  return `<p class="fuente">${icon('doc')}<span>Fuente: ${esc(f.doc)} · ${esc(f.version)} · ${esc(fmtFecha(f.fecha))}</span></p>${cache ? selloOffline(cache) : ''}`;
}
export const selloOffline = (fecha) =>
  `<p class="sello-offline">${icon('nube')}<span>Sin conexión · Actualizado el ${esc(fmtFecha(fecha))}</span></p>`;

/** Hilo de avance: seis nudos (etapas); el tramo completado se dibuja en acento. */
export function hilo(etapas, { detalle = false, compacto = false } = {}) {
  const n = etapas.length;
  let actual = etapas.findIndex((e) => e.estado === 'en_curso' || e.estado === 'en_espera');
  if (actual < 0) actual = etapas.every((e) => e.estado === 'completado') ? n - 1 : 0;
  const p = n > 1 ? actual / (n - 1) : 1;
  return `<ol class="hilo${compacto ? ' hilo-compacto' : ''}" style="--p:${p.toFixed(3)}" aria-label="Avance por etapas">
    ${etapas.map((e) => `
      <li class="nudo nudo-${esc(e.estado)}"${e.estado === 'en_curso' || e.estado === 'en_espera' ? ' aria-current="step"' : ''}>
        <span class="nudo-punto" aria-hidden="true"></span>
        <span class="nudo-t">${esc(e.nombre)}</span>
        ${compacto ? `<span class="sr-only">${esc(ESTADO_NOMBRE[e.estado])}</span>` : `<span class="nudo-s">${esc(ESTADO_NOMBRE[e.estado])}${detalle && e.inicio ? `<br>${esc(fmtFecha(e.inicio))}` : ''}</span>`}
      </li>`).join('')}
    <span class="hilo-fondo" aria-hidden="true"></span><span class="hilo-trazo" aria-hidden="true"></span>
  </ol>`;
}
/** El hilo se dibuja desde la primera etapa hasta la actual al abrir (600 ms). */
export function animarHilos(raiz = document) {
  requestAnimationFrame(() => requestAnimationFrame(() => raiz.querySelectorAll('.hilo:not(.listo)').forEach((h) => h.classList.add('listo'))));
}

export function restringido(mensaje) {
  return `<div class="aviso" role="status">${icon('candado')}<div><p class="aviso-t">Acceso restringido</p><p>${esc(mensaje || 'No tienes acceso a esa información.')}</p></div></div>`;
}

export function errorCaja(e) {
  const sinRed = e?.datos?.sinRed || e?.status === 503;
  return `<div class="aviso" role="alert">${icon(sinRed ? 'nube' : 'alerta')}<div><p class="aviso-t">${sinRed ? 'Sin conexión' : 'No se pudo cargar'}</p><p>${esc(e?.message || 'Inténtalo de nuevo.')}</p></div></div>`;
}

export const vacio = (mensaje) => `<p class="vacio">${esc(mensaje)}</p>`;

export function esqueleto(n = 4) {
  return `<div class="esqueleto" aria-busy="true" aria-label="Cargando">${'<i></i>'.repeat(n)}</div>`;
}

/** Ficha de contacto con acciones de llamar o copiar anexo (RF09). */
export function contacto(c, { principal = false, editable = false } = {}) {
  if (!c) return '';
  return `<article class="contacto${principal ? ' contacto-principal' : ''}" data-contacto="${esc(c.id)}">
    <div class="contacto-i">${icon('persona')}</div>
    <div>
      <p class="contacto-n">${esc(c.nombre)}</p>
      <p class="contacto-c">${esc(c.cargo)}</p>
      <p class="contacto-m">${esc(c.areaNombre)} · Turno ${esc(c.turno)} · <span class="mono">Anexo ${esc(c.anexo)}</span></p>
    </div>
    <div class="contacto-a">
      <a class="btn-icono" href="tel:${esc(c.anexo)}" aria-label="Llamar a ${esc(c.nombre)}">${icon('telefono')}</a>
      <button class="btn-icono" type="button" data-copiar="${esc(c.anexo)}" aria-label="Copiar anexo de ${esc(c.nombre)}">${icon('copiar')}</button>
      ${editable ? `<button class="btn-icono" type="button" data-editar-contacto="${esc(c.id)}" aria-label="Editar ${esc(c.nombre)}">${icon('editar')}</button>` : ''}
    </div>
  </article>`;
}

/** Tarjeta de procedimiento como etiqueta de prenda. */
export function etiquetaProc(p) {
  return `<li><a class="etiqueta-card" href="#/procedimientos/${esc(p.id)}">
    <span class="etq-ojal" aria-hidden="true"></span>
    <span class="etq-cod">${esc(p.id)} · v${esc(p.version)}</span>
    <span class="etq-t">${esc(p.titulo)}</span>
    ${p.confianza != null ? `<span class="etq-conf">Coincidencia ${Math.round(p.confianza * 100)} %</span>` : ''}
    <span class="etq-m">${icon(iconoArea(p.area))} ${esc(p.areaNombre)} · ${p.pasosN} pasos · ${esc(fmtDia(p.vigencia))}
      ${p.porActualizar ? `<span class="etq-alerta">${icon('reloj')} Por actualizar</span>` : ''}</span>
  </a></li>`;
}

/** Fila de pedido para listas. */
export function filaPedido(v) {
  return `<li><a class="fila" href="#/pedidos/${esc(v.codigo)}">
    <span class="fila-top"><span class="mono">${esc(v.codigo)}</span>${estado(v.estado, v.estadoNombre)}</span>
    <span class="fila-t">${esc(v.producto)}</span>
    <span class="fila-s">${icon(iconoArea(v.etapa))} ${esc(v.etapaNombre)} · ${v.avance} % · ${esc(String(v.cantidad.toLocaleString('es-PE')))} prendas
      ${v.riesgo ? ` · ${estado(v.riesgo, v.riesgoNombre)}` : ''}</span>
    <span class="barra-avance" aria-hidden="true"><i style="--w:${v.avance}%"></i></span>
  </a></li>`;
}

/** Valoración de respuesta (FS08) con salida “No era esto” hacia RF05. */
export function valoracion(auditId, { noEra = false } = {}) {
  if (!auditId) return '';
  return `<div class="valoracion" data-audit="${esc(auditId)}">
    <span>¿Te sirvió?</span>
    <button class="btn-icono" type="button" data-util="1" aria-label="Sí, me sirvió">${icon('pulgar')}</button>
    <button class="btn-icono" type="button" data-util="0" aria-label="No me sirvió">${icon('pulgarAbajo')}</button>
    ${noEra ? '<button class="no-era" type="button" data-no-era>No era esto</button>' : ''}
  </div>`;
}

export function segmentado(nombre, opciones, valor) {
  return `<div class="seg" role="radiogroup" aria-label="${esc(nombre)}">${opciones.map((o) => `<button type="button" role="radio" aria-checked="${o.v === valor}" data-v="${esc(o.v)}">${esc(o.l)}</button>`).join('')}</div>`;
}
