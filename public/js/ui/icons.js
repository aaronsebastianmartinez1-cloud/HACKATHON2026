/**
 * Iconografía de siluetas monocromáticas (10.4): relleno sólido en rejilla de 24 px,
 * un único color heredado del texto. Incluye iconos textiles propios.
 */
const I = {
  casa: 'M12 3 2 11h3v10h6v-6h2v6h6V11h3z',
  carrete: 'M4 2h16v3H4zM4 19h16v3H4zM7 6h10v12H7zm1.5 2.5v1.2h7V8.5zm0 3v1.2h7v-1.2zm0 3v1.2h7v-1.2z',
  etiqueta: 'M3 3h9l9 9-9 9-9-9zm4.5 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  persona: 'M12 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM3 22c0-5 4-8 9-8s9 3 9 8z',
  ajustes: 'M3 5h11v2H3zm15 0h3v2h-3zM14 3h3v6h-3zM3 17h4v2H3zm8 0h10v2H11zM7 15h3v6H7zM3 11h3v2H3zm7 0h11v2H10zM6 9h3v6H6z',
  barras: 'M3 13h4v8H3zm7-5h4v13h-4zm7-5h4v18h-4z',
  chat: 'M3 3h18v14H9l-5 4v-4H3zm4 5v2h10V8zm0 4v2h7v-2z',
  buscar: 'M10 2a8 8 0 0 1 6.32 12.9l5.39 5.4-1.41 1.41-5.4-5.39A8 8 0 1 1 10 2zm0 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  telefono: 'M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.12.37 2.33.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z',
  copiar: 'M8 2h12v14H8zm2 2v10h8V4zM4 6h2v12h10v2H4z',
  pulgar: 'M2 10h4v11H2zm6 11h10l3-8v-3h-7l1-5-1.5-3L8 9z',
  pulgarAbajo: { d: 'M2 10h4v11H2zm6 11h10l3-8v-3h-7l1-5-1.5-3L8 9z', t: 'rotate(180 12 12)' },
  alerta: 'M12 2 1 21h22zm-1 7h2v6h-2zm0 8h2v2h-2z',
  check: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1.5 13.6 6.7-6.7-1.4-1.4-5.3 5.3-2.3-2.3-1.4 1.4z',
  reloj: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 4v7l5 3 1-1.7-4-2.4V6z',
  pausa: 'M6 4h4v16H6zm8 0h4v16h-4z',
  arena: 'M5 2h14v2h-1v3l-4.5 5 4.5 5v3h1v2H5v-2h1v-3l4.5-5L6 7V4H5zm3 2v2.2l4 4.4 4-4.4V4z',
  candado: 'M6 10V7a6 6 0 0 1 12 0v3h2v12H4V10zm3 0h6V7a3 3 0 0 0-6 0zm2 4v4h2v-4z',
  cerrar: 'M5.6 4.2 12 10.6l6.4-6.4 1.4 1.4-6.4 6.4 6.4 6.4-1.4 1.4-6.4-6.4-6.4 6.4-1.4-1.4 6.4-6.4-6.4-6.4z',
  flecha: 'M4 11h12.2l-5.6-5.6L12 4l8 8-8 8-1.4-1.4 5.6-5.6H4z',
  enviar: 'M2 21 23 12 2 3v7l15 2-15 2z',
  mic: 'M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3zM5 11h2a5 5 0 0 0 10 0h2a7 7 0 0 1-6 6.93V21h-2v-3.07A7 7 0 0 1 5 11z',
  qr: 'M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm8-2h3v3h-3zm5 0h3v3h-3zm-5 5h3v3h-3zm5 0h3v3h-3z',
  marcador: 'M6 2h12v20l-6-4-6 4z',
  marcadorVacio: 'M6 2h12v20l-6-4-6 4zm2 2v14.3l4-2.7 4 2.7V4z',
  campana: 'M12 2a6 6 0 0 1 6 6v5l2 3v1H4v-1l2-3V8a6 6 0 0 1 6-6zm-2 17h4a2 2 0 0 1-4 0z',
  instalar: 'M11 3h2v9.2l3.3-3.3 1.4 1.4L12 16l-5.7-5.7 1.4-1.4 3.3 3.3zM4 18h16v3H4z',
  salir: 'M4 3h9v2H6v14h7v2H4zm11 4 5 5-5 5-1.4-1.4 2.6-2.6H9v-2h7.2l-2.6-2.6z',
  editar: 'M3 17.2V21h3.8L18 9.8 14.2 6zM20.7 7.1a1 1 0 0 0 0-1.4l-2.4-2.4a1 1 0 0 0-1.4 0L15 5.2 18.8 9z',
  info: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 8v7h2v-7zm0-4v2h2V6z',
  doc: 'M5 2h9l5 5v15H5zm8 1.5V8h4.5zM8 12v1.5h8V12zm0 3v1.5h8V15zm0 3v1.5h5V18z',
  telar: { d: 'M2 2h20v3H2zm0 17h20v3H2zM4 5h2v14H4zm4 0h1.5v14H8zm3.25 0h1.5v14h-1.5zM14.5 5H16v14h-1.5zM18 5h2v14h-2z', r: 'nonzero' },
  gota: 'M12 2s7 7.9 7 13a7 7 0 0 1-14 0c0-5.1 7-13 7-13z',
  tijera: { d: 'M6 2a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zm0 2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM6 15a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zm0 2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM8.6 7.4 21 18.6l-1.5 1.4L7.4 9zm0 9.2L21 5.4 19.5 4 7.4 15z', r: 'nonzero' },
  aguja: 'M20.3 2 22 3.7 6.2 19.5 2.5 21.5l2-3.7zm-.5 1.9-.9.9.9.9.9-.9z',
  prenda: 'M8 2 2 6l2.5 4L7 8.8V22h10V8.8l2.5 1.2L22 6l-6-4c-.5 1.7-2 2.6-4 2.6S8.5 3.7 8 2z',
  caja: 'M3 7l9-5 9 5v10l-9 5-9-5zm9-2.7L6.2 7.5 12 10.7l5.8-3.2z',
  power: 'M11 2h2v10h-2zM6.3 5.3l1.4 1.4a7 7 0 1 0 8.6 0l1.4-1.4A9 9 0 1 1 6.3 5.3z',
  escudo: 'M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z',
  termometro: 'M10 4a2 2 0 0 1 4 0v9.3a4.5 4.5 0 1 1-4 0z',
  regla: 'M2 8h20v8H2zm3 0v4h1.5V8zm4 0v3h1.5V8zm4 0v4h1.5V8zm4 0v3h1.5V8z',
  herramienta: 'M21 6.5a5.5 5.5 0 0 1-7.6 5.1L6 19a2.1 2.1 0 0 1-3-3l7.4-7.4A5.5 5.5 0 0 1 17.5 1l-3.3 3.3.8 2.7 2.7.8z',
  nube: 'M6 19a5 5 0 0 1-.6-9.97A7 7 0 0 1 18.8 9.6 4.8 4.8 0 0 1 18 19z',
  bandeja: 'M3 3h18v18H3zm2 2v9h4l1 2h4l1-2h4V5z',
  progreso: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2v16a8 8 0 0 0 0-16z',
  circulo: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm0 2.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z',
  celular: 'M7 1h10a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2zm0 3v14h10V4zm4 15.5V21h2v-1.5z',
  mas: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
  basura: 'M8 2h8v2h5v2H3V4h5zM5 8h14l-1 14H6z',
  texto: 'M3 19 8 5h2l5 14h-2.2l-1.3-3.6H6.5L5.2 19zm4.2-5.6h3.6L9 8.3zM15 19l3-8h2l3 8h-2l-.7-2h-2.6l-.7 2zm3.3-3.6h1.4L19 13.4z',
  luna: 'M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5z',
  contraste: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2v16a8 8 0 0 0 0-16z'
};

export function icon(nombre, { etiqueta } = {}) {
  const def = I[nombre] || I.info;
  const { d, t, r } = typeof def === 'string' ? { d: def } : def;
  const aria = etiqueta ? `role="img" aria-label="${etiqueta}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="i" viewBox="0 0 24 24" ${aria}><path d="${d}" fill-rule="${r || 'evenodd'}"${t ? ` transform="${t}"` : ''}/></svg>`;
}

/** Logotipo: dos hilos de urdimbre y uno de trama, en acento. */
/** Marca TDV (Textil del Valle): círculo naranja con la X de cinco cuadros, en vector. */
export function logo({ clase = '' } = {}) {
  return `<svg class="marca-tdv ${clase}" viewBox="0 0 180 180" aria-hidden="true" focusable="false">
    <circle cx="90" cy="90" r="90"/><g><rect x="48" y="48" width="28" height="28" rx="3"/><rect x="104" y="48" width="28" height="28" rx="3"/><rect x="76" y="76" width="28" height="28" rx="3"/><rect x="48" y="104" width="28" height="28" rx="3"/><rect x="104" y="104" width="28" height="28" rx="3"/></g></svg>`;
}
