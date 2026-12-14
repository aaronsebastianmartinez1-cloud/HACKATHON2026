# TRAMA · el sistema de planta de Textil del Valle (TDV)

**1.er Hackathon de Sistemas UAI 2026.** TRAMA es una app web instalable (PWA) con mini-chat, control de acceso por rol y datos simulados.

En textiles, la *trama* es el hilo que se entrelaza con la urdimbre para formar la tela. TRAMA hace lo mismo: entrelaza procedimientos, máquinas y personas para que nadie se quede sin saber qué hacer.

TRAMA responde en pocos toques:

- **¿Cómo se hace?** → Procedimientos
- **Algo falló, ¿qué hago?** → Reportar incidencia
- **¿A quién llamo?** → Responsables
- **¿Dónde está un pedido?** → Pedidos (solo Supervisor y Planeamiento)

Cada respuesta muestra su fuente y su versión. Cuando TRAMA no sabe algo, lo dice y deriva la consulta a una persona. Nunca ejecuta acciones críticas.

## Valor agregado: ficha de máquina por QR

Cada máquina lleva una **etiqueta con un código QR**. Un operario la escanea con la cámara del celular y TRAMA abre la **ficha de esa máquina**:

- **Antes de intervenir:** el bloqueo y etiquetado de energía (LOTO), siempre visible.
- **Procedimientos de esa máquina**, sin tener que buscarlos.
- **A quién llamar si falla**, con botón de llamada directa y el escalamiento.
- **Reportar una falla en un toque:** el formulario se abre con la máquina y el área ya completas.
- **Últimos avisos de esa máquina.** Si tuvo una falla en las últimas 24 h aparece «Con aviso reciente», para que el siguiente turno lo sepa.

El Supervisor imprime las etiquetas desde **Control › Máquinas QR**. TRAMA genera los códigos QR por su cuenta, con un codificador propio en [public/js/ui/qr.js](public/js/ui/qr.js) que no depende de librerías ni de internet. El operario solo puede abrir las máquinas de su área; con las demás recibe el mismo mensaje de acceso restringido que con cualquier otro dato.

## Cómo ejecutarlo

Requiere **Node.js 18 o superior**. No usa dependencias externas, así que no hace falta `npm install`.

```bash
npm start          # http://localhost:8080
npm test           # pruebas por rol de los criterios de aceptación
npm run reset      # vuelve a los datos iniciales (contraseñas, consultas, auditoría, ediciones)
npm run iconos     # vuelve a generar los iconos PNG de la PWA con la marca TDV
```

**Instalar como app:**
- **Escritorio:** en `localhost` se puede instalar desde Chrome o Edge (botón de instalar en la barra de direcciones).
- **Celular:** el navegador exige **HTTPS**. Publica el proyecto (por ejemplo en Render) o usa un túnel HTTPS hacia el puerto 8080. Para que las etiquetas QR funcionen en el celular, ábrelas desde esa misma dirección antes de imprimirlas.

## Usuarios y funciones

Para entrar se usa un **login básico con usuario y contraseña**:
- Las contraseñas se guardan como hash scrypt con sal.
- Tras 5 intentos fallidos la cuenta se bloquea 15 minutos.

| Usuario | Contraseña | Persona | Rol | Alcance |
|---|---|---|---|---|
| `operario` | `operario2026` | Rosa Quispe | Operario | Costura |
| `supervisor` | `supervisor2026` | Ana Torres | Supervisor | Costura · controla el sistema |
| `planeamiento` | `planeamiento2026` | Jorge Ramírez | Planeamiento | Toda la planta |

**Operario (ejecuta).** Tiene tres funciones y nada más:
1. **Procedimientos** de su área, más los de seguridad de planta.
2. **Reportar incidencias.** El reporte se arma en tres pasos: qué pasó, dónde (área o máquina) y una frase. Abajo ve el seguimiento en «Mis reportes».
3. **Contactar responsables:** «¿A quién acudo?» y el directorio de su línea.

Además entra a las fichas QR de las máquinas de su área, que reúnen esas tres funciones. No ve pedidos, clientes ni datos de otras áreas.

**Supervisor (controla el sistema).** Ve los pedidos y la carga de su área y todas las incidencias. Desde **Control** maneja:
- **Sistema:**
  - Indicadores generales.
  - Pausa o reanuda la simulación de avance de pedidos.
  - Habilita o deshabilita el mini-chat para los otros dos roles.
  - Publica un aviso de turno que todos ven en su inicio.
- **Usuarios:** una tabla con buscador y filtro por estado. Al tocar una fila se abre una vista previa para editar ese caso:
  - Cambiar área y turno.
  - Activar o desactivar la cuenta y desbloquearla.
  - Restablecer la contraseña con una contraseña temporal.

  Desactivar, cambiar de área o restablecer cierra de inmediato las sesiones abiertas de ese usuario.
