/**
 * Escaneo de código QR o de barras con la cámara (FS06), si el navegador lo permite.
 * Reconoce etiquetas de máquina (ficha QR) y códigos de pedido.
 */
import { icon } from '../ui/icons.js';
import { toast } from '../core/dom.js';

export const escanerDisponible = () => 'BarcodeDetector' in window && Boolean(navigator.mediaDevices?.getUserMedia);

/** Traduce lo leído a una ruta de TRAMA: ficha de máquina o pedido. */
export function destinoEscaneo(texto) {
  const maquina = String(texto).toUpperCase().match(/MQ-[A-Z]{3}-\d{2}/);
  if (maquina) return `#/maquina/${maquina[0]}`;
  const pedido = String(texto).match(/(\d{5})/);
  if (pedido) return `#/pedidos/PD-${pedido[1]}`;
  toast('El código leído no corresponde a una máquina ni a un pedido.');
  return null;
}

export async function escanear({ mensaje = 'Apunta al código del pedido' } = {}) {
  if (!escanerDisponible()) return null;
  const soportados = await window.BarcodeDetector.getSupportedFormats().catch(() => []);
  const formatos = ['qr_code', 'code_128', 'code_39', 'ean_13'].filter((f) => soportados.includes(f));
  if (!formatos.length) { toast('Este dispositivo no puede leer códigos.'); return null; }
  const detector = new window.BarcodeDetector({ formats: formatos });

  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `<div class="modal-c" role="dialog" aria-modal="true" aria-label="Escanear código">
    <p class="aviso-t">${icon('qr')} ${mensaje}</p>
    <video playsinline muted></video>
    <button class="btn" type="button">Cancelar</button></div>`;
  document.body.append(modal);
  const video = modal.querySelector('video');

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch {
    modal.remove();
    toast('No se pudo acceder a la cámara.');
    return null;
  }
  video.srcObject = stream;
  await video.play().catch(() => {});

  return new Promise((resolver) => {
    let activo = true;
    const terminar = (valor) => {
      activo = false;
      stream.getTracks().forEach((t) => t.stop());
      modal.remove();
      resolver(valor);
    };
    modal.querySelector('button').addEventListener('click', () => terminar(null));
    const leer = async () => {
      if (!activo) return;
      try {
        const [c] = await detector.detect(video);
        if (c?.rawValue) return terminar(c.rawValue.trim());
      } catch { /* cuadro no legible */ }
      setTimeout(leer, 250);
    };
    leer();
  });
}
