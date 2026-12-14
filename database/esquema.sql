-- =====================================================================
--  TRAMA · Textil del Valle — Esquema relacional (MariaDB / MySQL · XAMPP)
--  Motor InnoDB (claves foráneas + transacciones), utf8mb4 (tildes y ñ).
--  3FN: catálogos separados, listas en tablas hijas y relaciones N:M en
--  tablas puente. El servidor crea estas tablas si no existen
--  (CREATE TABLE IF NOT EXISTS), así que se puede ejecutar varias veces.
-- =====================================================================

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------
-- 1. CATÁLOGOS
-- ---------------------------------------------------------------------

-- Roles del sistema (RBAC). 1 rol : N usuarios.
CREATE TABLE IF NOT EXISTS roles (
  id          VARCHAR(20)  NOT NULL,
  nombre      VARCHAR(40)  NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Áreas productivas en el orden del flujo (Tejeduría → … → Empaque).
CREATE TABLE IF NOT EXISTS areas (
  id          VARCHAR(20)  NOT NULL,
  nombre      VARCHAR(40)  NOT NULL,
  icono       VARCHAR(20)  NOT NULL,
  capacidad   INT UNSIGNED NOT NULL COMMENT 'prendas por día',
  orden       TINYINT UNSIGNED NOT NULL COMMENT 'posición en el flujo productivo',
  PRIMARY KEY (id),
  UNIQUE KEY uq_areas_orden (orden)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Áreas vinculadas (autorrelación N:M): un área se vincula con varias.
CREATE TABLE IF NOT EXISTS area_vinculada (
  area_id     VARCHAR(20) NOT NULL,
  vinculada_id VARCHAR(20) NOT NULL,
  orden       TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (area_id, vinculada_id),
  CONSTRAINT fk_av_area      FOREIGN KEY (area_id)      REFERENCES areas(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_av_vinculada FOREIGN KEY (vinculada_id) REFERENCES areas(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT ck_av_distinta  CHECK (area_id <> vinculada_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 2. USUARIOS (login + RBAC)
-- ---------------------------------------------------------------------

-- area_id NULL = alcance de toda la planta (Planeamiento).
CREATE TABLE IF NOT EXISTS usuarios (
  id              VARCHAR(10)  NOT NULL,
  usuario         VARCHAR(40)  NOT NULL,
  nombre          VARCHAR(60)  NOT NULL,
  rol_id          VARCHAR(20)  NOT NULL,
  area_id         VARCHAR(20)  NULL,
  turno           ENUM('Mañana','Tarde','Noche') NOT NULL,
  activo          BOOLEAN      NOT NULL DEFAULT TRUE,
  version_sesion  INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'al subir, invalida las sesiones abiertas',
  clave_sal       CHAR(32)     NOT NULL COMMENT 'scrypt: sal',
  clave_hash      CHAR(128)    NOT NULL COMMENT 'scrypt: hash (nunca la clave en texto)',
  intentos        TINYINT UNSIGNED NOT NULL DEFAULT 0,
  bloqueado_hasta DATETIME(3)  NULL,
  ultimo_acceso   DATETIME(3)  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuarios_usuario (usuario),
  KEY ix_usuarios_rol (rol_id),
  KEY ix_usuarios_area (area_id),
  CONSTRAINT fk_usuarios_rol  FOREIGN KEY (rol_id)  REFERENCES roles(id) ON UPDATE CASCADE,
  CONSTRAINT fk_usuarios_area FOREIGN KEY (area_id) REFERENCES areas(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 3. RESPONSABLES Y MATRIZ DE ESCALAMIENTO
-- ---------------------------------------------------------------------

-- area_id NULL = contacto de toda la planta (jefaturas, SST, almacén).
CREATE TABLE IF NOT EXISTS contactos (
  id          VARCHAR(12) NOT NULL,
  nombre      VARCHAR(60) NOT NULL,
  cargo       VARCHAR(60) NOT NULL,
  funcion     VARCHAR(20) NOT NULL COMMENT 'supervisor, mantenimiento, calidad, sst, jefe, almacen, planeamiento',
  area_id     VARCHAR(20) NULL,
  turno       ENUM('Mañana','Tarde','Noche') NOT NULL,
  anexo       VARCHAR(5)  NOT NULL,
  nivel       ENUM('linea','escalamiento') NOT NULL,
  orden       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY ix_contactos_funcion_area (funcion, area_id),
  CONSTRAINT fk_contactos_area FOREIGN KEY (area_id) REFERENCES areas(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tipos de incidencia. El responsable es UN contacto fijo o UNA función
-- (se resuelve por área/turno): exactamente uno de los dos.
CREATE TABLE IF NOT EXISTS tipos_incidencia (
  id                      VARCHAR(20) NOT NULL,
  etiqueta                VARCHAR(60) NOT NULL,
  icono                   VARCHAR(20) NOT NULL,
  responsable_funcion     VARCHAR(20) NULL,
  responsable_contacto_id VARCHAR(12) NULL,
  responsable_texto       VARCHAR(60) NOT NULL,
  orden                   TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_tipos_contacto FOREIGN KEY (responsable_contacto_id) REFERENCES contactos(id) ON UPDATE CASCADE,
  CONSTRAINT ck_tipos_un_responsable CHECK ((responsable_funcion IS NULL) <> (responsable_contacto_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cadena de escalamiento ordenada: 1 tipo : N contactos (N:M con orden).
CREATE TABLE IF NOT EXISTS escalamiento (
  tipo_id     VARCHAR(20) NOT NULL,
  orden       TINYINT UNSIGNED NOT NULL,
  contacto_id VARCHAR(12) NOT NULL,
  PRIMARY KEY (tipo_id, orden),
  UNIQUE KEY uq_escalamiento (tipo_id, contacto_id),
  CONSTRAINT fk_esc_tipo     FOREIGN KEY (tipo_id)     REFERENCES tipos_incidencia(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_esc_contacto FOREIGN KEY (contacto_id) REFERENCES contactos(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 4. PROCEDIMIENTOS (versionados)
-- ---------------------------------------------------------------------

-- area_id NULL = procedimiento general (toda la planta).
CREATE TABLE IF NOT EXISTS procedimientos (
  id          VARCHAR(12)  NOT NULL,
  titulo      VARCHAR(120) NOT NULL,
  area_id     VARCHAR(20)  NULL,
  version     VARCHAR(10)  NOT NULL,
  vigencia    DATE         NOT NULL,
  fuente      VARCHAR(80)  NOT NULL,
  estado      ENUM('vigente','obsoleto') NOT NULL,
  orden       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY ix_proc_area (area_id),
  CONSTRAINT fk_proc_area FOREIGN KEY (area_id) REFERENCES areas(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1 procedimiento : N pasos ordenados (entidad débil).
CREATE TABLE IF NOT EXISTS procedimiento_pasos (
  procedimiento_id VARCHAR(12)  NOT NULL,
  orden            TINYINT UNSIGNED NOT NULL,
  icono            VARCHAR(20)  NOT NULL,
  texto            VARCHAR(200) NOT NULL,
  PRIMARY KEY (procedimiento_id, orden),
  CONSTRAINT fk_pasos_proc FOREIGN KEY (procedimiento_id) REFERENCES procedimientos(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1 procedimiento : N palabras clave (búsqueda).
CREATE TABLE IF NOT EXISTS procedimiento_palabras (
  procedimiento_id VARCHAR(12) NOT NULL,
  orden            TINYINT UNSIGNED NOT NULL,
  palabra          VARCHAR(40) NOT NULL,
  PRIMARY KEY (procedimiento_id, orden),
  KEY ix_palabra (palabra),
  CONSTRAINT fk_palabras_proc FOREIGN KEY (procedimiento_id) REFERENCES procedimientos(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1 procedimiento : N versiones anteriores (obsoletas).
CREATE TABLE IF NOT EXISTS procedimiento_historial (
  procedimiento_id VARCHAR(12) NOT NULL,
  version          VARCHAR(10) NOT NULL,
  vigencia         DATE        NOT NULL,
  estado           ENUM('vigente','obsoleto') NOT NULL DEFAULT 'obsoleto',
  orden            SMALLINT UNSIGNED NOT NULL COMMENT '0 = la más reciente',
  PRIMARY KEY (procedimiento_id, version),
  CONSTRAINT fk_hist_proc FOREIGN KEY (procedimiento_id) REFERENCES procedimientos(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 5. MÁQUINAS (ficha QR)
-- ---------------------------------------------------------------------

-- 1 área : N máquinas.
CREATE TABLE IF NOT EXISTS maquinas (
  id          VARCHAR(12) NOT NULL COMMENT 'código impreso en la etiqueta QR',
  nombre      VARCHAR(60) NOT NULL,
  tipo        VARCHAR(40) NOT NULL,
  area_id     VARCHAR(20) NOT NULL,
  ubicacion   VARCHAR(60) NOT NULL,
  orden       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY ix_maq_area (area_id),
  CONSTRAINT fk_maq_area FOREIGN KEY (area_id) REFERENCES areas(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Máquina ↔ procedimiento (N:M): una máquina tiene varios procedimientos
-- y un procedimiento aplica a varias máquinas.
CREATE TABLE IF NOT EXISTS maquina_procedimiento (
  maquina_id       VARCHAR(12) NOT NULL,
  procedimiento_id VARCHAR(12) NOT NULL,
  orden            TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (maquina_id, procedimiento_id),
  KEY ix_mp_proc (procedimiento_id),
  CONSTRAINT fk_mp_maq  FOREIGN KEY (maquina_id)       REFERENCES maquinas(id)       ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_mp_proc FOREIGN KEY (procedimiento_id) REFERENCES procedimientos(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 6. PEDIDOS Y SEGUIMIENTO POR ETAPA
-- ---------------------------------------------------------------------

-- Datos del pedido + escenario inicial de la simulación (escenario_*)
-- + estado vivo (etapa_actual_id NULL = despachado).
CREATE TABLE IF NOT EXISTS pedidos (
  codigo               VARCHAR(12)  NOT NULL,
  producto             VARCHAR(80)  NOT NULL,
  cantidad             INT UNSIGNED NOT NULL,
  cliente              VARCHAR(60)  NOT NULL,
  escenario_area_id    VARCHAR(20)  NULL COMMENT 'etapa en la que arranca la simulación (NULL = despachado)',
  escenario_avance     DECIMAL(5,2) NOT NULL DEFAULT 0,
  escenario_dias       SMALLINT     NOT NULL COMMENT 'días al compromiso desde el arranque',
  en_espera            BOOLEAN      NOT NULL DEFAULT FALSE,
  motivo_espera        VARCHAR(120) NULL,
  etapa_actual_id      VARCHAR(20)  NULL,
  avance_etapa         DECIMAL(5,2) NOT NULL DEFAULT 0,
  fecha_compromiso     DATETIME(3)  NULL,
  ultima_actualizacion DATETIME(3)  NULL,
  orden                SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (codigo),
  KEY ix_ped_etapa (etapa_actual_id),
  CONSTRAINT fk_ped_escenario FOREIGN KEY (escenario_area_id) REFERENCES areas(id) ON UPDATE CASCADE,
  CONSTRAINT fk_ped_etapa     FOREIGN KEY (etapa_actual_id)   REFERENCES areas(id) ON UPDATE CASCADE,
  CONSTRAINT ck_ped_avance    CHECK (avance_etapa BETWEEN 0 AND 100 AND escenario_avance BETWEEN 0 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Pedido ↔ área (N:M con atributos): una fila por etapa del flujo.
CREATE TABLE IF NOT EXISTS pedido_etapas (
  pedido_codigo VARCHAR(12) NOT NULL,
  area_id       VARCHAR(20) NOT NULL,
  estado        ENUM('pendiente','en_curso','en_espera','completado') NOT NULL,
  inicio        DATETIME(3) NULL,
  fin           DATETIME(3) NULL,
  PRIMARY KEY (pedido_codigo, area_id),
  KEY ix_pe_area_estado (area_id, estado),
  CONSTRAINT fk_pe_pedido FOREIGN KEY (pedido_codigo) REFERENCES pedidos(codigo) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_pe_area   FOREIGN KEY (area_id)       REFERENCES areas(id)       ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 7. REGISTROS DE OPERACIÓN
-- ---------------------------------------------------------------------

-- Incidencias reportadas. 1 usuario : N incidencias; 1 tipo : N;
-- 1 área : N; 1 máquina : 0..N (máquina opcional, solo si vino del QR);
-- 1 contacto notificado : N.
CREATE TABLE IF NOT EXISTS incidencias (
  id             VARCHAR(10)  NOT NULL,
  fecha          DATETIME(3)  NOT NULL,
  usuario_id     VARCHAR(10)  NOT NULL,
  tipo_id        VARCHAR(20)  NOT NULL,
  area_id        VARCHAR(20)  NOT NULL,
  maquina_id     VARCHAR(12)  NULL,
  notificado_id  VARCHAR(12)  NOT NULL,
  descripcion    VARCHAR(500) NOT NULL,
  PRIMARY KEY (id),
  KEY ix_inc_fecha (fecha),
  KEY ix_inc_usuario (usuario_id),
  KEY ix_inc_maquina_fecha (maquina_id, fecha),
  CONSTRAINT fk_inc_usuario    FOREIGN KEY (usuario_id)    REFERENCES usuarios(id)         ON UPDATE CASCADE,
  CONSTRAINT fk_inc_tipo       FOREIGN KEY (tipo_id)       REFERENCES tipos_incidencia(id) ON UPDATE CASCADE,
  CONSTRAINT fk_inc_area       FOREIGN KEY (area_id)       REFERENCES areas(id)            ON UPDATE CASCADE,
  CONSTRAINT fk_inc_maquina    FOREIGN KEY (maquina_id)    REFERENCES maquinas(id)         ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_inc_notificado FOREIGN KEY (notificado_id) REFERENCES contactos(id)        ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Consultas sin respuesta que atiende la Supervisión.
-- area_id guarda el contexto del momento (el área del usuario puede cambiar).
CREATE TABLE IF NOT EXISTS consultas (
  id              VARCHAR(10)  NOT NULL,
  fecha           DATETIME(3)  NOT NULL,
  usuario_id      VARCHAR(10)  NOT NULL,
  area_id         VARCHAR(20)  NULL,
  texto           VARCHAR(300) NOT NULL,
  origen          VARCHAR(40)  NOT NULL,
  estado          ENUM('pendiente','atendida') NOT NULL DEFAULT 'pendiente',
  responsable     VARCHAR(40)  NOT NULL DEFAULT 'Supervisión',
  nota            VARCHAR(300) NOT NULL DEFAULT '',
  atendida_por_id VARCHAR(10)  NULL,
  PRIMARY KEY (id),
  KEY ix_cons_estado (estado, fecha),
  CONSTRAINT fk_cons_usuario  FOREIGN KEY (usuario_id)      REFERENCES usuarios(id) ON UPDATE CASCADE,
  CONSTRAINT fk_cons_area     FOREIGN KEY (area_id)         REFERENCES areas(id)    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_cons_atendida FOREIGN KEY (atendida_por_id) REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Bitácora de auditoría (solo se inserta; nunca se borra).
-- usuario_id NULL = intento de acceso con un usuario inexistente.
-- nombre/rol/area son una FOTO del momento (desnormalización intencional:
-- la auditoría debe mostrar lo que había, aunque el usuario cambie después).
CREATE TABLE IF NOT EXISTS auditoria (
  id          VARCHAR(12)  NOT NULL,
  fecha       DATETIME(3)  NOT NULL,
  usuario_id  VARCHAR(10)  NULL,
  nombre      VARCHAR(60)  NOT NULL,
  rol_id      VARCHAR(20)  NULL,
  area_id     VARCHAR(20)  NULL,
  tipo        VARCHAR(30)  NOT NULL,
  consulta    VARCHAR(200) NOT NULL,
  fuente      VARCHAR(80)  NULL,
  version     VARCHAR(20)  NULL,
  confianza   DECIMAL(5,2) NULL,
  resultado   VARCHAR(20)  NOT NULL,
  util        BOOLEAN      NULL COMMENT 'última valoración (FS08)',
  PRIMARY KEY (id),
  KEY ix_aud_fecha (fecha),
  KEY ix_aud_usuario (usuario_id),
  CONSTRAINT fk_aud_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_aud_rol     FOREIGN KEY (rol_id)     REFERENCES roles(id)    ON UPDATE CASCADE,
  CONSTRAINT fk_aud_area    FOREIGN KEY (area_id)    REFERENCES areas(id)    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Valoraciones de respuestas: 1 registro de auditoría : N valoraciones.
CREATE TABLE IF NOT EXISTS valoraciones (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  auditoria_id VARCHAR(12) NOT NULL,
  usuario_id  VARCHAR(10)  NOT NULL,
  util        BOOLEAN      NOT NULL,
  fecha       DATETIME(3)  NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_val (auditoria_id, usuario_id, fecha),
  CONSTRAINT fk_val_aud     FOREIGN KEY (auditoria_id) REFERENCES auditoria(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_val_usuario FOREIGN KEY (usuario_id)   REFERENCES usuarios(id)  ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 8. ASISTENTE (base de conocimiento)
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS intents (
  id                   VARCHAR(30)  NOT NULL,
  categoria            VARCHAR(20)  NOT NULL,
  texto                VARCHAR(120) NOT NULL,
  palabras             VARCHAR(300) NOT NULL,
  para_todos           BOOLEAN      NOT NULL DEFAULT FALSE,
  respuesta            VARCHAR(300) NULL,
  tipo_incidencia_id   VARCHAR(20)  NULL,
  contacto_restringido VARCHAR(40)  NULL,
  accion_tipo          VARCHAR(20)  NULL,
  accion_label         VARCHAR(40)  NULL,
  accion_valor         VARCHAR(80)  NULL,
  orden                SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_int_tipo FOREIGN KEY (tipo_incidencia_id) REFERENCES tipos_incidencia(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Intent ↔ rol (N:M): qué roles ven cada pregunta (si no es para todos).
CREATE TABLE IF NOT EXISTS intent_rol (
  intent_id   VARCHAR(30) NOT NULL,
  rol_id      VARCHAR(20) NOT NULL,
  PRIMARY KEY (intent_id, rol_id),
  CONSTRAINT fk_ir_intent FOREIGN KEY (intent_id) REFERENCES intents(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_ir_rol    FOREIGN KEY (rol_id)    REFERENCES roles(id)   ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1 intent : N pasos de guía.
CREATE TABLE IF NOT EXISTS intent_pasos (
  intent_id   VARCHAR(30)  NOT NULL,
  orden       TINYINT UNSIGNED NOT NULL,
  icono       VARCHAR(20)  NOT NULL,
  texto       VARCHAR(200) NOT NULL,
  PRIMARY KEY (intent_id, orden),
  CONSTRAINT fk_ip_intent FOREIGN KEY (intent_id) REFERENCES intents(id) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 9. CONTROL DEL SISTEMA (Supervisor)
-- ---------------------------------------------------------------------

-- Parámetros clave → valor (simulacion, asistente, matriz_version, matriz_fecha).
CREATE TABLE IF NOT EXISTS sistema_config (
  clave       VARCHAR(30)  NOT NULL,
  valor       VARCHAR(100) NOT NULL,
  PRIMARY KEY (clave)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Avisos de turno: historial completo; solo uno vigente a la vez.
-- 1 usuario (autor) : N avisos.
CREATE TABLE IF NOT EXISTS avisos (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  texto       VARCHAR(200) NOT NULL,
  autor_id    VARCHAR(10)  NULL,
  fecha       DATETIME(3)  NOT NULL,
  vigente     BOOLEAN      NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id),
  UNIQUE KEY uq_aviso_fecha (fecha),
  KEY ix_aviso_vigente (vigente),
  CONSTRAINT fk_aviso_autor FOREIGN KEY (autor_id) REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 10. VISTAS DE CONSULTA (reportes rápidos en phpMyAdmin)
-- ---------------------------------------------------------------------

-- Incidencias con todos sus datos relacionados resueltos.
CREATE OR REPLACE VIEW v_incidencias AS
SELECT i.id, i.fecha, u.nombre AS reportado_por, r.nombre AS rol, t.etiqueta AS tipo,
       a.nombre AS area, m.id AS maquina, m.nombre AS maquina_nombre,
       c.nombre AS notificado_a, c.cargo AS cargo_notificado, i.descripcion
FROM incidencias i
JOIN usuarios u          ON u.id = i.usuario_id
JOIN roles r             ON r.id = u.rol_id
JOIN tipos_incidencia t  ON t.id = i.tipo_id
JOIN areas a             ON a.id = i.area_id
JOIN contactos c         ON c.id = i.notificado_id
LEFT JOIN maquinas m     ON m.id = i.maquina_id;

-- Carga actual por área (pedidos y prendas en cada etapa) frente a su capacidad.
CREATE OR REPLACE VIEW v_carga_por_area AS
SELECT a.orden, a.nombre AS area, a.capacidad,
       COUNT(p.codigo) AS pedidos, COALESCE(SUM(p.cantidad), 0) AS prendas,
       ROUND(COALESCE(SUM(p.cantidad), 0) / a.capacidad * 100) AS ocupacion_pct
FROM areas a
LEFT JOIN pedidos p ON p.etapa_actual_id = a.id
GROUP BY a.id, a.orden, a.nombre, a.capacidad
ORDER BY a.orden;

-- Ficha QR: máquina con sus procedimientos.
CREATE OR REPLACE VIEW v_maquina_procedimientos AS
SELECT m.id AS maquina, m.nombre, a.nombre AS area, m.ubicacion,
       p.id AS procedimiento, p.titulo, CONCAT('v', p.version) AS version, p.estado
FROM maquinas m
JOIN areas a                   ON a.id = m.area_id
JOIN maquina_procedimiento mp  ON mp.maquina_id = m.id
JOIN procedimientos p          ON p.id = mp.procedimiento_id
ORDER BY a.orden, m.id, mp.orden;

-- Matriz de responsables y su cadena de escalamiento.
CREATE OR REPLACE VIEW v_escalamiento AS
SELECT t.etiqueta AS tipo, COALESCE(rc.nombre, CONCAT('(', t.responsable_funcion, ' del área)')) AS primer_responsable,
       e.orden + 1 AS nivel, c.nombre AS escala_a, c.cargo
FROM tipos_incidencia t
LEFT JOIN contactos rc ON rc.id = t.responsable_contacto_id
JOIN escalamiento e    ON e.tipo_id = t.id
JOIN contactos c       ON c.id = e.contacto_id
ORDER BY t.orden, e.orden;
