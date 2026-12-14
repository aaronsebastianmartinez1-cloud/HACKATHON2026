'use strict';
/**
 * Genera los iconos PNG de la PWA (192, 512 y maskable 512) sin dependencias,
 * a partir de la marca TDV dibujada en vector: círculo naranja con una X de cinco
 * cuadros crema en una grilla de 3 × 3.
 *   node tools/generar-iconos.js
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SALIDA = path.join(__dirname, '..', 'public', 'icons');
const NARANJA = [224, 100, 24], CREMA = [227, 223, 214];

const TABLA = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = TABLA[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function bloque(tipo, datos) {
  const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
  const td = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([largo, td, crc]);
}

function png(lado, pixel) {
  const fila = lado * 4 + 1;
  const crudo = Buffer.alloc(fila * lado);
  for (let y = 0; y < lado; y++) {
    crudo[y * fila] = 0;
    for (let x = 0; x < lado; x++) {
      crudo.set(pixel(x, y), y * fila + 1 + x * 4);
    }
  }
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(lado, 0); cab.writeUInt32BE(lado, 4);
  cab[8] = 8; cab[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bloque('IHDR', cab), bloque('IDAT', zlib.deflateSync(crudo, { level: 9 })), bloque('IEND', Buffer.alloc(0))
  ]);
}

// Cuadros de la X en unidades del logo (círculo de 180 × 180): esquinas y centro.
const CUADROS = [[48, 48], [104, 48], [76, 76], [48, 104], [104, 104]];
const LADO_CUADRO = 28, RADIO_CUADRO = 3;

function enCuadro(x, y) {
  return CUADROS.some(([cx, cy]) => {
    const dx = Math.max(cx + RADIO_CUADRO - x, 0, x - (cx + LADO_CUADRO - RADIO_CUADRO));
    const dy = Math.max(cy + RADIO_CUADRO - y, 0, y - (cy + LADO_CUADRO - RADIO_CUADRO));
    return x >= cx && x <= cx + LADO_CUADRO && y >= cy && y <= cy + LADO_CUADRO && dx * dx + dy * dy <= RADIO_CUADRO * RADIO_CUADRO;
  });
}

/**
 * Color RGBA en coordenadas normalizadas (0–1).
 * Icono normal: el círculo ocupa el lienzo y el fondo es transparente.
 * Icono adaptable (maskable): fondo naranja a sangre y la marca reducida a la zona segura.
 */
function diseno(u, v, { escala, sangre }) {
  const x = ((u - 0.5) / escala + 0.5) * 180, y = ((v - 0.5) / escala + 0.5) * 180;
  const dentro = (x - 90) ** 2 + (y - 90) ** 2 <= 90 * 90;
  if (dentro && enCuadro(x, y)) return [...CREMA, 255];
  if (dentro || sangre) return [...NARANJA, 255];
  return [0, 0, 0, 0];
}

function generar(nombre, lado, opciones) {
  const SS = 4;
  const buf = png(lado, (px, py) => {
    const acc = [0, 0, 0, 0];
    for (let i = 0; i < SS; i++) for (let j = 0; j < SS; j++) {
      const c = diseno((px + (i + 0.5) / SS) / lado, (py + (j + 0.5) / SS) / lado, opciones);
      // Promedio con alfa premultiplicado para bordes limpios.
      acc[0] += c[0] * c[3]; acc[1] += c[1] * c[3]; acc[2] += c[2] * c[3]; acc[3] += c[3];
    }
    return acc[3] ? [acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3], acc[3] / (SS * SS)].map(Math.round) : [0, 0, 0, 0];
  });
  fs.writeFileSync(path.join(SALIDA, nombre), buf);
  console.log(`  ${nombre} (${lado}×${lado}, ${buf.length} bytes)`);
}

fs.mkdirSync(SALIDA, { recursive: true });
generar('icon-192.png', 192, { escala: 0.96 });
generar('icon-512.png', 512, { escala: 0.96 });
generar('icon-maskable-512.png', 512, { escala: 0.8, sangre: true });
