'use strict';
/**
 * Pruebas por rol de los criterios de aceptación del servidor (sección 13.1).
 * Usa una copia temporal de runtime.json para no ensuciar los datos de la demo.
 *   npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const RUNTIME = path.join(__dirname, '..', 'server', 'data', 'runtime.json');
const respaldo = fs.existsSync(RUNTIME) ? fs.readFileSync(RUNTIME) : null;
if (respaldo) fs.rmSync(RUNTIME);

const { servidor } = require('../server/index.js');
let base;

test.before(() => new Promise((ok) => servidor.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${servidor.address().port}`; ok(); })));
test.after(() => {
  servidor.close();
  setTimeout(() => {
    fs.rmSync(RUNTIME, { force: true });
    if (respaldo) fs.writeFileSync(RUNTIME, respaldo);
  }, 500);
});

async function llamar(ruta, { token, metodo = 'GET', cuerpo } = {}) {
  const res = await fetch(base + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  });
  return { status: res.status, datos: await res.json() };
}
const CLAVES = { operario: 'operario2026', supervisor: 'supervisor2026', planeamiento: 'planeamiento2026' };
const login = (usuario, clave = CLAVES[usuario]) => llamar('/api/login', { metodo: 'POST', cuerpo: { usuario, clave } });
const ingresar = async (usuario) => (await login(usuario)).datos.token;
const palabras = (t) => t.trim().split(/\s+/).length;

test('RF07: login básico con usuario y contraseña; solo existen los 3 roles', async () => {
  const ok = await login('operario');
  assert.equal(ok.status, 200);
  assert.equal(ok.datos.usuario.rol, 'operario');
  assert.equal(ok.datos.usuario.clave, undefined, 'nunca expone el hash');
  assert.equal((await login('operario', 'incorrecta1')).status, 401);
  assert.equal((await login('nadie', 'x')).status, 401);
  assert.equal((await login('operario', '')).status, 400);
  const roles = await Promise.all(['operario', 'supervisor', 'planeamiento'].map(async (u) => (await login(u)).datos.usuario.rol));
  assert.deepEqual(roles, ['operario', 'supervisor', 'planeamiento']);
});

test('RF07: sin token o con token alterado la API responde 401', async () => {
  assert.equal((await llamar('/api/pedidos')).status, 401);
  const token = await ingresar('operario');
  const alterado = token.slice(0, -2) + (token.endsWith('A') ? 'BB' : 'AA');
  assert.equal((await llamar('/api/pedidos', { token: alterado })).status, 401);
});

test('CA01 · RF01: recupera el procedimiento aplicable a la pregunta', async () => {
  const token = await ingresar('operario');
  const { datos } = await llamar(`/api/procedimientos?q=${encodeURIComponent('¿cómo cambio la aguja en la máquina de costura?')}`, { token });
  assert.equal(datos.suficiente, true);
  assert.equal(datos.resultados[0].id, 'PR-COS-001');
});

test('CA02 · RF02: estado y avance correctos del pedido', async () => {
  const token = await ingresar('supervisor');
  const { status, datos } = await llamar('/api/pedidos/PD-24860', { token });
  assert.equal(status, 200);
  assert.equal(datos.pedido.etapa, 'costura');
  assert.ok(datos.pedido.avance >= 50 && datos.pedido.avance <= 100);
  assert.equal(datos.pedido.hilo.length, 6);
});

test('CA03 · RF03: identifica al responsable según la matriz', async () => {
  const token = await ingresar('supervisor');
  const { datos } = await llamar('/api/responsables?tipo=maquina&area=costura', { token });
  assert.equal(datos.responsable.id, 'C-COS-MAN');
  assert.deepEqual(datos.escalamiento.map((c) => c.id), ['C-JMAN', 'C-JPLA']);
});

test('CA04 · RF04: las respuestas llevan fuente con versión y fecha', async () => {
  const token = await ingresar('operario');
  const p = (await llamar('/api/procedimientos/PR-COS-001', { token })).datos;
  assert.match(p.fuente.version, /^v\d/);
  assert.ok(p.fuente.doc && p.fuente.fecha);
  const chat = (await llamar('/api/asistente', { token, metodo: 'POST', cuerpo: { intent: 'emp_maquina' } })).datos;
  assert.ok(chat.fuente?.doc && chat.fuente?.version);
});

test('CA05 · RF05/RN03: reconoce la falta de información, deriva y registra la consulta', async () => {
  const token = await ingresar('operario');
  const { datos } = await llamar('/api/asistente', { token, metodo: 'POST', cuerpo: { texto: 'receta de ceviche para el almuerzo' } });
  assert.equal(datos.tipo, 'sin_respuesta');
  assert.match(datos.texto, /No tengo información suficiente/);
  assert.equal(datos.contacto.id, 'C-COS-SUP');
  const sup = await ingresar('supervisor');
  const cola = (await llamar('/api/consultas', { token: sup })).datos.consultas;
  assert.ok(cola.some((c) => c.texto.includes('ceviche')));
});

test('CA06 · RF06: respuestas del chat de 40 palabras o menos', async () => {
  const token = await ingresar('planeamiento');
  const { datos: cat } = await llamar('/api/asistente/catalogo', { token });
  for (const c of cat.categorias.flatMap((x) => x.consultas)) {
    const { datos } = await llamar('/api/asistente', { token, metodo: 'POST', cuerpo: { intent: c.id, codigo: 'PD-24860' } });
    assert.ok(palabras(datos.texto) <= 40, `${c.id}: ${datos.texto}`);
  }
});

test('CA07 · RNF02: el operario no ve pedidos, ni otras áreas, ni datos de Planeamiento', async () => {
  const token = await ingresar('operario'); // Operario de Costura
  const lista = await llamar('/api/pedidos', { token });
  assert.equal(lista.status, 403);
  const propio = await llamar('/api/pedidos/PD-24860', { token }); // está en Costura
  const inexistente = await llamar('/api/pedidos/PD-99999', { token });
  assert.equal(propio.status, 403);
  assert.deepEqual(propio.datos, inexistente.datos, 'no debe revelar si el pedido existe');

  assert.equal((await llamar('/api/carga', { token })).status, 403);
  assert.equal((await llamar('/api/procedimientos/PR-TIN-001', { token })).status, 403);

  const chat = (await llamar('/api/asistente', { token, metodo: 'POST', cuerpo: { texto: '¿cuál es el cliente del pedido PD-24860?' } })).datos;
  assert.equal(chat.tipo, 'restringido');
  const retraso = (await llamar('/api/asistente', { token, metodo: 'POST', cuerpo: { intent: 'ped_retraso' } })).datos;
  assert.equal(retraso.tipo, 'restringido');
  const viaChat = (await llamar('/api/asistente', { token, metodo: 'POST', cuerpo: { texto: 'estado del pedido 24860' } })).datos;
  assert.equal(viaChat.tipo, 'restringido');
  const cat = (await llamar('/api/asistente/catalogo', { token })).datos;
  assert.ok(!cat.categorias.some((c) => c.id === 'pedidos'), 'el catálogo del operario no ofrece pedidos');
});

test('Supervisor ve los pedidos de su área sin datos de cliente', async () => {
  const token = await ingresar('supervisor');
  const lista = (await llamar('/api/pedidos', { token })).datos.pedidos;
  assert.ok(lista.length > 0 && lista.every((p) => p.etapa === 'costura'));
  assert.ok(lista.every((p) => p.cliente === undefined && p.fechaCompromiso === undefined));
  assert.equal((await llamar('/api/pedidos/PD-24861', { token })).status, 403);
});

test('Planeamiento ve cliente, compromiso, riesgo y carga total', async () => {
  const token = await ingresar('planeamiento');
  const { datos } = await llamar('/api/pedidos/PD-24861', { token });
  assert.ok(datos.pedido.cliente && datos.pedido.fechaCompromiso && datos.pedido.riesgo);
  const carga = (await llamar('/api/carga', { token })).datos;
  assert.equal(carga.etapas.length, 6);
  assert.equal(carga.etapas.filter((e) => e.critica).length, 1);
});

test('Supervisor: edita un procedimiento y la versión anterior pasa a obsoleta; otros roles no pueden', async () => {
  const op = await ingresar('operario');
  assert.equal((await llamar('/api/procedimientos/PR-COS-002', { token: op, metodo: 'PUT', cuerpo: {} })).status, 403);
  const token = await ingresar('supervisor');
  const antes = (await llamar('/api/procedimientos/PR-COS-002', { token })).datos.procedimiento;
  const { status, datos } = await llamar('/api/procedimientos/PR-COS-002', {
    token, metodo: 'PUT', cuerpo: { titulo: antes.titulo, palabrasClave: antes.palabrasClave, pasos: antes.pasos }
  });
  assert.equal(status, 200);
  assert.equal(datos.procedimiento.version, '1.5');
  assert.equal(datos.procedimiento.historial[0].version, '1.4');
  assert.equal(datos.procedimiento.historial[0].estado, 'obsoleto');
});

test('Auditoría: solo el Supervisor la consulta y registra fuente y versión', async () => {
  assert.equal((await llamar('/api/auditoria', { token: await ingresar('planeamiento') })).status, 403);
  const { datos } = await llamar('/api/auditoria', { token: await ingresar('supervisor') });
  assert.ok(datos.registros.some((r) => r.fuente && r.version));
});

test('Bloqueo: 5 intentos fallidos bloquean la cuenta y el Supervisor la desbloquea', async () => {
  for (let i = 0; i < 5; i++) await login('planeamiento', 'mala-clave-1');
  const bloq = await login('planeamiento');
  assert.equal(bloq.status, 423);
  const sup = await ingresar('supervisor');
  const r = await llamar('/api/usuarios/U03', { token: sup, metodo: 'PATCH', cuerpo: { desbloquear: true } });
  assert.equal(r.status, 200);
  assert.equal((await login('planeamiento')).status, 200);
});

test('Supervisor: controla usuarios; desactivar cierra la sesión del usuario', async () => {
  const op = await ingresar('operario');
  const sup = await ingresar('supervisor');
  assert.equal((await llamar('/api/usuarios', { token: op })).status, 403);
  assert.equal((await llamar('/api/usuarios', { token: await ingresar('planeamiento') })).status, 403);
  const lista = (await llamar('/api/usuarios', { token: sup })).datos.usuarios;
  assert.equal(lista.length, 3);
  assert.ok(lista.every((u) => u.clave === undefined));

  assert.equal((await llamar('/api/usuarios/U02', { token: sup, metodo: 'PATCH', cuerpo: { activo: false } })).status, 400, 'no se desactiva a sí mismo');
  await llamar('/api/usuarios/U01', { token: sup, metodo: 'PATCH', cuerpo: { activo: false } });
  assert.equal((await llamar('/api/pedidos', { token: op })).status, 401);
  assert.equal((await login('operario')).status, 403);
  await llamar('/api/usuarios/U01', { token: sup, metodo: 'PATCH', cuerpo: { activo: true } });
  assert.equal((await login('operario')).status, 200);
});

test('Supervisor: restablece contraseña y el usuario puede cambiarla', async () => {
  const sup = await ingresar('supervisor');
  const { datos } = await llamar('/api/usuarios/U03/clave', { token: sup, metodo: 'POST' });
  assert.ok(datos.temporal);
  assert.equal((await login('planeamiento')).status, 401);
  const tok = (await login('planeamiento', datos.temporal)).datos.token;
  const cambio = await llamar('/api/me/clave', { token: tok, metodo: 'PUT', cuerpo: { actual: datos.temporal, nueva: CLAVES.planeamiento } });
  assert.equal(cambio.status, 200);
  assert.equal((await login('planeamiento')).status, 200);
});

test('Supervisor: controla parámetros del sistema y publica avisos', async () => {
  const sup = await ingresar('supervisor');
  const op = await ingresar('operario');
  assert.equal((await llamar('/api/sistema', { token: op, metodo: 'PATCH', cuerpo: { asistente: false } })).status, 403);

  await llamar('/api/sistema', { token: sup, metodo: 'PATCH', cuerpo: { asistente: false, aviso: 'Mantenimiento de remalladoras a las 15:00' } });
  const chat = (await llamar('/api/asistente', { token: op, metodo: 'POST', cuerpo: { texto: 'cambiar aguja' } })).datos;
  assert.equal(chat.tipo, 'desactivado');
  assert.match((await llamar('/api/aviso', { token: op })).datos.aviso.texto, /remalladoras/);

  const r = (await llamar('/api/sistema', { token: sup, metodo: 'PATCH', cuerpo: { asistente: true, aviso: '' } })).datos;
  assert.equal(r.config.asistente, true);
  assert.equal(r.config.aviso, null);
});

test('Incidencias: el operario ve solo las suyas; supervisor y planeamiento todas', async () => {
  const op = await ingresar('operario');
  await llamar('/api/incidencias', { token: op, metodo: 'POST', cuerpo: { tipo: 'maquina', descripcion: 'Remalladora sin tensión' } });
  const mias = (await llamar('/api/incidencias', { token: op })).datos;
  assert.equal(mias.todas, false);
  assert.ok(mias.incidencias.length >= 1 && mias.incidencias.every((i) => i.usuario === 'U01'));
  const plan = (await llamar('/api/incidencias', { token: await ingresar('planeamiento') })).datos;
  assert.equal(plan.todas, true);
});

test('Ficha de máquina QR: procedimientos, responsable y reporte ligado a la máquina', async () => {
  const op = await ingresar('operario');
  const { status, datos } = await llamar('/api/maquinas/MQ-COS-04', { token: op });
  assert.equal(status, 200);
  assert.deepEqual(datos.procedimientos.map((p) => p.id), ['PR-COS-002', 'PR-SST-001']);
  assert.equal(datos.responsable.id, 'C-COS-MAN');

  const otra = await llamar('/api/maquinas/MQ-TIN-01', { token: op });
  const nada = await llamar('/api/maquinas/MQ-XXX-99', { token: op });
  assert.equal(otra.status, 403);
  assert.deepEqual(otra.datos, nada.datos, 'no revela máquinas de otras áreas');

  const r = await llamar('/api/incidencias', { token: op, metodo: 'POST', cuerpo: { tipo: 'maquina', maquina: 'MQ-COS-04', descripcion: 'Corta el hilo del looper' } });
  assert.equal(r.status, 200);
  const ficha = (await llamar('/api/maquinas/MQ-COS-04', { token: op })).datos;
  assert.equal(ficha.maquina.estado.id, 'en_riesgo');
  assert.ok(ficha.recientes.some((i) => i.descripcion.includes('looper')));

  const sup = (await llamar('/api/maquinas', { token: await ingresar('supervisor') })).datos;
  assert.equal(sup.etiquetas, true);
  assert.equal(sup.maquinas.length, 10);
  assert.ok((await llamar('/api/maquinas', { token: op })).datos.maquinas.every((m) => m.area === 'costura'));
});

test('Códigos QR de máquinas: Supervisor y Planeamiento los ven todos, ordenados por el flujo', async () => {
  const flujo = ['tejeduria', 'tintoreria', 'corte', 'costura', 'acabados', 'empaque'];
  for (const rol of ['supervisor', 'planeamiento']) {
    const d = (await llamar('/api/maquinas', { token: await ingresar(rol) })).datos;
    assert.equal(d.etiquetas, true, `${rol} ve los códigos QR`);
    assert.equal(d.maquinas.length, 10);
    const orden = d.maquinas.map((m) => flujo.indexOf(m.area));
    assert.deepEqual(orden, [...orden].sort((x, y) => x - y), 'agrupadas en el orden del flujo');
  }
  const pla = await ingresar('planeamiento');
  assert.equal((await llamar('/api/maquinas/MQ-EMP-01', { token: pla })).status, 200, 'el QR abre la ficha');
  assert.equal((await llamar('/api/maquinas', { token: await ingresar('operario') })).datos.etiquetas, false);
});
