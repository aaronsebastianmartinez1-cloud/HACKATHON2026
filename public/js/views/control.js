/**
 * Control del sistema (Supervisor): funciones esenciales de TRAMA en un solo lugar.
 *  - Sistema: indicadores, simulación de avance, mini-chat y aviso de turno.
 *  - Usuarios: tabla con buscador y vista previa para activar o desactivar, desbloquear,
 *    cambiar área y turno o restablecer la contraseña.
 *  - Máquinas QR: etiquetas imprimibles que abren la ficha de cada máquina.
 *  - Procedimientos: vigencia y edición versionada (RN01).
 *  - Consultas sin respuesta (FS04) y bitácora de auditoría (FS11).
 * Nada de esto actúa sobre la planta (RN03): solo administra lo que TRAMA informa.
 */
import { api } from '../core/api.js';
import { session } from '../core/session.js';
import { ir } from '../core/router.js';
import { $, esc, fmtFecha, hace, toast } from '../core/dom.js';
import { icon, logo } from '../ui/icons.js';
import { qrSvg } from '../ui/qr.js';
import { etiquetaProc, vacio, estado } from '../ui/components.js';

const ICONOS = ['power', 'herramienta', 'aguja', 'tijera', 'carrete', 'telar', 'prenda', 'etiqueta', 'caja', 'gota',
  'termometro', 'regla', 'escudo', 'check', 'alerta', 'buscar', 'celular', 'persona', 'reloj', 'info'];

const PESTANAS = [
  { id: 'sistema', l: 'Sistema' },
  { id: 'usuarios', l: 'Usuarios' },
  { id: 'maquinas', l: 'Máquinas QR' },
  { id: 'procedimientos', l: 'Procedimientos' },
  { id: 'consultas', l: 'Consultas sin respuesta' },
  { id: 'auditoria', l: 'Auditoría' }
];

export async function render(el, { query }) {
  const tab = PESTANAS.some((p) => p.id === query.tab) ? query.tab : 'sistema';
  el.innerHTML = `<section class="vista">
    <header class="vista-h"><h1>Control del sistema</h1>
      <p>Administra usuarios, contenido y parámetros de TRAMA. Cada cambio queda en la bitácora de auditoría.</p></header>
    <div class="chips" role="tablist">${PESTANAS.map((p) => `<a class="chip" role="tab" href="#/control?tab=${p.id}" aria-selected="${p.id === tab}" aria-pressed="${p.id === tab}">${esc(p.l)}</a>`).join('')}</div>
    <div id="c"></div>
  </section>`;
  await SECCIONES[tab]($('#c', el));
  return 'Control';
}

/* ---------------- Sistema ---------------- */

