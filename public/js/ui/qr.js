/**
 * Generador de códigos QR sin dependencias (ISO/IEC 18004), para las etiquetas de máquina.
 * Alcance acotado a lo que TRAMA necesita: modo byte, corrección de errores L,
 * versiones 1 a 5 (hasta 106 bytes, un solo bloque Reed-Solomon) y elección de máscara
 * por penalización. Devuelve la matriz o un SVG listo para imprimir.
 */

// Por versión: palabras de datos y de corrección (nivel L, un bloque).
const CAPACIDAD = { 1: [19, 7], 2: [34, 10], 3: [55, 15], 4: [80, 20], 5: [108, 26] };

/* ---------- Reed-Solomon sobre GF(256), polinomio 0x11D ---------- */
function mult(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function divisor(grado) {
  const r = new Array(grado).fill(0);
  r[grado - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grado; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = mult(r[j], raiz);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    raiz = mult(raiz, 2);
  }
  return r;
}

function correccion(datos, grado) {
  const div = divisor(grado);
  const r = new Array(grado).fill(0);
  for (const b of datos) {
    const f = b ^ r.shift();
    r.push(0);
    div.forEach((c, i) => { r[i] ^= mult(c, f); });
  }
  return r;
}

/* ---------- Codificación de datos ---------- */
function codificar(texto) {
  const bytes = [...new TextEncoder().encode(texto)];
  const version = Object.keys(CAPACIDAD).map(Number).find((v) => bytes.length + 2 <= CAPACIDAD[v][0]);
  if (!version) throw new Error('Texto demasiado largo para el código QR.');
  const [nDatos, nEcc] = CAPACIDAD[version];

  const bits = [];
  const poner = (valor, largo) => { for (let i = largo - 1; i >= 0; i--) bits.push((valor >>> i) & 1); };
  poner(0b0100, 4);            // modo byte
  poner(bytes.length, 8);      // longitud (versiones 1–9)
  bytes.forEach((b) => poner(b, 8));
  poner(0, Math.min(4, nDatos * 8 - bits.length)); // terminador
  while (bits.length % 8) bits.push(0);

  const datos = [];
  for (let i = 0; i < bits.length; i += 8) datos.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let relleno = 0xec; datos.length < nDatos; relleno ^= 0xec ^ 0x11) datos.push(relleno);
  return { version, palabras: [...datos, ...correccion(datos, nEcc)] };
}

/* ---------- Matriz ---------- */
const MASCARAS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
];

function construir(version, palabras, mascara) {
  const n = version * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fija = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, oscuro) => { m[y][x] = oscuro; fija[y][x] = true; };

  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // temporización
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {                         // buscadores
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      set(x, y, d !== 2 && d !== 4);
    }
  }
  if (version >= 2) {                                                                // alineación
    const c = n - 7;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }

  // Información de formato (nivel L = 01) con BCH(15,5) y máscara 0x5412.
  const dato = (0b01 << 3) | mascara;
  let resto = dato;
  for (let i = 0; i < 10; i++) resto = (resto << 1) ^ ((resto >>> 9) * 0x537);
  const formato = ((dato << 10) | resto) ^ 0x5412;
  const bit = (i) => ((formato >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
  set(8, n - 8, true); // módulo oscuro fijo

  // Datos en zigzag desde la esquina inferior derecha, saltando la columna 6.
  let i = 0;
  for (let der = n - 1; der >= 1; der -= 2) {
    if (der === 6) der = 5;
    for (let v = 0; v < n; v++) {
      for (let j = 0; j < 2; j++) {
        const x = der - j;
        const y = ((der + 1) & 2) === 0 ? n - 1 - v : v;
        if (fija[y][x]) continue;
        if (i < palabras.length * 8) { m[y][x] = ((palabras[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
        if (MASCARAS[mascara](x, y)) m[y][x] = !m[y][x];
      }
    }
  }
  return m;
}

/** Penalización (reglas 1, 2 y 4 de la norma) para elegir la máscara más legible. */
function penalizacion(m) {
  const n = m.length;
  let p = 0, oscuros = 0;
  for (let a = 0; a < n; a++) {
    for (const leer of [(k) => m[a][k], (k) => m[k][a]]) {
      let corrida = 1;
      for (let k = 1; k < n; k++) {
        if (leer(k) === leer(k - 1)) corrida++;
        else { if (corrida >= 5) p += corrida - 2; corrida = 1; }
      }
      if (corrida >= 5) p += corrida - 2;
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (m[y][x]) oscuros++;
    if (x < n - 1 && y < n - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
  }
  p += Math.floor(Math.abs(oscuros * 20 - n * n * 10) / (n * n)) * 10;
  return p;
}

export function qrMatriz(texto) {
  const { version, palabras } = codificar(texto);
  let mejor = null;
  for (let k = 0; k < 8; k++) {
    const m = construir(version, palabras, k);
    const p = penalizacion(m);
    if (!mejor || p < mejor.p) mejor = { m, p };
  }
  return mejor.m;
}

/** SVG con zona de silencio de 4 módulos; un solo trazo para imprimir nítido. */
export function qrSvg(texto, { titulo = '' } = {}) {
  const m = qrMatriz(texto);
  const n = m.length, q = 4, t = n + q * 2;
  let d = '';
  m.forEach((fila, y) => fila.forEach((v, x) => { if (v) d += `M${x + q} ${y + q}h1v1h-1z`; }));
  return `<svg class="qr" viewBox="0 0 ${t} ${t}" shape-rendering="crispEdges" role="img" aria-label="${titulo || 'Código QR'}">
    <rect width="${t}" height="${t}" fill="#FFFFFF"/><path d="${d}" fill="#000000"/></svg>`;
}
