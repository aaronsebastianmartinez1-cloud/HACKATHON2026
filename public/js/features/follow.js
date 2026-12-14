/** Seguir un pedido (FS05): aviso interno cuando cambia de etapa. */
import { api } from '../core/api.js';
import { local } from '../core/local.js';
import { session } from '../core/session.js';
import { toast } from '../core/dom.js';

const clave = () => `seguidos.${session.user?.id}`;

export const seguidos = () => local.get(clave(), {});
export const siguiendo = (codigo) => Object.prototype.hasOwnProperty.call(seguidos(), codigo);

export function alternar(pedido) {
  const s = seguidos();
  if (siguiendo(pedido.codigo)) delete s[pedido.codigo];
  else s[pedido.codigo] = { etapa: pedido.etapa, producto: pedido.producto };
  local.set(clave(), s);
  return siguiendo(pedido.codigo);
}

export async function revisar() {
  if (!session.token || !session.puede('pedidos')) return;
  const s = seguidos();
  let cambio = false;
  for (const codigo of Object.keys(s)) {
    try {
      const { pedido } = await api(`/pedidos/${encodeURIComponent(codigo)}?seguimiento=1`);
      if (pedido.etapa !== s[codigo].etapa) {
        toast(`${codigo} pasó a ${pedido.etapaNombre}`, { icono: 'campana' });
        s[codigo].etapa = pedido.etapa;
        cambio = true;
      }
    } catch { /* fuera de alcance o sin red: se intenta luego */ }
  }
  if (cambio) local.set(clave(), s);
}

let temporizador = null;
export function vigilar() {
  clearInterval(temporizador);
  revisar();
  temporizador = setInterval(revisar, 60000);
}