async function sistema(c) {
  let d = await api('/sistema');
  const pintar = () => {
    const { config: cf, resumen: r } = d;
    c.innerHTML = `<div class="vista">
      <div class="kpis">
        <a class="kpi" href="#/control?tab=usuarios"><b>${r.usuariosActivos}/${r.usuariosTotal}</b><span>Usuarios activos</span></a>
        <a class="kpi${r.consultasPendientes ? ' kpi-acento' : ''}" href="#/control?tab=consultas"><b>${r.consultasPendientes}</b><span>Consultas pendientes</span></a>
        <a class="kpi${r.procedimientosPorActualizar ? ' kpi-acento' : ''}" href="#/control?tab=procedimientos"><b>${r.procedimientosPorActualizar}</b><span>Procedimientos por actualizar</span></a>
        <a class="kpi${r.accesosFallidosHoy ? ' kpi-acento' : ''}" href="#/control?tab=auditoria"><b>${r.accesosFallidosHoy}</b><span>Accesos fallidos hoy</span></a>
      </div>

      <div class="columnas">
        <section class="tarjeta"><h2 class="h-sec">Parámetros</h2>
          <label class="interruptor"><span>${icon('progreso')} Simulación de avance de pedidos<br><small class="muted">${cf.simulacion ? 'Los pedidos avanzan cada 40 s.' : 'Pausada: los avances quedan congelados.'}</small></span>
            <input type="checkbox" data-param="simulacion" ${cf.simulacion ? 'checked' : ''}></label>
          <label class="interruptor"><span>${icon('chat')} Mini-chat asistente para Operario y Planeamiento<br><small class="muted">${cf.asistente ? 'Habilitado.' : 'Deshabilitado: solo Supervisión lo usa.'}</small></span>
            <input type="checkbox" data-param="asistente" ${cf.asistente ? 'checked' : ''}></label>
        </section>

        <section class="tarjeta tarjeta-acento"><h2 class="h-sec">${icon('campana')} Aviso de turno</h2>
          <p class="muted" style="margin-bottom:12px">Se muestra en el inicio de todos los usuarios.</p>
          ${cf.aviso ? `<div class="aviso aviso-derivacion" style="margin-bottom:12px">${icon('campana')}<div><p>${esc(cf.aviso.texto)}</p><p class="fila-s">${esc(cf.aviso.autor)} · ${esc(hace(cf.aviso.fecha))}</p></div></div>` : ''}
          <form class="form" id="f-aviso">
            <label class="campo"><span>${cf.aviso ? 'Reemplazar aviso' : 'Nuevo aviso'}</span>
              <textarea class="input" name="aviso" rows="2" maxlength="200" placeholder="Ej.: Mantenimiento de remalladoras a las 15:00"></textarea></label>
            <div class="fila-acciones">
              <button class="btn primario" type="submit">${icon('enviar')} Publicar aviso</button>
              ${cf.aviso ? `<button class="btn sutil" type="button" id="retirar">${icon('basura')} Retirar aviso</button>` : ''}
            </div>
          </form>
        </section>
      </div>
    </div>`;
  };
  const guardar = async (cuerpo, ok) => {
    try { d = await api('/sistema', { metodo: 'PATCH', cuerpo }); toast(ok, { icono: 'check' }); pintar(); }
    catch (err) { toast(err.message); pintar(); }
  };
  pintar();

  c.addEventListener('change', (e) => {
    const p = e.target.dataset.param;
    if (!p) return;
    const on = e.target.checked;
    const textos = { simulacion: on ? 'Simulación reanudada.' : 'Simulación pausada.', asistente: on ? 'Asistente habilitado.' : 'Asistente deshabilitado.' };
    guardar({ [p]: on }, textos[p]);
  });
  c.addEventListener('submit', (e) => {
    if (e.target.id !== 'f-aviso') return;
    e.preventDefault();
    const texto = new FormData(e.target).get('aviso').trim();
    if (!texto) return toast('Escribe el aviso antes de publicarlo.');
    guardar({ aviso: texto }, 'Aviso publicado.');
  });
  c.addEventListener('click', (e) => { if (e.target.closest('#retirar')) guardar({ aviso: '' }, 'Aviso retirado.'); });
}

/* ---------------- Usuarios ---------------- */

/**
 * Tabla de usuarios con buscador. Al elegir una fila se abre una vista previa
 * (panel lateral en escritorio, hoja inferior en celular) para revisar y editar ese caso.
 */
