/**
 * Fichas de máquina por QR (valor agregado de TRAMA).
 * Escaneas la etiqueta de la máquina y en una sola pantalla tienes: qué procedimiento seguir,
 * el bloqueo de energía obligatorio, a quién llamar y el reporte de falla ya precargado.
 */
import { api } from '../core/api.js';
import { ir } from '../core/router.js';
import { $, esc, hace } from '../core/dom.js';
import { icon } from '../ui/icons.js';
import { estado, etiquetaProc, fuente, vacio } from '../ui/components.js';
import { escanerDisponible, escanear, destinoEscaneo } from '../features/scanner.js';
import { registrarReciente } from '../features/recientes.js';

/** Lista de máquinas visibles y botón para escanear. */
export async function lista(el) {
  const d = await api('/maquinas');
  el.innerHTML = `<section class="vista">
    <header class="vista-h"><h1>Máquinas</h1>
      <p>Escanea el código QR pegado en la máquina, o elígela de la lista: verás sus procedimientos, a quién llamar y podrás reportar una falla en un toque.</p></header>
    ${botonEscanear()}
    ${d.maquinas.length ? `<ul class="maquinas">${d.maquinas.map(filaMaquina).join('')}</ul>` : vacio('No hay máquinas en tu área.')}
  </section>`;
  conectarEscaneo(el);
  return 'Máquinas';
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
