'use strict';
/**
 * Asistente del mini-chat (RF06, sección 6): consultas preprogramadas por rol y texto libre
 * asociado a la consulta más cercana. Plantillas sobre datos recuperados, sin modelo de lenguaje.
 * Aplica el mismo filtro de acceso que las pantallas y nunca modifica datos (RN03).
 */
const { db, nombreArea } = require('../lib/store');
const { solicitudInvalida } = require('../lib/errors');
const { tokens, puntuar } = require('../lib/text');
const rbac = require('../lib/rbac');
const audit = require('../lib/audit');
const pedidos = require('./pedidos');
const procedimientos = require('./procedimientos');
const responsables = require('./responsables');
const consultas = require('./consultas');

const UMBRAL = 0.5;
const MAX_PALABRAS = 40;
const SENSIBLES = new Set(['clien', 'compr', 'retra', 'cuell']); // cliente, compromiso, retraso, cuello de botella
const SALUDO = /^\s*(hola|buen[oa]s|buenos dias|buenas tardes|buenas noches|gracias|ok|okay)\b[\s!.¡]*$/i;
const CODIGO = /\b(?:pd[-\s]?)?(\d{5})\b/i;
const GUIA = { doc: 'Guía de uso TRAMA', version: 'v1.0', fecha: '2026-12-14' };
const CATEGORIAS = {
  empresa: { nombre: 'Empresa y contactos', icono: 'persona' },
  pedidos: { nombre: 'Estado de pedidos', icono: 'carrete' },
  guia: { nombre: 'Cómo usar la web', icono: 'info' }
};

const permitido = (u, it) => it.roles.includes('todos') || it.roles.includes(u.rol);
const intent = (id) => db.intents.find((i) => i.id === id);

const tokensIntent = new Map();
const camposIntent = (it) => {
  if (!tokensIntent.has(it.id)) tokensIntent.set(it.id, [{ t: new Set(tokens(`${it.texto} ${it.palabras}`)), w: 1 }]);
  return tokensIntent.get(it.id);
};

function breve(texto) {
  const palabras = String(texto).split(/\s+/);
  return palabras.length <= MAX_PALABRAS ? texto : `${palabras.slice(0, MAX_PALABRAS).join(' ')}…`;
}

function catalogo(u) {
  const categorias = Object.entries(CATEGORIAS).map(([id, c]) => ({
    id, nombre: c.nombre, icono: c.icono,
    consultas: db.intents.filter((i) => i.categoria === id && permitido(u, i)).map((i) => ({ id: i.id, texto: i.texto }))
  })).filter((c) => c.consultas.length);
  return { categorias };
}

/* ---------- Plantillas de respuesta ---------- */

const restringida = (u, contacto) => ({
  tipo: 'restringido',
  texto: `No tienes acceso a esa información. Contacta a ${contacto || rbac.contactoPorDefecto(u)}.`,
  fuente: null, acciones: []
});

function sinRespuesta(u, texto) {
  const c = responsables.contactoDerivacion(u);
  const reg = consultas.registrar(u, texto, 'chat');
  return {
    tipo: 'sin_respuesta',
    texto: `No tengo información suficiente para responder con seguridad. Registré tu consulta (${reg.id}); te sugiero contactar a ${c.nombre}, ${c.cargo}.`,
    fuente: null, contacto: c,
    acciones: [{ tipo: 'tel', label: 'Llamar', valor: c.anexo }]
  };
}

