/** Almacenamiento local tolerante a fallos (modo privado, cuota, etc.). */
export const local = {
  get(clave, porDefecto = null) {
    try {
      const v = localStorage.getItem(`hilo.${clave}`);
      return v == null ? porDefecto : JSON.parse(v);
    } catch {
      return porDefecto;
    }
  },
  set(clave, valor) {
    try { localStorage.setItem(`hilo.${clave}`, JSON.stringify(valor)); } catch { /* sin almacenamiento */ }
  },
  del(clave) {
    try { localStorage.removeItem(`hilo.${clave}`); } catch { /* sin almacenamiento */ }
  }
};
