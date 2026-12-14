/** Perfil y ajustes (FS07, RF10): rol y área, contraseña, accesibilidad, instalación y cierre de sesión. */
import { session, prefs } from '../core/session.js';
import { api } from '../core/api.js';
import { ir } from '../core/router.js';
import { $, esc, toast } from '../core/dom.js';
import { icon } from '../ui/icons.js';
import { segmentado } from '../ui/components.js';
import { seguidos } from '../features/follow.js';
import { instalar, instalada, puedeInstalar, esIOS } from '../features/install.js';

export async function render(el) {
  const u = session.user;
  const d = prefs.datos;
  const seg = Object.entries(seguidos());

  el.innerHTML = `<section class="vista">
    <header class="vista-h"><h1>Perfil</h1></header>
    <dl class="meta">
      <div><dt>Nombre</dt><dd>${esc(u.nombre)}</dd></div>
      <div><dt>Usuario</dt><dd class="mono">${esc(u.usuario || '—')}</dd></div>
      <div><dt>Rol</dt><dd>${esc(u.rolNombre)}</dd></div>
      <div><dt>Área</dt><dd>${esc(u.areaNombre || 'Toda la planta')}</dd></div>
      <div><dt>Turno</dt><dd>${esc(u.turno)}</dd></div>
    </dl>

    <div class="columnas">
      <section class="tarjeta"><h2 class="h-sec">Accesibilidad</h2>
        <div class="interruptor"><span>${icon('texto')} Tamaño de letra</span>
          ${segmentado('Tamaño de letra', [{ v: 'normal', l: 'A' }, { v: 'grande', l: 'A+' }, { v: 'muy-grande', l: 'A++' }], d.letra).replace('class="seg"', 'class="seg" data-pref="letra"')}</div>
        <div class="interruptor"><span>${icon('luna')} Tema</span>
          ${segmentado('Tema', [{ v: 'auto', l: 'Sistema' }, { v: 'claro', l: 'Claro' }, { v: 'oscuro', l: 'Oscuro' }], d.tema).replace('class="seg"', 'class="seg" data-pref="tema"')}</div>
        <label class="interruptor"><span>${icon('contraste')} Alto contraste</span><input type="checkbox" data-pref-bool="contraste" ${d.contraste ? 'checked' : ''}></label>
        <label class="interruptor"><span>${icon('pausa')} Reducir movimiento</span><input type="checkbox" data-pref-bool="movimiento" ${d.movimiento ? 'checked' : ''}></label>
      </section>

      <div class="vista" style="gap:18px">
        <section class="tarjeta"><h2 class="h-sec">${icon('instalar')} Instalar la app</h2>
          ${instalada() ? '<p>TRAMA ya está instalado en este dispositivo.</p>'
            : `<p class="muted" style="margin-bottom:12px">${esIOS() ? 'En iPhone: toca Compartir y luego «Añadir a pantalla de inicio».' : 'Úsala como una app nativa, a pantalla completa y con acceso sin conexión.'}</p>
               ${esIOS() ? '' : `<button class="btn primario" type="button" id="instalar">${icon('instalar')} ${puedeInstalar() ? 'Instalar TRAMA' : 'Cómo instalar'}</button>`}`}
        </section>
        <section class="tarjeta"><h2 class="h-sec">${icon('candado')} Cambiar contraseña</h2>
          <form class="form" id="f-clave">
            <label class="campo"><span>Contraseña actual</span><input class="input" type="password" name="actual" autocomplete="current-password" required maxlength="64"></label>
            <label class="campo"><span>Nueva contraseña</span><input class="input" type="password" name="nueva" autocomplete="new-password" required minlength="8" maxlength="64" aria-describedby="ayuda-clave"></label>
            <label class="campo"><span>Repite la nueva contraseña</span><input class="input" type="password" name="repite" autocomplete="new-password" required maxlength="64"></label>
            <p class="fila-s" id="ayuda-clave">Mínimo 8 caracteres, con letras y números.</p>
            <button class="btn primario" type="submit">${icon('check')} Guardar contraseña</button>
          </form>
        </section>
        ${seg.length ? `<section class="tarjeta"><h2 class="h-sec">${icon('marcador')} Pedidos que sigues</h2><ul class="lista">
          ${seg.map(([c, s]) => `<li><a class="fila" href="#/pedidos/${esc(c)}"><span class="mono">${esc(c)}</span><span class="fila-t">${esc(s.producto)}</span></a></li>`).join('')}</ul></section>` : ''}
        <button class="btn bloque" type="button" id="salir">${icon('salir')} Cerrar sesión</button>
      </div>
    </div>
    <p class="pie-demo">TRAMA v1.0 · Hackathon de Sistemas UAI 2026 · datos simulados.</p>
  </section>`;

  el.querySelectorAll('[data-pref]').forEach((g) => g.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    prefs.fijar(g.dataset.pref, b.dataset.v);
    g.querySelectorAll('[role=radio]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
  }));
  el.querySelectorAll('[data-pref-bool]').forEach((i) => i.addEventListener('change', () => prefs.fijar(i.dataset.prefBool, i.checked)));
  $('#instalar', el)?.addEventListener('click', instalar);
  $('#f-clave', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const fd = new FormData(f);
    if (fd.get('nueva') !== fd.get('repite')) return toast('Las contraseñas nuevas no coinciden.');
    try {
      const r = await api('/me/clave', { metodo: 'PUT', cuerpo: { actual: fd.get('actual'), nueva: fd.get('nueva') } });
      session.guardar(r.token, r); // se renueva el token: las demás sesiones quedan cerradas
      f.reset();
      toast(r.mensaje, { icono: 'check' });
    } catch (err) { toast(err.message); }
  });
  $('#salir', el).addEventListener('click', () => { session.cerrar(); ir('#/acceso'); });
  return 'Perfil';
}