function incidencia(u, it) {
  const m = db.matriz[it.tipoIncidencia];
  if (!u.area) {
    const jefe = responsables.contactoPorId(m.escalamiento[0]);
    return {
      tipo: 'respuesta',
      texto: `Depende del área: el primer contacto es el ${m.responsableTexto} de cada área. La jefatura es ${jefe.nombre} (${jefe.cargo}), anexo ${jefe.anexo}.`,
      fuente: responsables.fuente(), contacto: jefe,
      acciones: [
        { tipo: 'ruta', label: 'Elegir área', valor: `#/responsables?tipo=${it.tipoIncidencia}` },
        { tipo: 'tel', label: 'Llamar a jefatura', valor: jefe.anexo }
      ]
    };
  }
  const r = responsables.resolver(u, it.tipoIncidencia, u.area);
  const c = r.responsable;
  const e = r.escalamiento[0];
  return {
    tipo: 'respuesta',
    texto: `Llama a ${c.nombre}, ${c.cargo}, anexo ${c.anexo}. Si no responde en 15 minutos, escala a ${e.nombre} (${e.cargo}).`,
    fuente: r.fuente, contacto: c,
    acciones: [
      { tipo: 'tel', label: 'Llamar', valor: c.anexo },
      { tipo: 'ruta', label: 'Ver escalamiento', valor: `#/responsables?tipo=${it.tipoIncidencia}&area=${u.area}` }
    ]
  };
}

function estadoPedido(u, codigo) {
  if (!codigo) {
    return {
      tipo: 'pedir_codigo',
      texto: 'Escribe o escanea el código del pedido, por ejemplo PD-24860.',
      fuente: null, acciones: [{ tipo: 'escanear', label: 'Escanear código' }]
    };
  }
  try {
    const p = pedidos.buscarVisible(u, codigo);
    const v = pedidos.vista(p, u);
    return {
      tipo: 'respuesta',
      texto: v.etapa
        ? `El pedido ${v.codigo} está en ${v.etapaNombre}, con ${v.avance} % de avance. Estado: ${v.estadoNombre.toLowerCase()}.`
        : `El pedido ${v.codigo} está completado y despachado.`,
      hilo: v.hilo,
      fuente: pedidos.fuentePedido(p),
      acciones: [
        { tipo: 'ruta', label: 'Ver detalle', valor: `#/pedidos/${v.codigo}` },
        ...(v.etapa ? [{ tipo: 'ruta', label: 'Contactar', valor: `#/responsables?area=${v.etapa}` }] : [])
      ]
    };
  } catch (e) {
    if (e.status === 403) return restringida(u);
    if (e.status === 404) return { tipo: 'aviso', texto: e.body.mensaje, fuente: null, acciones: [] };
    throw e;
  }
}

const itemLista = (v) => ({
  codigo: v.codigo, texto: v.producto, estado: v.estado, estadoNombre: v.estadoNombre,
  sub: `${v.etapaNombre} · ${v.avance} %`, ruta: `#/pedidos/${v.codigo}`
});

function pedidosHoy(u) {
  const { pedidos: l, fuente } = pedidos.listar(u, { filtro: 'activos' });
  const texto = u.rol === 'planeamiento'
    ? `Hay ${l.length} pedidos activos en planta; ${l.filter((v) => ['en_riesgo', 'retrasado'].includes(v.riesgo)).length} en riesgo o con retraso.`
    : `Hay ${l.length} pedidos en ${nombreArea(u.area)} hoy.`;
  return {
    tipo: 'respuesta', texto, lista: l.slice(0, 5).map(itemLista), fuente,
    acciones: [{ tipo: 'ruta', label: 'Ver todos', valor: '#/pedidos' }]
  };
}

function retrasos(u) {
  const { pedidos: l, fuente } = pedidos.listar(u, { filtro: 'riesgo' });
  const ret = l.filter((v) => v.riesgo === 'retrasado').length;
  return {
    tipo: 'respuesta',
    texto: `Hay ${ret} pedidos con retraso y ${l.length - ret} en riesgo.`,
    lista: l.slice(0, 5).map(itemLista), fuente,
    acciones: [{ tipo: 'ruta', label: 'Ver pedidos en riesgo', valor: '#/pedidos?filtro=riesgo' }]
  };
}