- **Máquinas QR:** etiquetas imprimibles.
- **Procedimientos:** los edita y publica una versión nueva; la anterior queda como obsoleta.
- **Consultas sin respuesta:** las atiende.
- **Auditoría:** accesos, administración, chat y consultas, con filtros.

También edita los contactos de la matriz desde *Responsables › Directorio*.

**Planeamiento (planifica).** Ve todos los pedidos con cliente, fecha de compromiso y riesgo, la carga por etapa con el cuello de botella, todas las incidencias y la cola de consultas.

Todos pueden cambiar su contraseña en **Perfil**. Ningún control actúa sobre la planta (RN03): solo cambian lo que TRAMA muestra. Todos los nombres, anexos, clientes, máquinas y códigos son simulados.

## Identidad visual

- **Logo:** el de TDV · Textil del Valle. El logo completo aparece en el ingreso. La marca (el círculo con la X de cinco cuadros) se dibuja en vector en la barra lateral, el splash, el favicon y los iconos de la app.
- **Paleta:**
  - Ladrillo `#B4532A` para botones y estados activos. Cumple contraste AA con texto blanco (4,99:1).
  - Cobre `#C8743A` para el hilo de avance y los detalles.
  - El naranja del logo, `#E06418`, solo en la marca.
  - Blanco y blanco cálido `#FBF4EF` de fondo; texto marrón casi negro `#2B1D16`.

  Tiene variante oscura y modo de alto contraste. Los tokens están en [public/css/tokens.css](public/css/tokens.css).
- **Responsables con poca carga visual:**
  - Eliges qué pasó y ves una sola respuesta, con el botón de llamar.
  - El escalamiento queda plegado hasta que lo necesitas.
  - El directorio va en su propia pestaña, con buscador y grupos plegables.

## Estructura

```
server/                      API segura + servidor de la PWA (Node, sin dependencias)
  index.js                   rutas /api, cabeceras de seguridad (CSP), archivos estáticos
  lib/
    auth.js                  hash scrypt de contraseñas y token firmado HMAC (rol, área, versión de sesión)
    rbac.js                  permisos y visibilidad por rol y área (sección 4)
    audit.js                 bitácora: usuario, rol, consulta, fuente, versión, confianza
    text.js                  normalización, sinónimos y puntuación de confianza (sin LLM)
    store.js                 carga de datos simulados y persistencia en runtime.json
    errors.js
  services/
    usuarios.js              login, bloqueo por intentos, cambio de contraseña, administración de cuentas
    sistema.js               parámetros del Supervisor: simulación, mini-chat, aviso de turno
    maquinas.js              fichas de máquina por QR
    pedidos.js               estado, etapa, avance, hilo, carga por etapa, simulación de avance
    procedimientos.js        búsqueda con umbral, detalle versionado, edición con historial
    responsables.js          matriz por incidencia, directorio, reporte guiado e incidencias
    consultas.js             cola de consultas sin respuesta
    asistente.js             mini-chat: intents por rol, texto libre, plantillas ≤ 40 palabras
  data/*.json                datos simulados (áreas, usuarios, contactos, matriz, máquinas,
                             pedidos, procedimientos, intents)
public/                      cliente PWA (módulos ES, sin compilación)
  index.html · manifest.webmanifest · sw.js · icons/ · img/tdv-logo.png
  css/  tokens · base · layout · components · chat · motion
  js/
    app.js                   arranque, rutas, splash, eventos globales
    core/                    api, session (+ preferencias), router, dom, local
    ui/                      icons (siluetas SVG y marca TDV), qr (codificador QR), components,
                             charts, shell (navegación por rol)
    features/                chat, voice, scanner, follow, install, recientes
    views/                   acceso, inicio, pedidos, procedimientos, responsables, reportes,
                             maquinas, perfil, panel, control (Supervisor)
tests/api.test.js            CA01–CA07, login, bloqueo, controles del Supervisor y fichas QR
tools/generar-iconos.js      iconos PNG 192/512/maskable con la marca TDV, sin dependencias
legacy/texflow.html          prototipo anterior, solo como referencia
```

## Trazabilidad de requisitos

