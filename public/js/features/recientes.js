/** Últimos consultados (inicio del operario) guardados en el dispositivo, por usuario. */
import { local } from '../core/local.js';
import { session } from '../core/session.js';

const clave = () => `recientes.${session.user?.id}`;

export function registrarReciente(item) {
  const lista = local.get(clave(), []).filter((x) => !(x.tipo === item.tipo && x.id === item.id));
  lista.unshift({ ...item, t: Date.now() });
  local.set(clave(), lista.slice(0, 8));
}

export const recientes = (tipo) => local.get(clave(), []).filter((x) => !tipo || x.tipo === tipo);
