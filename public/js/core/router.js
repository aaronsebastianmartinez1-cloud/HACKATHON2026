/** Enrutador por hash: #/ruta/:param?clave=valor */
const rutas = [];

export function ruta(patron, vista, nav) {
  const claves = [];
  const re = new RegExp(`^${patron.replace(/:(\w+)/g, (_, k) => { claves.push(k); return '([^/]+)'; })}$`);
  rutas.push({ re, claves, vista, nav });
}

export function analizar() {
  const h = location.hash.replace(/^#/, '') || '/inicio';
  const [path, qs = ''] = h.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs));
  for (const r of rutas) {
    const m = path.match(r.re);
    if (m) {
      const params = Object.fromEntries(r.claves.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      return { path, query, coincidencia: { vista: r.vista, nav: r.nav, params } };
    }
  }
  return { path, query, coincidencia: null };
}

export function iniciar(alCambiar) {
  const correr = () => alCambiar(analizar());
  addEventListener('hashchange', correr);
  correr();
}

export function ir(hash) {
  if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
