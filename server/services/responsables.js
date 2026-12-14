'use strict';
/**
 * Servicio de Responsables (RF03, RF09, FS02): matriz por tipo de incidencia y área,
 * directorio filtrado por rol y reporte guiado (aviso simulado).
 */
const { db, persistir, siguienteId, nombreArea } = require('../lib/store');
const { HttpError, solicitudInvalida } = require('../lib/errors');
const rbac = require('../lib/rbac');
const audit = require('../lib/audit');

const porId = (id) => db.contactos.find((c) => c.id === id);

function vistaContacto(c) {
  if (!c) return null;
  return { id: c.id, nombre: c.nombre, cargo: c.cargo, area: c.area, areaNombre: nombreArea(c.area), turno: c.turno, anexo: c.anexo, nivel: c.nivel };
}
const contactoPorId = (id) => vistaContacto(porId(id));

function turnoActual(u) {
  if (u?.turno) return u.turno;
  const h = new Date().getHours();
  return h >= 6 && h < 14 ? 'Mañana' : h >= 14 && h < 22 ? 'Tarde' : 'Noche';
}

const fuente = () => ({ doc: 'Matriz de responsables', version: `v${db.matrizVersion.version}`, fecha: db.matrizVersion.fecha });

function resolverResponsable(clave, areaId, turno) {
  if (clave.startsWith('C-')) return porId(clave);
  if (clave === 'sst') return db.contactos.find((c) => c.rolKey === 'sst' && c.turno === turno) || db.contactos.find((c) => c.rolKey === 'sst');
  return db.contactos.find((c) => c.rolKey === clave && c.area === areaId);
}

function tipos() {
  return Object.entries(db.matriz).map(([id, m]) => ({ id, etiqueta: m.etiqueta, icono: m.icono }));
}

/** Resolución sin auditoría (uso interno del asistente). */
function resolver(u, tipo, areaId) {
  const m = db.matriz[tipo];
  if (!m) throw solicitudInvalida('Tipo de incidencia no válido.');
  const a = areaId || u.area;
  if (!a) throw solicitudInvalida('Elige un área.');
  if (!rbac.areasResponsables(u).includes(a)) throw rbac.restringido(u);
  return {
    tipo,
    etiqueta: m.etiqueta,
    area: a,
    areaNombre: nombreArea(a),
    responsable: vistaContacto(resolverResponsable(m.responsable, a, turnoActual(u))),
    escalamiento: m.escalamiento.map(contactoPorId),
    fuente: fuente()
  };
}

function buscar(u, tipo, areaId) {
  try {
    const r = resolver(u, tipo, areaId);
    r.auditId = audit.registrar(u, { tipo: 'responsable', consulta: `${tipo} · ${r.area}`, fuente: r.fuente });
    return r;
  } catch (e) {
    audit.registrar(u, { tipo: 'responsable', consulta: `${tipo} · ${areaId}`, resultado: e.status === 403 ? 'restringido' : 'error' });
    throw e;
  }
}

function matriz(u) {
  return { tipos: tipos(), areas: rbac.areasResponsables(u), fuente: fuente() };
}

/** Directorio (RF09): operario su línea de mando; supervisor y planeamiento, completo. */
function directorio(u) {
  let lista = db.contactos;
  if (u.rol === 'operario') lista = lista.filter((c) => c.area === u.area || (c.area === 'planta' && c.nivel === 'linea'));
  return {
    contactos: lista.map(vistaContacto),
    editable: rbac.puede(u, 'editar_contenido'),
    fuente: fuente()
  };
}