async function usuarios(c) {
  const d = await api('/usuarios');
  let filtro = '';
  let filtroEstado = '';
  let elegido = null;   // id del usuario en vista previa
  let temporal = null;  // { id, clave } contraseña temporal recién generada

  const estadoDe = (u) => (!u.activo ? 'inactivo' : u.bloqueado ? 'bloqueado' : 'activo');
  const ESTADOS = { activo: ['completado', 'Activa'], bloqueado: ['retrasado', 'Bloqueada'], inactivo: ['en_espera', 'Desactivada'] };
  const chipEstado = (u) => estado(...ESTADOS[estadoDe(u)]);

  c.innerHTML = `<div class="vista" style="gap:14px">
    <div class="barra-filtros">
      <div class="buscador-campo">${icon('buscar')}<label class="sr-only" for="buscar-u">Buscar usuario</label>
        <input class="input" id="buscar-u" placeholder="Buscar por nombre, usuario, rol o área" autocomplete="off"></div>
      <div class="chips" id="f-estado">${[['', 'Todos'], ['activo', 'Activos'], ['bloqueado', 'Bloqueados'], ['inactivo', 'Desactivados']]
        .map(([v, l]) => `<button class="chip" type="button" data-estado="${v}" aria-pressed="${v === filtroEstado}">${l}</button>`).join('')}</div>
    </div>
    <div class="tabla-c"><table class="tabla tabla-usuarios">
      <thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Área</th><th>Turno</th><th>Estado</th><th>Último acceso</th></tr></thead>
      <tbody id="filas"></tbody>
    </table></div>
    <p class="fila-s" id="conteo"></p>
  </div>`;

  const filas = $('#filas', c);
  // La vista previa se monta en <body>: la vista tiene transformaciones de transición
  // que encerrarían a un elemento fijo. Se retira al salir de la pantalla.
  document.querySelectorAll('.panel-previa').forEach((p) => p.remove());
  const previa = document.createElement('div');
  previa.className = 'panel-previa';
  previa.hidden = true;
  document.body.append(previa);
  addEventListener('hashchange', () => previa.remove(), { once: true });

  function pintarTabla() {
    const f = filtro.trim().toLowerCase();
    const lista = d.usuarios.filter((u) => (!filtroEstado || estadoDe(u) === filtroEstado)
      && (!f || `${u.nombre} ${u.usuario} ${u.rolNombre} ${u.areaNombre || ''} ${u.turno}`.toLowerCase().includes(f)));
    filas.innerHTML = lista.length ? lista.map((u) => `<tr data-id="${esc(u.id)}" tabindex="0" aria-selected="${u.id === elegido}">
      <td><b>${esc(u.nombre)}</b>${u.id === session.user.id ? ' <small class="muted">(tú)</small>' : ''}</td>
      <td class="mono">${esc(u.usuario)}</td><td>${esc(u.rolNombre)}</td><td>${esc(u.areaNombre || 'Toda la planta')}</td>
      <td>${esc(u.turno)}</td><td>${chipEstado(u)}</td><td class="mono">${u.ultimoAcceso ? esc(fmtFecha(u.ultimoAcceso)) : '—'}</td>
    </tr>`).join('') : `<tr><td colspan="7" class="muted">Sin coincidencias.</td></tr>`;
    $('#conteo', c).textContent = `${lista.length} de ${d.usuarios.length} usuarios · toca una fila para ver y editar.`;
  }

  function pintarPrevia() {
    const u = d.usuarios.find((x) => x.id === elegido);
    if (!u) { previa.hidden = true; return; }
    const yo = u.id === session.user.id;
    previa.hidden = false;
    previa.innerHTML = `<div class="previa-velo" data-cerrar></div>
    <aside class="previa-c" role="dialog" aria-modal="true" aria-labelledby="previa-t">
      <header class="previa-h">
        <span class="avatar" aria-hidden="true">${esc(u.nombre.split(' ').map((p) => p[0]).slice(0, 2).join(''))}</span>
        <div><h2 id="previa-t">${esc(u.nombre)}</h2><p class="mono muted">${esc(u.usuario)} · ${esc(u.rolNombre)}</p></div>
        <button class="btn-icono" type="button" data-cerrar aria-label="Cerrar">${icon('cerrar')}</button>
      </header>
      <dl class="meta meta-compacta">
        <div><dt>Estado</dt><dd>${chipEstado(u)}</dd></div>
        <div><dt>Último acceso</dt><dd>${u.ultimoAcceso ? esc(fmtFecha(u.ultimoAcceso)) : 'Nunca'}</dd></div>
        <div><dt>Intentos fallidos</dt><dd>${u.intentos}</dd></div>
        <div><dt>Alcance</dt><dd>${esc(u.areaNombre || 'Toda la planta')}</dd></div>
      </dl>
      <form class="form" id="f-usuario">
        <h3 class="h-sec">Editar</h3>
        ${u.rol === 'operario' ? `<label class="campo"><span>Área</span><select class="input" name="area">${d.areas.map((a) => `<option value="${esc(a.id)}" ${a.id === u.area ? 'selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select></label>` : ''}
        <label class="campo"><span>Turno</span><select class="input" name="turno">${d.turnos.map((t) => `<option ${t === u.turno ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <button class="btn primario" type="submit">${icon('check')} Guardar cambios</button>
      </form>
      ${temporal?.id === u.id ? `<div class="aviso aviso-derivacion">${icon('candado')}<div><p class="aviso-t">Contraseña temporal</p><p class="cred-temporal">${esc(temporal.clave)}</p><p class="fila-s">Se muestra una sola vez. Entrégala en persona; podrá cambiarla en su perfil.</p></div></div>` : ''}
      <section class="previa-acciones"><h3 class="h-sec">Acciones de cuenta</h3>
        ${yo ? '<a class="btn sutil bloque" href="#/perfil">Cambiar mi contraseña</a>' : `
          <button class="btn bloque${u.activo ? ' sutil' : ' primario'}" type="button" data-accion="activo">${icon(u.activo ? 'pausa' : 'check')} ${u.activo ? 'Desactivar cuenta' : 'Activar cuenta'}</button>
          ${u.bloqueado || u.intentos ? `<button class="btn bloque" type="button" data-accion="desbloquear">${icon('candado')} Desbloquear</button>` : ''}
          <button class="btn sutil bloque" type="button" data-accion="clave">${icon('reloj')} Restablecer contraseña</button>`}
        <p class="fila-s">Desactivar, cambiar el área o restablecer la contraseña cierra de inmediato las sesiones abiertas.</p>
      </section>
    </aside>`;
    previa.querySelector('.previa-c').focus?.();
  }

  const reemplazar = (u) => { d.usuarios = d.usuarios.map((x) => (x.id === u.id ? u : x)); };
  const refrescar = () => { pintarTabla(); pintarPrevia(); };
  const abrir = (id) => { elegido = id; temporal = null; refrescar(); previa.querySelector('[data-cerrar].btn-icono')?.focus(); };
  const cerrar = () => { const id = elegido; elegido = null; refrescar(); filas.querySelector(`[data-id="${id}"]`)?.focus(); };

  async function patch(cuerpo) {
    try {
      const r = await api(`/usuarios/${encodeURIComponent(elegido)}`, { metodo: 'PATCH', cuerpo });
      reemplazar(r.usuario);
      toast(r.mensaje, { icono: 'check' });
    } catch (err) { toast(err.message); }
    refrescar();
  }

  pintarTabla();
  $('#buscar-u', c).addEventListener('input', (e) => { filtro = e.target.value; pintarTabla(); });
  $('#f-estado', c).addEventListener('click', (e) => {
    const b = e.target.closest('[data-estado]');
    if (!b) return;
    filtroEstado = b.dataset.estado;
    $('#f-estado', c).querySelectorAll('[data-estado]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    pintarTabla();
  });
  filas.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) abrir(tr.dataset.id); });
  filas.addEventListener('keydown', (e) => { const tr = e.target.closest('tr[data-id]'); if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrir(tr.dataset.id); } });
  previa.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });

  previa.addEventListener('submit', (e) => {
    e.preventDefault();
    const u = d.usuarios.find((x) => x.id === elegido);
    const fd = new FormData(e.target);
    const cuerpo = { turno: fd.get('turno') };
    if (u.rol === 'operario') cuerpo.area = fd.get('area');
    if (cuerpo.area && cuerpo.area !== u.area && !confirm(`¿Mover a ${u.nombre} a otra área? Se cerrará su sesión.`)) return;
    patch(cuerpo);
  });
  previa.addEventListener('click', async (e) => {
    if (e.target.closest('[data-cerrar]')) return cerrar();
    const b = e.target.closest('[data-accion]');
    if (!b) return;
    const u = d.usuarios.find((x) => x.id === elegido);
    if (b.dataset.accion === 'activo') {
      if (u.activo && !confirm(`¿Desactivar la cuenta de ${u.nombre}? Se cerrará su sesión.`)) return;
      return patch({ activo: !u.activo });
    }
    if (b.dataset.accion === 'desbloquear') return patch({ desbloquear: true });
    if (b.dataset.accion === 'clave') {
      if (!confirm(`¿Restablecer la contraseña de ${u.nombre}? Su contraseña actual dejará de funcionar.`)) return;
      try {
        const r = await api(`/usuarios/${encodeURIComponent(elegido)}/clave`, { metodo: 'POST' });
        reemplazar(r.usuario);
        temporal = { id: elegido, clave: r.temporal };
        refrescar();
      } catch (err) { toast(err.message); }
    }
  });
}

