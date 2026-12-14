# TRAMA · sistema de planta de Textil del Valle (TDV)

**1.er Hackathon de Sistemas UAI 2026.** App web instalable (PWA) que responde en pocos toques: **¿cómo se hace?** (procedimientos), **¿algo falló?** (reportar incidencia), **¿a quién llamo?** (responsables) y **¿dónde está un pedido?** Cada respuesta muestra su fuente y versión; si TRAMA no sabe algo, lo deriva a una persona. Nunca ejecuta acciones sobre la planta. Todos los datos son simulados.

## Valor agregado: ficha de máquina por QR

El operario escanea la etiqueta QR de una máquina y ve en una sola pantalla:
- el bloqueo de energía (LOTO);
- los procedimientos de esa máquina;
- a quién llamar si falla;
- un botón para reportar la falla con la máquina ya completa;
- sus avisos recientes.

El Supervisor imprime las etiquetas desde **Control › Máquinas QR**. Los códigos QR los genera un codificador propio, sin librerías.

## Usuarios

Se ingresa con usuario y contraseña. Las contraseñas se guardan como hash scrypt y la cuenta se bloquea 15 minutos tras 5 intentos fallidos.

| Usuario / contraseña | Rol | Qué hace |
|---|---|---|
| `operario` / `operario2026` | Operario · Costura | Procedimientos, reportar incidencias, contactar responsables y fichas QR de su área |
| `supervisor` / `supervisor2026` | Supervisor · Costura | Pedidos de su área, incidencias y **Control**: usuarios, parámetros, avisos, contenido, etiquetas QR, consultas y auditoría |
| `planeamiento` / `planeamiento2026` | Planeamiento · Planta | Todos los pedidos con cliente y riesgo, carga por etapa, incidencias y consultas |

## Cómo ejecutarlo

Requiere **Node.js 18+** y **XAMPP** (MySQL) encendido.

```bash
npm install        # única dependencia: mysql2
npm start          # http://localhost:8080 (crea y siembra la base «trama» si no existe)
npm test           # pruebas por rol y de la base de datos
```

Comandos de la base:
- `npm run db:estado`: muestra las filas por tabla.
- `npm run db:reiniciar`: vuelve a los datos iniciales.
- `npm run db:exportar`: genera `database/trama.sql` para importarlo en phpMyAdmin.

Los datos se pueden revisar en http://localhost/phpmyadmin, base `trama`. Si MySQL está apagado, TRAMA sigue funcionando con archivos JSON.

## Base de datos

MySQL/MariaDB con 24 tablas y 4 vistas, en tercera forma normal y con claves foráneas, CHECK e índices. El esquema comentado está en [database/esquema.sql](database/esquema.sql).

Relaciones principales:
- **1:N:** área → máquinas, procedimientos y usuarios; usuario → incidencias y consultas; procedimiento → pasos e historial.
- **N:M:** máquina ↔ procedimiento; pedido ↔ área (etapas); tipo de incidencia ↔ contactos (escalamiento).
- **Opcionales:** la máquina de una incidencia (solo si se reportó desde el QR) y el área de Planeamiento (alcance de toda la planta).

## Estructura

```
server/     API Node: rutas y seguridad (index.js), lib/ (auth, permisos por rol,
            auditoría, store + sql.js) y services/ (un archivo por módulo)
public/     cliente PWA sin compilación: css/, js/core, js/ui, js/features, js/views
database/   esquema.sql y trama.sql (esquema + datos semilla)
tests/      criterios de aceptación CA01–CA07 y persistencia en MySQL
tools/      generación de iconos y administración de la base
```

## Decisiones

- **Sin modelo de lenguaje en el núcleo:** la búsqueda usa palabras clave, sinónimos y un umbral de confianza. Las respuestas se arman con plantillas a partir de datos reales del sistema.
- **Permisos en el servidor:** cada rol recibe solo sus datos. Pedir un dato fuera del propio alcance da el mismo mensaje que pedir uno que no existe.
- **Identidad visual:** usa el logo de TDV y una paleta ladrillo `#B4532A`, cobre `#C8743A` y blanco. Incluye modo oscuro y modo de alto contraste.

## Apoyo de IA

Durante el desarrollo se usó **Claude** (Anthropic) como asistente de apoyo para organizar los archivos del proyecto y detallar ciertas funciones.
