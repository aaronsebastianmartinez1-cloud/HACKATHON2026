/**
 * Escaneo de código QR o de barras con la cámara (FS06), si el navegador lo permite.
 * Reconoce etiquetas de máquina (ficha QR) y códigos de pedido.
 */
import { icon } from '../ui/icons.js';
import { toast } from '../core/dom.js';

/**
 * Basta con tener cámara: si el navegador no trae BarcodeDetector (Safari/iOS, Firefox,
 * Chrome de escritorio en Windows) se usa el lector ZXing incluido en /vendor.
 */
export const escanerDisponible = () => Boolean(navigator.mediaDevices?.getUserMedia);

const FORMATOS = ['qr_code', 'code_128', 'code_39', 'ean_13'];
let respaldo = null;

/** Carga una sola vez el lector de respaldo (WebAssembly, servido desde la propia app). */
function cargarRespaldo() {
  respaldo ??= new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = '/vendor/barcode-detector.js';
    s.onload = () => {
      const lib = window.BarcodeDetectionAPI;
      if (!lib?.BarcodeDetector) return ko(new Error('Lector no disponible'));
      lib.prepareZXingModule({
        overrides: { locateFile: (ruta, prefijo) => (ruta.endsWith('.wasm') ? '/vendor/zxing_reader.wasm' : prefijo + ruta) }
      });
      ok(lib.BarcodeDetector);
    };
    s.onerror = () => ko(new Error('Lector no disponible'));
    document.head.append(s);
  }).catch((e) => { respaldo = null; throw e; });
  return respaldo;
}

/** Lector nativo si existe y admite los formatos; si no, el de respaldo. */
async function crearDetector() {
  if ('BarcodeDetector' in window) {
    const soportados = await window.BarcodeDetector.getSupportedFormats().catch(() => []);
    const formatos = FORMATOS.filter((f) => soportados.includes(f));
    if (formatos.length) return new window.BarcodeDetector({ formats: formatos });
  }
  const Lector = await cargarRespaldo();
  return new Lector({ formats: FORMATOS });
}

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
  let detector;
  try {
    detector = await crearDetector();
  } catch {
    toast('No se pudo cargar el lector de códigos. Revisa tu conexión e inténtalo de nuevo.');
    return null;
  }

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