/* ---------------- Máquinas: etiquetas QR ---------------- */

/** Etiquetas imprimibles: cada QR abre la ficha de su máquina en TRAMA. */
async function maquinas(c) {
  const d = await api('/maquinas');
  const base = location.origin;
  c.innerHTML = `<div class="vista" style="gap:14px">
    <div class="aviso">${icon('qr')}<div><p class="aviso-t">Etiquetas QR de máquina</p>
      <p>Imprime y pega cada etiqueta en su máquina. Al escanearla con la cámara del celular se abre su ficha: procedimientos, bloqueo de energía, a quién llamar y reporte de falla precargado.</p>
      ${/^(localhost|127\.)/.test(location.hostname) ? `<p class="fila-s">Ahora los códigos apuntan a este equipo (${esc(base)}). Para leerlos desde un celular, abre TRAMA con la dirección de red o pública antes de imprimir.</p>` : ''}
      <div class="fila-acciones"><button class="btn primario" type="button" id="imprimir">${icon('doc')} Imprimir etiquetas</button></div></div></div>
    <ul class="etiquetas-qr">${d.maquinas.map((m) => `<li class="etiqueta-qr">
      ${qrSvg(`${base}/#/maquina/${m.id}`, { titulo: `Código QR de ${m.nombre}` })}
      <div><p class="eq-marca">${logo()} TRAMA · TDV</p><p class="eq-nombre">${esc(m.nombre)}</p>
        <p class="mono">${esc(m.id)}</p><p class="fila-s">${esc(m.areaNombre)} · ${esc(m.ubicacion)}</p>
        <a class="enlace no-imprimir" href="#/maquina/${esc(m.id)}">Ver ficha</a></div>
    </li>`).join('')}</ul>
  </div>`;
  $('#imprimir', c).addEventListener('click', () => print());
}

