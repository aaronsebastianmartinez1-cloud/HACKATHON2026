/** Inicio por rol (RF08, 10.8): búsqueda central, de tres a cinco accesos y últimos consultados. */
import { session } from '../core/session.js';
import { ir } from '../core/router.js';
import { $, esc, hace } from '../core/dom.js';
import { icon } from '../ui/icons.js';
import { api } from '../core/api.js';
import { botonEscanear, conectarEscaneo } from './maquinas.js';
import { vacio } from '../ui/components.js';
import { recientes } from '../features/recientes.js';
import { seguidos } from '../features/follow.js';
import { vozDisponible, dictar } from '../features/voice.js';

const ACCESOS = {
  operario: [
    { l: 'Buscar procedimiento', i: 'etiqueta', h: '#/procedimientos' },
    { l: 'Reportar incidencia', i: 'alerta', h: '#/reportes' },
    { l: '¿A quién llamo?', i: 'telefono', h: '#/responsables' },
    { l: 'Máquinas de mi área', i: 'herramienta', h: '#/maquinas' }
  ],
  supervisor: [
    { l: 'Control del sistema', i: 'escudo', h: '#/control' },
    { l: 'Usuarios y accesos', i: 'persona', h: '#/control?tab=usuarios' },
    { l: 'Pedidos de mi área', i: 'carrete', h: '#/pedidos' },
    { l: 'Incidencias de planta', i: 'alerta', h: '#/reportes' },
    { l: 'Etiquetas QR de máquinas', i: 'qr', h: '#/control?tab=maquinas' },
    { l: 'Responsables y escalamiento', i: 'telefono', h: '#/responsables' }
  ],
  planeamiento: [
    { l: 'Todos los pedidos', i: 'carrete', h: '#/pedidos' },
    { l: 'Pedidos en riesgo', i: 'arena', h: '#/pedidos?filtro=riesgo' },
    { l: 'Carga por etapa', i: 'barras', h: '#/panel' },
    { l: 'Incidencias de planta', i: 'alerta', h: '#/reportes' }
  ]
};

const CODIGO = /^\s*(?:pd[-\s]?)?(\d{5})\s*$/i;

export async function render(el) {
  const u = session.user;
  const conPedidos = session.puede('pedidos');
  const ultimos = recientes().filter((r) => conPedidos || r.tipo !== 'pedido').slice(0, 4);
  const RECIENTE = { pedido: ['#/pedidos/', 'carrete'], maquina: ['#/maquina/', 'qr'], proc: ['#/procedimientos/', 'etiqueta'] };
  const seg = Object.entries(seguidos());

  el.innerHTML = `<section class="vista">
    <header class="saludo">
      <p class="eyebrow">${esc(u.rolNombre)}${u.areaNombre ? ` · ${esc(u.areaNombre)}` : ''} · Turno ${esc(u.turno)}</p>
      <h1>Hola, ${esc(u.nombre.split(' ')[0])}</h1>
    </header>

    <div id="aviso" hidden></div>

    <form class="buscador" role="search" id="buscar">
      <div class="buscador-campo">${icon('buscar')}
        <label class="sr-only" for="q">Buscar</label>
        <input class="input" id="q" name="q" autocomplete="off" maxlength="200"
          placeholder="${conPedidos ? 'Pregunta cómo hacer algo o escribe un código de pedido' : 'Pregunta cómo hacer algo'}">
      </div>
      ${vozDisponible() ? `<button class="btn-icono" type="button" id="mic" aria-label="Dictar búsqueda">${icon('mic')}</button>` : ''}
      <button class="btn primario" type="submit">${icon('buscar')}<span>Buscar</span></button>
    </form>

    ${u.rol === 'operario' ? botonEscanear() : ''}

    <nav aria-label="Accesos rápidos"><ul class="accesos">
      ${ACCESOS[u.rol].map((a) => `<li><a class="acceso" href="${a.h}">${icon(a.i)}<span>${esc(a.l)}</span></a></li>`).join('')}
    </ul></nav>

    ${seg.length && conPedidos ? `<section><h2 class="h-sec">Pedidos que sigues</h2><ul class="lista">
      ${seg.map(([c, s]) => `<li><a class="fila" href="#/pedidos/${esc(c)}"><span class="fila-top"><span class="mono">${esc(c)}</span>${icon('marcador')}</span><span class="fila-t">${esc(s.producto)}</span></a></li>`).join('')}
    </ul></section>` : ''}

    <section><h2 class="h-sec">Últimos consultados</h2>
      ${ultimos.length ? `<ul class="lista">${ultimos.map((r) => `<li><a class="fila" href="${(RECIENTE[r.tipo] || RECIENTE.proc)[0]}${esc(r.id)}">
        <span class="fila-top"><span class="mono">${esc(r.id)}</span><span class="fila-s">${icon((RECIENTE[r.tipo] || RECIENTE.proc)[1])} ${hace(r.t)}</span></span>
        <span class="fila-t">${esc(r.titulo)}</span></a></li>`).join('')}</ul>`
        : vacio('Aquí verás lo último que consultaste.')}
    </section>
  </section>`;

  // Aviso de turno publicado por Supervisión (no bloquea el inicio si falla).
  api('/aviso').then(({ aviso }) => {
    if (!aviso) return;
    const caja = $('#aviso', el);
    caja.hidden = false;
    caja.innerHTML = `<div class="aviso aviso-derivacion" role="status">${icon('campana')}<div><p class="aviso-t">Aviso de turno</p><p>${esc(aviso.texto)}</p><p class="fila-s">${esc(aviso.autor)} · ${hace(aviso.fecha)}</p></div></div>`;
  }).catch(() => {});

  conectarEscaneo(el);
  const q = $('#q', el);
  const buscar = (texto) => {
    const t = texto.trim();
    if (!t) return q.focus();
    const m = t.match(CODIGO);
    if (m && conPedidos) return ir(`#/pedidos/PD-${m[1]}`);
    ir(`#/procedimientos?q=${encodeURIComponent(t)}`);
  };
  $('#buscar', el).addEventListener('submit', (e) => { e.preventDefault(); buscar(q.value); });
  $('#mic', el)?.addEventListener('click', () => dictar(q, { alTerminar: buscar }));
  return 'Inicio';
}
