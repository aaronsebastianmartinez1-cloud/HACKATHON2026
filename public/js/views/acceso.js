/** Acceso (RF07): login básico con usuario y contraseña. El servidor valida y firma la sesión. */
import { api } from '../core/api.js';
import { session } from '../core/session.js';
import { ir } from '../core/router.js';
import { $, esc } from '../core/dom.js';
import { icon } from '../ui/icons.js';

// Cuentas del prototipo (datos simulados). Se muestran solo como ayuda para la demostración.
const DEMO = [
  { usuario: 'operario', clave: 'operario2026', rol: 'Operario · Costura · procedimientos, incidencias y responsables' },
  { usuario: 'supervisor', clave: 'supervisor2026', rol: 'Supervisor · Costura · controla el sistema' },
  { usuario: 'planeamiento', clave: 'planeamiento2026', rol: 'Planeamiento · pedidos y carga de toda la planta' }
];

export async function render(raiz) {
  document.title = 'Ingresar · TRAMA';
  raiz.innerHTML = `<main class="acceso-p" id="vista" tabindex="-1">
    <figure class="acceso-foto">
      <img src="/img/login-costura.jpg" alt="Operaria cosiendo una prenda en una máquina de costura recta de la planta" width="900" height="1458" decoding="async" fetchpriority="high">
      <figcaption><span class="acceso-foto-linea"></span>Cada puntada, con el procedimiento correcto.<small>Textil del Valle · planta de confección</small></figcaption>
    </figure>

    <div class="acceso-col">
    <header class="acceso-marca">
      <span class="logo-tdv"><img src="/img/tdv-logo.png" alt="TDV · Textil del Valle" width="800" height="322"></span>
      <h1>TRAMA</h1>
      <p>El sistema de planta de Textil del Valle: cómo se hace, qué hacer si algo falla y a quién llamar. Escanea una máquina y TRAMA te muestra todo lo de esa máquina.</p>
    </header>

    <section class="login tarjeta tarjeta-acento" aria-labelledby="t-login">
      <h2 class="h-sec" id="t-login">${icon('candado')} Ingresar</h2>
      <form class="form" id="f-login" novalidate>
        <label class="campo"><span>Usuario</span>
          <input class="input" name="usuario" id="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="40"></label>
        <label class="campo"><span>Contraseña</span>
          <span class="clave-campo">
            <input class="input" name="clave" id="clave" type="password" autocomplete="current-password" required maxlength="64">
            <button class="btn sutil" type="button" id="ver" aria-pressed="false" aria-controls="clave">Mostrar</button>
          </span></label>
        <p class="login-error" id="error" role="alert" hidden></p>
        <button class="btn primario bloque" type="submit" id="entrar">${icon('flecha')} <span>Ingresar</span></button>
      </form>
    </section>

    <details class="demo-cred">
      <summary>Cuentas de demostración</summary>
      <ul>${DEMO.map((d) => `<li><button class="btn sutil" type="button" data-usuario="${esc(d.usuario)}" data-clave="${esc(d.clave)}">
        <span class="mono">${esc(d.usuario)}</span> <span class="muted">/ ${esc(d.clave)}</span></button><small>${esc(d.rol)}</small></li>`).join('')}</ul>
    </details>
    <p class="pie-demo">Prototipo con datos simulados · cada rol ve solo la información que le corresponde · sin conexión a sistemas reales.</p>
    </div>
  </main>`;

  const form = $('#f-login');
  const usuario = $('#usuario');
  const clave = $('#clave');
  const error = $('#error');
  const entrar = $('#entrar');
  usuario.focus();

  const mostrarError = (msg) => { error.textContent = msg; error.hidden = !msg; };

  $('#ver').addEventListener('click', (e) => {
    const visible = clave.type === 'password';
    clave.type = visible ? 'text' : 'password';
    e.currentTarget.textContent = visible ? 'Ocultar' : 'Mostrar';
    e.currentTarget.setAttribute('aria-pressed', String(visible));
  });

  $('.demo-cred').addEventListener('click', (e) => {
    const b = e.target.closest('[data-usuario]');
    if (!b) return;
    usuario.value = b.dataset.usuario;
    clave.value = b.dataset.clave;
    mostrarError('');
    entrar.focus();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const datos = { usuario: usuario.value.trim(), clave: clave.value };
    if (!datos.usuario || !datos.clave) {
      mostrarError('Ingresa tu usuario y tu contraseña.');
      (datos.usuario ? clave : usuario).focus();
      return;
    }
    entrar.disabled = true;
    mostrarError('');
    try {
      const r = await api('/login', { metodo: 'POST', cuerpo: datos });
      session.guardar(r.token, r);
      ir('#/inicio');
    } catch (err) {
      mostrarError(err.message);
      clave.value = '';
      clave.focus();
      entrar.disabled = false;
    }
  });
}