/* ---------------- Procedimientos ---------------- */

async function procedimientos(c) {
  const { resultados } = await api('/procedimientos');
  const pendientes = resultados.filter((p) => p.porActualizar);
  c.innerHTML = `<div class="vista">
    <section><h2 class="h-sec">Por actualizar (vigencia mayor a 12 meses)</h2>${pendientes.length ? `<ul class="etiquetas">${pendientes.map(etiquetaProc).join('')}</ul>` : vacio('Todo está al día.')}</section>
    <section><h2 class="h-sec">Todos los procedimientos</h2><ul class="etiquetas">${resultados.map(etiquetaProc).join('')}</ul></section>
    <p class="muted">Abre un procedimiento y usa «Editar y publicar versión». La matriz de responsables se edita desde Responsables › Directorio.</p>
  </div>`;
}

/* ---------------- Consultas sin respuesta ---------------- */

async function consultas(c) {
  const d = await api('/consultas');
  const pintar = () => {
    c.innerHTML = d.consultas.length ? `<p class="muted" style="margin-bottom:12px">${d.consultas.filter((q) => q.estado === 'pendiente').length} pendientes. Complétalas creando o editando el procedimiento que faltaba.</p>
      <ul class="lista">${d.consultas.map((q) => `<li class="fila">
        <span class="fila-top"><span class="mono">${esc(q.id)} · ${esc(fmtFecha(q.fecha))}</span>${estado(q.estado === 'atendida' ? 'completado' : 'pendiente', q.estado === 'atendida' ? 'Atendida' : 'Pendiente')}</span>
        <span class="fila-t">«${esc(q.texto)}»</span>
        <span class="fila-s">${esc(q.nombre)} · ${esc(q.rol)}${q.area ? ` · ${esc(q.area)}` : ''} · origen: ${esc(q.origen)}${q.nota ? ` · Nota: ${esc(q.nota)}` : ''}${q.atendidaPor && q.estado === 'atendida' ? ` · por ${esc(q.atendidaPor)}` : ''}</span>
        ${q.estado === 'pendiente' ? `<form class="buscador" data-consulta="${esc(q.id)}" style="margin-top:6px">
          <div class="buscador-campo" style="flex:1"><label class="sr-only" for="n-${esc(q.id)}">Nota</label><input class="input" id="n-${esc(q.id)}" name="nota" placeholder="Nota: p. ej. se creó PR-COS-004" maxlength="300" style="min-height:44px;padding-left:12px"></div>
          <button class="btn primario" type="submit" style="min-height:44px;height:44px">${icon('check')}<span>Marcar atendida</span></button></form>` : ''}
      </li>`).join('')}</ul>` : vacio('No hay consultas sin respuesta.');
  };
  pintar();
  c.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = e.target.dataset.consulta;
    try {
      const r = await api(`/consultas/${encodeURIComponent(id)}`, { metodo: 'PATCH', cuerpo: { estado: 'atendida', nota: new FormData(e.target).get('nota') } });
      Object.assign(d.consultas.find((q) => q.id === id), r.consulta);
      toast(`${id} marcada como atendida.`, { icono: 'check' });
      pintar();
    } catch (err) { toast(err.message); }
  });
}

