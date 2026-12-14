/** Instalación como PWA (RF10, 11.3): aviso propio y discreto en el momento oportuno. */
import { icon } from '../ui/icons.js';
import { local } from '../core/local.js';
import { toast } from '../core/dom.js';

let evento = null;

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  evento = e;
});
addEventListener('appinstalled', () => {
  evento = null;
  document.querySelector('.aviso-instalar')?.remove();
  toast('TRAMA quedó instalado.', { icono: 'check' });
});

export const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const puedeInstalar = () => Boolean(evento);

export async function instalar() {
  if (evento) {
    evento.prompt();
    const { outcome } = await evento.userChoice;
    evento = null;
    return outcome === 'accepted';
  }
  toast(esIOS() ? 'En Safari: Compartir › Añadir a pantalla de inicio.' : 'Abre el menú del navegador y elige «Instalar aplicación».', { icono: 'instalar' });
  return false;
}

/** Se llama tras una consulta resuelta: al segundo éxito, si es instalable, se ofrece una vez. */
export function momentoOportuno() {
  if (instalada() || local.get('instalar.descartado')) return;
  const n = (local.get('instalar.exitos', 0) || 0) + 1;
  local.set('instalar.exitos', n);
  if (n < 2 || (!evento && !esIOS()) || document.querySelector('.aviso-instalar')) return;

  const aviso = document.createElement('div');
  aviso.className = 'aviso-instalar';
  aviso.setAttribute('role', 'status');
  aviso.innerHTML = `${icon('instalar')}<p>Instala TRAMA en tu celular para abrirlo como app.</p>
    <button class="btn primario" type="button" data-i="si">Instalar</button>
    <button class="btn-icono" type="button" data-i="no" aria-label="Descartar">${icon('cerrar')}</button>`;
  aviso.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    if (b.dataset.i === 'si') await instalar();
    local.set('instalar.descartado', true);
    aviso.remove();
  });
  document.body.append(aviso);
}
