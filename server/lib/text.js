'use strict';
/**
 * Procesamiento de texto en español para la búsqueda local (sin modelo de lenguaje):
 * normaliza, elimina palabras vacías, unifica sinónimos y recorta a una raíz corta.
 */

const VACIAS = new Set(`a al algo alguna alguno como con cual cuales cuando de del el ella ellos en es esa ese eso
  esta estan este esto estoy hay la las le les lo los mas me mi mis muy no o otra otro para pero por porque que se si
  sin sobre su sus te tu tus un una uno unos y ya yo hago puedo debo hacer favor quiero necesito saber dime ver tengo
  tiene tienen cuanto cuanta va`.split(/\s+/));

const SINONIMOS = {
  quien: 'responsable', quienes: 'responsable', encargado: 'responsable', encargada: 'responsable',
  llamo: 'contacto', llamar: 'contacto', contactar: 'contacto', comunico: 'contacto', acudo: 'contacto', acudir: 'contacto',
  coser: 'costura', cosedora: 'costura',
  averia: 'falla', averiada: 'falla', fallo: 'falla', fallas: 'falla', malogro: 'falla', malogrado: 'falla',
  malograda: 'falla', rota: 'falla', roto: 'falla', descompuesta: 'falla',
  cambio: 'cambiar', cambiando: 'cambiar', reemplazar: 'cambiar', reemplazo: 'cambiar', sustituir: 'cambiar', sustituyo: 'cambiar',
  instalo: 'instalar', instalacion: 'instalar', descargar: 'instalar', descargo: 'instalar',
  busco: 'buscar', encuentro: 'buscar', encontrar: 'buscar',
  reporto: 'reportar', reporte: 'reportar', reportes: 'reportar',
  movil: 'celular', telefono: 'celular',
  donde: 'estado', avance: 'estado', avanza: 'estado',
  orden: 'pedido', ordenes: 'pedido', op: 'pedido',
  prioridades: 'prioridad', urgente: 'prioridad', adelantar: 'prioridad',
  sst: 'seguridad', accidente: 'seguridad', accidentes: 'seguridad', lesion: 'seguridad', epp: 'seguridad',
  defecto: 'calidad', defectos: 'calidad',
  retrasos: 'retraso', atraso: 'retraso', atrasado: 'retraso', atrasados: 'retraso', demora: 'retraso', retrasado: 'retraso',
  maquinas: 'maquina', equipo: 'maquina'
};

function normalizar(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ');
}

function raiz(t) {
  if (/^\d+$/.test(t)) return t;
  if (t.length > 4 && t.endsWith('es')) t = t.slice(0, -2);
  else if (t.length > 3 && t.endsWith('s')) t = t.slice(0, -1);
  return t.length > 5 ? t.slice(0, 5) : t;
}

function tokens(texto) {
  return normalizar(texto)
    .split(/[\s-]+/)
    .filter((t) => t && !VACIAS.has(t))
    .map((t) => SINONIMOS[t] || t)
    .map(raiz);
}

/**
 * Confianza entre 0 y 1: proporción de términos de la consulta presentes en el documento,
 * ponderada por el campo donde aparecen (título y palabras clave pesan más que los pasos).
 * campos: [{ t: Set<string>, w: number }]
 */
function puntuar(consulta, campos) {
  const unicos = [...new Set(consulta)];
  if (!unicos.length) return 0;
  let suma = 0;
  for (const termino of unicos) {
    let mejor = 0;
    for (const c of campos) if (c.w > mejor && c.t.has(termino)) mejor = c.w;
    suma += mejor;
  }
  return suma / unicos.length;
}

module.exports = { normalizar, tokens, puntuar };