/* ---------------- Auditoría ---------------- */

const TIPOS_AUDITORIA = [
  { v: '', l: 'Todo' }, { v: 'acceso', l: 'Accesos' }, { v: 'admin', l: 'Administración' }, { v: 'chat', l: 'Chat' }, { v: 'consulta', l: 'Consultas' }
];
const ADMIN = ['admin-usuario', 'sistema', 'edicion-procedimiento', 'edicion-contacto', 'cuenta'];
const filtroAuditoria = (f) => (r) => !f || (f === 'admin' ? ADMIN.includes(r.tipo)
  : f === 'consulta' ? !ADMIN.includes(r.tipo) && !['acceso', 'chat'].includes(r.tipo) : r.tipo === f);

async function auditoria(c) {
  const { registros, resumen } = await api('/auditoria');
  let filtro = '';
  const pintar = () => {
    const lista = registros.filter(filtroAuditoria(filtro));
    c.innerHTML = `<div class="vista">
      <div class="kpis">
        <div class="kpi"><b>${resumen.total}</b><span>Eventos registrados</span></div>
        <div class="kpi"><b>${resumen.sinRespuesta}</b><span>Sin respuesta (RF05)</span></div>
        <div class="kpi"><b>${resumen.restringidas}</b><span>Accesos restringidos</span></div>
        <div class="kpi kpi-acento"><b>${resumen.valoradas ? Math.round((resumen.utiles / resumen.valoradas) * 100) : 0} %</b><span>Útiles (${resumen.valoradas} valoradas)</span></div>
      </div>
      <div class="chips">${TIPOS_AUDITORIA.map((t) => `<button class="chip" type="button" data-filtro="${t.v}" aria-pressed="${t.v === filtro}">${esc(t.l)}</button>`).join('')}</div>
      ${lista.length ? `<div class="tabla-c"><table class="tabla">
        <thead><tr><th>Fecha</th><th>Usuario</th><th>Tipo</th><th>Detalle</th><th>Fuente · versión</th><th>Confianza</th><th>Resultado</th></tr></thead>
        <tbody>${lista.map((r) => `<tr><td class="mono">${esc(fmtFecha(r.fecha))}</td><td>${esc(r.nombre)}<br><small class="muted">${esc(r.rol || 'desconocido')}</small></td><td>${esc(r.tipo)}</td><td>${esc(r.consulta)}</td><td>${r.fuente ? `${esc(r.fuente)} · ${esc(r.version)}` : '—'}</td><td class="mono">${r.confianza ?? '—'}</td><td>${esc(r.resultado)}${r.util !== undefined ? ` · ${r.util ? 'útil' : 'no útil'}` : ''}</td></tr>`).join('')}</tbody>
      </table></div>` : vacio('No hay eventos de este tipo.')}
    </div>`;
  };
  pintar();
  c.addEventListener('click', (e) => {
    const b = e.target.closest('[data-filtro]');
    if (b) { filtro = b.dataset.filtro; pintar(); }
  });
}

