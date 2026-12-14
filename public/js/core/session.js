/**
 * Sesión (token firmado + perfil) y preferencias de accesibilidad (FS07).
 * Los permisos solo guían la interfaz: el servidor vuelve a validar cada consulta.
 */
import { local } from './local.js';

export const session = {
  token: null,
  user: null,
  areas: [],
  sistema: {},

  cargar() {
    const s = local.get('sesion', {});
    this.token = s.token || null;
    this.user = s.user || null;
    this.areas = s.areas || [];
    this.sistema = s.sistema || {};
  },
  guardar(token, { usuario, areas, sistema }) {
    this.token = token ?? this.token;
    this.user = usuario;
    this.areas = areas || this.areas;
    this.sistema = sistema || this.sistema;
    local.set('sesion', { token: this.token, user: this.user, areas: this.areas, sistema: this.sistema });
  },
  cerrar() {
    this.token = null;
    this.user = null;
    local.del('sesion');
    // Limpia en el dispositivo los datos guardados para este rol (11.3, seguridad).
    navigator.serviceWorker?.controller?.postMessage({ tipo: 'limpiar-datos' });
  },
  puede(permiso) {
    return (this.user?.permisos || []).includes(permiso);
  },
  area(id) {
    return this.areas.find((a) => a.id === id);
  }
};

const PREF_DEFECTO = { letra: 'normal', tema: 'auto', contraste: false, movimiento: false };

export const prefs = {
  datos: { ...PREF_DEFECTO },
  cargar() {
    this.datos = { ...PREF_DEFECTO, ...local.get('prefs', {}) };
    this.aplicar();
  },
  fijar(clave, valor) {
    this.datos[clave] = valor;
    local.set('prefs', this.datos);
    this.aplicar();
  },
  aplicar() {
    const r = document.documentElement;
    r.dataset.letra = this.datos.letra;
    r.dataset.tema = this.datos.tema;
    r.dataset.contraste = this.datos.contraste ? 'alto' : '';
    r.dataset.movimiento = this.datos.movimiento ? 'reducido' : '';
    const oscuro = this.datos.tema === 'oscuro' || (this.datos.tema === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oscuro ? '#1C1410' : '#FFFFFF');
  }
};