function ejecutar(u, it, { codigo } = {}) {
  switch (it.id) {
    case 'emp_maquina':
    case 'emp_calidad':
    case 'emp_seguridad':
      return incidencia(u, it);
    case 'emp_prioridad': {
      const c = responsables.contactoPorId('C-PLA');
      return {
        tipo: 'respuesta',
        texto: `Los cambios de prioridad los autoriza ${c.cargo}: ${c.nombre}, anexo ${c.anexo}. Este asistente no modifica prioridades ni estados.`,
        fuente: responsables.fuente(), contacto: c,
        acciones: [{ tipo: 'tel', label: 'Llamar', valor: c.anexo }]
      };
    }
    case 'ped_estado': return estadoPedido(u, codigo);
    case 'ped_hoy': return pedidosHoy(u);
    case 'ped_retraso': return retrasos(u);
    default:
      return { tipo: 'respuesta', texto: it.respuesta, pasos: it.pasos, fuente: GUIA, acciones: it.accion ? [it.accion] : [] };
  }
}

function respuestaProcedimiento(p, conf) {
  return {
    tipo: 'respuesta',
    texto: `Encontré «${p.titulo}» (${p.pasos.length} pasos). Primer paso: ${p.pasos[0].texto}`,
    fuente: procedimientos.fuente(p),
    confianza: +conf.toFixed(2),
    acciones: [{ tipo: 'ruta', label: 'Ver pasos', valor: `#/procedimientos/${p.id}` }]
  };
}

/** Texto libre: código de pedido, consulta preprogramada o procedimiento; si no, RF05. */
function libre(u, texto) {
  if (SALUDO.test(texto)) {
    return { tipo: 'aviso', texto: 'Hola. Elige una categoría o escribe tu consulta en pocas palabras.', fuente: null, acciones: [], mostrarCategorias: true };
  }
  const qt = tokens(texto);
  if (!qt.length) return { tipo: 'aviso', texto: 'Escribe tu consulta en pocas palabras.', fuente: null, acciones: [] };

  if (!rbac.puede(u, 'ver_cliente') && qt.some((t) => SENSIBLES.has(t))) return restringida(u, 'Planeamiento');

  const cod = texto.match(CODIGO);
  if (cod) {
    const it = intent('ped_estado');
    return permitido(u, it) ? ejecutar(u, it, { codigo: cod[1] }) : restringida(u, it.contactoRestringido);
  }

  let mejorIntent = { it: null, conf: 0 };
  for (const it of db.intents) {
    const c = puntuar(qt, camposIntent(it));
    if (c > mejorIntent.conf) mejorIntent = { it, conf: c };
  }
  const mejorProc = procedimientos.mejor(u, qt);

  if (mejorIntent.conf >= UMBRAL && mejorIntent.conf >= mejorProc.conf) {
    const it = mejorIntent.it;
    if (!permitido(u, it)) return restringida(u, it.contactoRestringido);
    return { ...ejecutar(u, it), confianza: +mejorIntent.conf.toFixed(2) };
  }
  if (mejorProc.conf >= UMBRAL) return respuestaProcedimiento(mejorProc.p, mejorProc.conf);
  return sinRespuesta(u, texto);
}

function responder(u, { intent: intentId, texto, codigo }) {
  if (!db.config.asistente && u.rol !== 'supervisor') {
    return { tipo: 'desactivado', texto: 'El asistente está deshabilitado por Supervisión. Usa el buscador y las pantallas de TRAMA.', fuente: null, acciones: [] };
  }
  let r;
  let consulta;
  if (intentId) {
    const it = intent(intentId);
    if (!it) throw solicitudInvalida('Consulta no reconocida.');
    consulta = `[${it.texto}]${codigo ? ` ${codigo}` : ''}`;
    r = permitido(u, it) ? ejecutar(u, it, { codigo }) : restringida(u, it.contactoRestringido);
    if (r.confianza == null) r.confianza = 1;
  } else {
    const t = String(texto ?? '').trim().slice(0, 300);
    if (!t) throw solicitudInvalida('Escribe una consulta.');
    consulta = t;
    r = libre(u, t);
  }
  r.texto = breve(r.texto);
  r.id = audit.registrar(u, {
    tipo: 'chat', consulta, fuente: r.fuente,
    confianza: r.confianza ?? null,
    resultado: r.tipo === 'respuesta' ? 'ok' : r.tipo
  });
  return r;
}

module.exports = { catalogo, responder };