const SECCIONES = { sistema, usuarios, maquinas, procedimientos, consultas, auditoria };

/* ---------------- Edición de procedimiento ---------------- */

/** Al guardar, la versión anterior queda como obsoleta (RN01). */
export async function editar(el, { params }) {
  const { procedimiento: p } = await api(`/procedimientos/${encodeURIComponent(params.id)}`);
  let pasos = p.pasos.map((s) => ({ ...s }));

  const filaPaso = (s, i) => `<div class="editor-paso" data-i="${i}">
    <div class="campos">
      <label class="campo"><span>Icono del paso ${i + 1}</span><select class="input" data-campo="icono">${ICONOS.map((n) => `<option ${n === s.icono ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="campo"><span>Texto</span><input class="input" data-campo="texto" value="${esc(s.texto)}" maxlength="200" required></label>
    </div>
    <button class="btn-icono" type="button" data-quitar="${i}" aria-label="Quitar paso ${i + 1}" ${pasos.length === 1 ? 'disabled' : ''}>${icon('basura')}</button>
  </div>`;

  el.innerHTML = `<section class="vista">
    <a class="volver" href="#/procedimientos/${esc(p.id)}">${icon('flecha')} Volver al procedimiento</a>
    <header class="vista-h"><p class="eyebrow">${esc(p.id)} · v${esc(p.version)} vigente</p><h1>Editar procedimiento</h1>
      <p>Al publicar se crea la versión siguiente con fecha de hoy y la actual pasa al historial como obsoleta.</p></header>
    <form class="form" id="f">
      <label class="campo"><span>Título</span><input class="input" name="titulo" value="${esc(p.titulo)}" required minlength="5" maxlength="120"></label>
      <label class="campo"><span>Palabras clave (separadas por coma)</span><input class="input" name="palabras" value="${esc((p.palabrasClave || []).join(', '))}"></label>
      <h2 class="h-sec">Pasos</h2>
      <div id="pasos" class="form"></div>
      <div class="fila-acciones"><button class="btn" type="button" id="agregar">${icon('mas')} Agregar paso</button></div>
      <div class="fila-acciones"><button class="btn primario" type="submit">${icon('check')} Publicar nueva versión</button><a class="btn sutil" href="#/procedimientos/${esc(p.id)}">Cancelar</a></div>
    </form>
  </section>`;

  const caja = $('#pasos', el);
  const leer = () => { pasos = [...caja.querySelectorAll('.editor-paso')].map((f) => ({ icono: f.querySelector('[data-campo=icono]').value, texto: f.querySelector('[data-campo=texto]').value })); };
  const pintar = () => { caja.innerHTML = pasos.map(filaPaso).join(''); };
  pintar();

  $('#agregar', el).addEventListener('click', () => { leer(); if (pasos.length < 15) { pasos.push({ icono: 'info', texto: '' }); pintar(); caja.querySelector('.editor-paso:last-child [data-campo=texto]').focus(); } });
  caja.addEventListener('click', (e) => { const b = e.target.closest('[data-quitar]'); if (!b) return; leer(); pasos.splice(Number(b.dataset.quitar), 1); pintar(); });

  $('#f', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    leer();
    const fd = new FormData(e.target);
    try {
      const r = await api(`/procedimientos/${encodeURIComponent(p.id)}`, {
        metodo: 'PUT',
        cuerpo: { titulo: fd.get('titulo'), palabrasClave: String(fd.get('palabras')).split(',').map((s) => s.trim()).filter(Boolean), pasos }
      });
      toast(`Publicada la versión ${r.procedimiento.version}.`, { icono: 'check' });
      ir(`#/procedimientos/${p.id}`);
    } catch (err) { toast(err.message); }
  });
  return `Editar ${p.id}`;
}