| Requisito | Dónde se implementa | Verificación |
|---|---|---|
| RF01 Procedimientos en lenguaje natural | `services/procedimientos.js`, `lib/text.js`, `views/procedimientos.js` | CA01 en `npm test` |
| RF02 Pedido por código | `services/pedidos.js`, `views/pedidos.js`, `features/scanner.js` | CA02 |
| RF03 Responsable ante incidencia | `services/responsables.js`, `views/responsables.js` | CA03 |
| RF04 Fuente y versión | `ui/components.js → fuente()`, todas las respuestas de la API | CA04 |
| RF05 Sin respuesta y derivación | umbral 0,5 en `procedimientos.js` y `asistente.js`, `services/consultas.js` | CA05 |
| RF06 Mini-chat flotante | `features/chat.js`, `services/asistente.js`, `css/chat.css` | CA06 |
| RF07 Acceso por rol | login en `services/usuarios.js` y `views/acceso.js`; `lib/auth.js`, `lib/rbac.js` (el filtro se aplica en el servidor) | CA07 y pruebas de login |
| RF08 Inicio por rol | `views/inicio.js` | — |
| RF09 Directorio | `responsables.js → directorio()`, pestaña Directorio | — |
| RF10 PWA | `manifest.webmanifest`, `sw.js`, `features/install.js` | Lighthouse |
| FS01 Pasos en tarjetas | `views/procedimientos.js` | — |
| FS02 Reporte guiado | `POST /api/incidencias`, `views/reportes.js` | prueba de incidencias |
| FS03 Sin conexión | `sw.js` (red primero + sello «Actualizado el…») | — |
| FS04 Consultas sin respuesta | `views/panel.js`, `views/control.js` | — |
| FS05 Seguir pedido | `features/follow.js` | — |
| FS06 Escaneo QR o de barras | `features/scanner.js` (pedidos y máquinas), `ui/qr.js` (etiquetas) | prueba de ficha QR |
| FS07 Accesibilidad | `views/perfil.js`, `css/tokens.css` | — |
| FS08 Valoración | `POST /api/valoracion` | — |
| FS09 Gráficos | `ui/charts.js` | — |
| FS10 Dictado por voz | `features/voice.js` | — |
| FS11 Auditoría | `GET /api/auditoria`, pestaña Auditoría de Control | — |
| RN03 Control humano | el asistente y la API no cambian prioridades, estados ni parámetros de planta | revisión de código |

## Guion de demostración

1. **Contraseña incorrecta:** entra con `operario` y una contraseña equivocada. Verás cuántos intentos quedan. Luego entra con `operario2026` (Rosa Quispe, Costura).
2. **Inicio del Operario:** solo tiene procedimientos, reportar y responsables, más el acceso a las máquinas.
3. **Ficha QR:** abre **Máquinas › Remalladora 4**, o escanea su etiqueta. Toca **Reportar falla de esta máquina**, escribe una frase y envía. La ficha pasa a «Con aviso reciente».
4. **Responsables:** elige *Problema de calidad*. Ves una persona y su anexo; el escalamiento está plegado.
5. **Mini-chat:**
   - Escribe *receta de ceviche*: TRAMA reconoce que no sabe y deriva la consulta.
   - Escribe *¿quién es el cliente del pedido PD-24860?*: el acceso queda restringido.
6. **Supervisor:** cierra sesión y entra con `supervisor` / `supervisor2026`. En **Control**:
   - **Usuarios:** busca «rosa», abre su vista previa y restablece la contraseña.
   - **Máquinas QR:** mira las etiquetas listas para imprimir.
   - **Sistema:** publica un aviso de turno.
   - **Auditoría:** aparecen el intento fallido, el reporte y cada cambio.
7. **Planeamiento:** entra con `planeamiento` / `planeamiento2026`. Revisa todos los pedidos con cliente y riesgo, el panel de carga y las incidencias de planta.

## Decisiones y supuestos

- **Núcleo sin modelo de lenguaje** (sección 9.1): la búsqueda usa palabras clave con sinónimos y un umbral de confianza, y las respuestas salen de plantillas sobre datos recuperados. Así se cumplen RN01 y RN02.
- **El Operario no ve pedidos:** su trabajo es ejecutar con seguridad. Por eso TRAMA le da solo procedimientos, reporte de incidencias y responsables. Los pedidos quedan para Supervisor (su área) y Planeamiento (toda la planta).
- **Supervisor como administrador:** el documento del hackathon propone un Gestor de contenido. Aquí sus funciones pasan al Supervisor, que además controla usuarios, parámetros y etiquetas QR. Para mantener el contenido de toda la planta ve procedimientos y responsables de todas las áreas.
- **Datos:** no hay una base de datos. Los datos iniciales están en `server/data/*.json` y los cambios se guardan en `server/data/runtime.json`. Los pedidos se generan con fechas relativas al arranque y uno avanza cada 40 s.
- **Credenciales de demostración:** la pantalla de ingreso las muestra en un desplegable para el jurado. En un despliegue real se quitaría.
- **Acceso fuera de alcance:** consultar un dato fuera del propio alcance (pedido, procedimiento o máquina) da el mismo mensaje que si no existiera. Así no se revela si el dato existe.
- **Fuentes tipográficas:** se cargan desde Google Fonts y el service worker las guarda en caché.
