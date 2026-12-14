/**
 * Cliente de la API segura. Envía el token en cada consulta y marca las respuestas
 * servidas desde caché sin conexión (FS03) con la fecha de su última actualización.
 */
import { session } from './session.js';

export class ApiError extends Error {
  constructor(status, datos) {
    super(datos?.mensaje || 'No se pudo completar la consulta.');
    this.status = status;
    this.datos = datos || {};
  }
}

export async function api(ruta, { metodo = 'GET', cuerpo } = {}) {
  let res;
  try {
    res = await fetch(`/api${ruta}`, {
      method: metodo,
      headers: {
        'Content-Type': 'application/json',
        ...(session.token ? { Authorization: `Bearer ${session.token}` } : {})
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined
    });
  } catch {
    throw new ApiError(0, { mensaje: 'Sin conexión. Revisa tu red e inténtalo de nuevo.', sinRed: true });
  }

  let datos = null;
  try { datos = await res.json(); } catch { /* respuesta sin cuerpo */ }

  if (res.status === 401 && session.token) {
    session.cerrar();
    location.hash = '#/acceso';
  }
  if (!res.ok) throw new ApiError(res.status, datos);

  const cache = res.headers.get('X-Hilo-Cache');
  if (cache && datos && typeof datos === 'object') datos._cache = cache;
  return datos;
}