function editarContacto(u, id, datos) {
  rbac.exigir(u, 'editar_contenido');
  const c = porId(id);
  if (!c) throw new HttpError(404, { mensaje: 'Contacto no encontrado.' });
  const nombre = String(datos.nombre ?? c.nombre).trim();
  const anexo = String(datos.anexo ?? c.anexo).trim();
  const turno = String(datos.turno ?? c.turno);
  if (nombre.length < 3 || nombre.length > 60) throw solicitudInvalida('El nombre debe tener entre 3 y 60 caracteres.');
  if (!/^\d{3,5}$/.test(anexo)) throw solicitudInvalida('El anexo debe tener de 3 a 5 dígitos.');
  if (!['Mañana', 'Tarde', 'Noche'].includes(turno)) throw solicitudInvalida('Turno no válido.');
  Object.assign(c, { nombre, anexo, turno });
  db.matrizVersion = { version: db.matrizVersion.version + 1, fecha: new Date().toISOString().slice(0, 10) };
  persistir();
  audit.registrar(u, { tipo: 'edicion-contacto', consulta: id, fuente: fuente() });
  return { contacto: vistaContacto(c), fuente: fuente() };
}

/** Reporte guiado (FS02): identifica al responsable y simula el aviso. No detiene máquinas (RN03). */
function reportar(u, { tipo, area: areaId, descripcion, maquina: maquinaId }) {
  const texto = String(descripcion ?? '').trim();
  if (texto.length < 5) throw solicitudInvalida('Describe brevemente lo ocurrido (mínimo 5 caracteres).');
  // Desde la ficha QR la incidencia queda ligada a la máquina y a su área.
  const maquina = maquinaId ? db.maquinas.find((m) => m.id === String(maquinaId).toUpperCase()) : null;
  if (maquinaId && !maquina) throw solicitudInvalida('Máquina no válida.');
  if (maquina) areaId = maquina.area;
  const r = resolver(u, tipo, areaId);
  const inc = {
    id: siguienteId('incidencia', 'IN-'),
    fecha: new Date().toISOString(),
    usuario: u.id, nombre: u.nombre, rol: u.rol,
    tipo, area: r.area, descripcion: texto.slice(0, 500),
    maquina: maquina ? maquina.id : null,
    notificado: r.responsable.id
  };
  db.incidencias.unshift(inc);
  persistir();
  audit.registrar(u, { tipo: 'incidencia', consulta: `${tipo} · ${r.area}${maquina ? ` · ${maquina.id}` : ''}`, fuente: r.fuente });
  return {
    id: inc.id,
    mensaje: `Aviso enviado (simulado) a ${r.responsable.nombre}, ${r.responsable.cargo}. Si no responde en 15 minutos, escala a ${r.escalamiento[0].cargo}.`,
    responsable: r.responsable,
    escalamiento: r.escalamiento,
    fuente: r.fuente
  };
}

/** Incidencias reportadas: el operario ve las suyas; supervisor y planeamiento, todas. */
function incidencias(u) {
  const lista = rbac.puede(u, 'incidencias_ver') ? db.incidencias : db.incidencias.filter((i) => i.usuario === u.id);
  return {
    incidencias: lista.slice(0, 200).map((i) => ({
      ...i,
      tipoNombre: db.matriz[i.tipo]?.etiqueta || i.tipo,
      areaNombre: nombreArea(i.area),
      maquinaNombre: i.maquina ? db.maquinas.find((m) => m.id === i.maquina)?.nombre || i.maquina : null,
      notificadoA: vistaContacto(porId(i.notificado))
    })),
    todas: rbac.puede(u, 'incidencias_ver'),
    fuente: fuente()
  };
}

/** A quién derivar cuando el sistema no sabe (RF05). */
function contactoDerivacion(u) {
  if (u.rol === 'operario') return vistaContacto(db.contactos.find((c) => c.rolKey === 'supervisor' && c.area === u.area));
  if (u.rol === 'planeamiento') return vistaContacto(db.contactos.find((c) => c.rolKey === 'supervisor' && c.area === 'costura'));
  return contactoPorId('C-JPLA');
}

module.exports = { tipos, resolver, buscar, matriz, directorio, editarContacto, reportar, incidencias, contactoDerivacion, contactoPorId, fuente };
