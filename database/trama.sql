-- TRAMA · Textil del Valle — base de datos completa (esquema + datos semilla)
-- Importar en phpMyAdmin (pestaña Importar) o: mysql -u root < database/trama.sql
-- Contraseñas guardadas con scrypt + sal (no en texto plano).

CREATE DATABASE IF NOT EXISTS trama CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE trama;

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


-- ---------------------------------------------------------------------
-- DATOS SEMILLA (simulados)
-- ---------------------------------------------------------------------
SET FOREIGN_KEY_CHECKS = 0;
START TRANSACTION;

INSERT INTO roles (id, nombre) VALUES
  ('operario', 'Operario'),
  ('planeamiento', 'Planeamiento'),
  ('supervisor', 'Supervisor');

INSERT INTO areas (id, nombre, icono, capacidad, orden) VALUES
  ('acabados', 'Acabados', 'prenda', 6000, 4),
  ('corte', 'Corte', 'tijera', 5000, 2),
  ('costura', 'Costura', 'aguja', 4200, 3),
  ('empaque', 'Empaque', 'caja', 8000, 5),
  ('tejeduria', 'Tejeduría', 'telar', 6000, 0),
  ('tintoreria', 'Tintorería', 'gota', 5500, 1);

INSERT INTO area_vinculada (area_id, vinculada_id, orden) VALUES
  ('acabados', 'costura', 0),
  ('acabados', 'empaque', 1),
  ('corte', 'costura', 1),
  ('corte', 'tintoreria', 0),
  ('costura', 'acabados', 1),
  ('costura', 'corte', 0),
  ('empaque', 'acabados', 0),
  ('tejeduria', 'tintoreria', 0),
  ('tintoreria', 'corte', 1),
  ('tintoreria', 'tejeduria', 0);

INSERT INTO usuarios (id, usuario, nombre, rol_id, area_id, turno, activo, version_sesion, clave_sal, clave_hash, intentos, bloqueado_hasta, ultimo_acceso) VALUES
  ('U01', 'operario', 'Rosa Quispe', 'operario', 'costura', 'Mañana', 1, 0, '9bc26b26bf3031be909c3f11e4482b56', 'c810c5dc4a1c637756db032108f3bac296dd694aefe8992aca440a692b28c7c8', 0, NULL, NULL),
  ('U02', 'supervisor', 'Ana Torres', 'supervisor', 'costura', 'Mañana', 1, 0, 'f30a167e7ee0dcd2858bb993584ace09', '6ef6cf5258afbccb8f47f281e3cc5da865627bcc2758b837bca6605edba67dc7', 0, NULL, NULL),
  ('U03', 'planeamiento', 'Jorge Ramírez', 'planeamiento', NULL, 'Mañana', 1, 0, 'c642c560c3a0b1211babc049b4cbf6e7', 'ffa25c12d37bdb716bc2b76f5cc6892bb2134432cfb8d23513d4192e7899ca5b', 0, NULL, NULL);

INSERT INTO contactos (id, nombre, cargo, funcion, area_id, turno, anexo, nivel, orden) VALUES
  ('C-ACA-CAL', 'Gabriela Soto', 'Analista de calidad', 'calidad', 'acabados', 'Mañana', '1503', 'linea', 14),
  ('C-ACA-MAN', 'César Núñez', 'Técnico de mantenimiento', 'mantenimiento', 'acabados', 'Mañana', '1502', 'linea', 13),
  ('C-ACA-SUP', 'Renato Flores', 'Supervisor de Acabados', 'supervisor', 'acabados', 'Mañana', '1501', 'linea', 12),
  ('C-ALM', 'Pedro Lazo', 'Almacén de insumos', 'almacen', NULL, 'Mañana', '1901', 'linea', 21),
  ('C-COR-CAL', 'Lucía Campos', 'Analista de calidad', 'calidad', 'corte', 'Mañana', '1303', 'linea', 8),
  ('C-COR-MAN', 'Iván Rojas', 'Técnico de mantenimiento', 'mantenimiento', 'corte', 'Mañana', '1302', 'linea', 7),
  ('C-COR-SUP', 'Sofía Medina', 'Supervisora de Corte', 'supervisor', 'corte', 'Mañana', '1301', 'linea', 6),
  ('C-COS-CAL', 'Milagros Díaz', 'Analista de calidad', 'calidad', 'costura', 'Mañana', '1403', 'linea', 11),
  ('C-COS-MAN', 'Víctor Ramos', 'Técnico de mantenimiento', 'mantenimiento', 'costura', 'Mañana', '1402', 'linea', 10),
  ('C-COS-SUP', 'Ana Torres', 'Supervisora de Costura', 'supervisor', 'costura', 'Mañana', '1401', 'linea', 9),
  ('C-EMP-CAL', 'Carmen Ruiz', 'Analista de calidad', 'calidad', 'empaque', 'Mañana', '1603', 'linea', 17),
  ('C-EMP-MAN', 'Óscar Peña', 'Técnico de mantenimiento', 'mantenimiento', 'empaque', 'Mañana', '1602', 'linea', 16),
  ('C-EMP-SUP', 'Julia Castro', 'Supervisora de Empaque', 'supervisor', 'empaque', 'Mañana', '1601', 'linea', 15),
  ('C-JCAL', 'Mónica Herrera', 'Jefa de calidad', 'jefe', NULL, 'Mañana', '2301', 'escalamiento', 24),
  ('C-JMAN', 'Alberto Mendoza', 'Jefe de mantenimiento', 'jefe', NULL, 'Mañana', '2201', 'escalamiento', 23),
  ('C-JPLA', 'Teresa Gutiérrez', 'Jefa de planta', 'jefe', NULL, 'Mañana', '2501', 'escalamiento', 26),
  ('C-JSST', 'Ricardo Silva', 'Jefe de seguridad y salud', 'jefe', NULL, 'Mañana', '2401', 'escalamiento', 25),
  ('C-PLA', 'Jorge Ramírez', 'Coordinación de Planeamiento', 'planeamiento', NULL, 'Mañana', '2100', 'linea', 22),
  ('C-SST-M', 'Fernando Ortiz', 'Responsable de SST · turno mañana', 'sst', NULL, 'Mañana', '1801', 'linea', 18),
  ('C-SST-N', 'Andrés Cabrera', 'Responsable de SST · turno noche', 'sst', NULL, 'Noche', '1803', 'linea', 20),
  ('C-SST-T', 'Rocío Gamarra', 'Responsable de SST · turno tarde', 'sst', NULL, 'Tarde', '1802', 'linea', 19),
  ('C-TEJ-CAL', 'Patricia León', 'Analista de calidad', 'calidad', 'tejeduria', 'Mañana', '1103', 'linea', 2),
  ('C-TEJ-MAN', 'Hugo Salazar', 'Técnico de mantenimiento', 'mantenimiento', 'tejeduria', 'Mañana', '1102', 'linea', 1),
  ('C-TEJ-SUP', 'Marco Villanueva', 'Supervisor de Tejeduría', 'supervisor', 'tejeduria', 'Mañana', '1101', 'linea', 0),
  ('C-TIN-CAL', 'Elena Vargas', 'Analista de calidad', 'calidad', 'tintoreria', 'Tarde', '1203', 'linea', 5),
  ('C-TIN-MAN', 'Raúl Chávez', 'Técnico de mantenimiento', 'mantenimiento', 'tintoreria', 'Tarde', '1202', 'linea', 4),
  ('C-TIN-SUP', 'Diego Paredes', 'Supervisor de Tintorería', 'supervisor', 'tintoreria', 'Tarde', '1201', 'linea', 3);

INSERT INTO tipos_incidencia (id, etiqueta, icono, responsable_funcion, responsable_contacto_id, responsable_texto, orden) VALUES
  ('calidad', 'Problema de calidad', 'check', 'calidad', NULL, 'analista de calidad', 1),
  ('maquina', 'Falla de máquina', 'herramienta', 'mantenimiento', NULL, 'técnico de mantenimiento', 0),
  ('material', 'Material faltante o defectuoso', 'carrete', NULL, 'C-ALM', 'almacén de insumos', 2),
  ('otro', 'Otro', 'info', 'supervisor', NULL, 'supervisor del área', 4),
  ('seguridad', 'Seguridad y salud', 'escudo', 'sst', NULL, 'responsable de SST de turno', 3);

INSERT INTO escalamiento (tipo_id, orden, contacto_id) VALUES
  ('calidad', 0, 'C-JCAL'),
  ('maquina', 0, 'C-JMAN'),
  ('calidad', 1, 'C-JPLA'),
  ('maquina', 1, 'C-JPLA'),
  ('material', 1, 'C-JPLA'),
  ('otro', 0, 'C-JPLA'),
  ('seguridad', 1, 'C-JPLA'),
  ('seguridad', 0, 'C-JSST'),
  ('material', 0, 'C-PLA');

INSERT INTO procedimientos (id, titulo, area_id, version, vigencia, fuente, estado, orden) VALUES
  ('PR-ACA-001', 'Planchado y vaporizado de prendas', 'acabados', '1.2', '2026-09-10', 'Manual de acabados MO-ACA-01', 'vigente', 10),
  ('PR-ACA-002', 'Inspección final de calidad (AQL)', 'acabados', '1.0', '2026-11-02', 'Plan de calidad PC-ACA-01', 'vigente', 11),
  ('PR-COR-001', 'Tendido de tela en mesa de corte', 'corte', '2.0', '2026-10-01', 'Manual de corte MO-COR-01', 'vigente', 8),
  ('PR-COR-002', 'Cambio de cuchilla en cortadora vertical', 'corte', '1.1', '2025-06-10', 'Manual de corte MO-COR-02', 'vigente', 9),
  ('PR-COS-001', 'Cambio de aguja en máquina de costura recta', 'costura', '2.1', '2026-10-20', 'Manual de operación de costura MO-COS-01', 'vigente', 0),
  ('PR-COS-002', 'Ajuste de tensión de hilo en remalladora', 'costura', '1.4', '2026-09-02', 'Manual de operación de costura MO-COS-02', 'vigente', 1),
  ('PR-COS-003', 'Enhebrado de recubridora (collareta)', 'costura', '1.0', '2026-07-15', 'Manual de operación de costura MO-COS-03', 'vigente', 2),
  ('PR-EMP-001', 'Etiquetado y embolsado por talla', 'empaque', '1.1', '2026-08-18', 'Manual de empaque MO-EMP-01', 'vigente', 12),
  ('PR-EMP-002', 'Armado y rotulado de cajas de exportación', 'empaque', '1.0', '2026-10-12', 'Manual de empaque MO-EMP-02', 'vigente', 13),
  ('PR-SST-001', 'Bloqueo y etiquetado de energía (LOTO)', NULL, '2.0', '2026-12-01', 'Reglamento interno de SST RI-SST-04', 'vigente', 14),
  ('PR-TEJ-001', 'Cambio de cono de hilo en máquina circular', 'tejeduria', '1.3', '2026-09-22', 'Manual de tejeduría MO-TEJ-01', 'vigente', 6),
  ('PR-TEJ-002', 'Reemplazo de aguja rota en máquina circular', 'tejeduria', '1.0', '2026-05-14', 'Manual de tejeduría MO-TEJ-02', 'vigente', 7),
  ('PR-TIN-001', 'Preparación de baño de teñido reactivo', 'tintoreria', '3.0', '2026-11-18', 'Manual de tintorería MT-TIN-01', 'vigente', 3),
  ('PR-TIN-002', 'Carga y descarga de máquina jet', 'tintoreria', '1.2', '2026-06-30', 'Manual de tintorería MT-TIN-02', 'vigente', 4),
  ('PR-TIN-003', 'Medición de pH en baño de tintura', 'tintoreria', '1.1', '2026-08-05', 'Manual de tintorería MT-TIN-03', 'vigente', 5);

INSERT INTO procedimiento_pasos (procedimiento_id, orden, icono, texto) VALUES
  ('PR-ACA-001', 0, 'termometro', 'Ajusta la temperatura según la etiqueta de composición.'),
  ('PR-ACA-001', 1, 'prenda', 'Coloca la prenda en la horma sin estirar las costuras.'),
  ('PR-ACA-001', 2, 'gota', 'Aplica vapor de 3 a 5 segundos por zona.'),
  ('PR-ACA-001', 3, 'check', 'Deja enfriar en la mesa antes de doblar.'),
  ('PR-ACA-002', 0, 'info', 'Toma la muestra según la tabla AQL 2.5 del lote.'),
  ('PR-ACA-002', 1, 'buscar', 'Revisa medidas, costuras, manchas y etiquetas.'),
  ('PR-ACA-002', 2, 'regla', 'Mide los puntos críticos y compáralos con la ficha.'),
  ('PR-ACA-002', 3, 'alerta', 'Si superas los defectos permitidos, separa el lote y avisa a Calidad.'),
  ('PR-ACA-002', 4, 'check', 'Registra el resultado en la hoja de inspección.'),
  ('PR-COR-001', 0, 'info', 'Verifica orden, tela y número de capas en la ficha de corte.'),
  ('PR-COR-001', 1, 'prenda', 'Extiende la primera capa alineando el orillo con el borde de la mesa.'),
  ('PR-COR-001', 2, 'regla', 'Controla largo y tensión: la tela no debe estirarse.'),
  ('PR-COR-001', 3, 'prenda', 'Repite las capas según la ficha.'),
  ('PR-COR-001', 4, 'check', 'Coloca el marcador y registra el número de capas.'),
  ('PR-COR-002', 0, 'power', 'Desconecta la cortadora de la toma eléctrica.'),
  ('PR-COR-002', 1, 'escudo', 'Usa guante anticorte durante todo el procedimiento.'),
  ('PR-COR-002', 2, 'herramienta', 'Retira la placa frontal y afloja los tornillos de la cuchilla.'),
  ('PR-COR-002', 3, 'tijera', 'Coloca la cuchilla nueva con el bisel hacia afuera y ajusta.'),
  ('PR-COR-002', 4, 'check', 'Prueba en retazo antes de cortar producción.'),
  ('PR-COS-001', 0, 'power', 'Apaga la máquina y espera a que el motor se detenga por completo.'),
  ('PR-COS-001', 1, 'herramienta', 'Afloja el tornillo de la barra de aguja con el destornillador.'),
  ('PR-COS-001', 2, 'aguja', 'Retira la aguja usada sin forzar la barra.'),
  ('PR-COS-001', 3, 'aguja', 'Inserta la aguja nueva con la ranura larga hacia ti, hasta el tope.'),
  ('PR-COS-001', 4, 'herramienta', 'Ajusta el tornillo y gira el volante a mano una vuelta completa.'),
  ('PR-COS-001', 5, 'check', 'Cose una muestra en retazo y verifica la puntada antes de continuar.'),
  ('PR-COS-002', 0, 'power', 'Detén la máquina y levanta el prensatelas.'),
  ('PR-COS-002', 1, 'carrete', 'Verifica que cada hilo pase por sus guías y discos de tensión.'),
  ('PR-COS-002', 2, 'herramienta', 'Gira el regulador del looper afectado un cuarto de vuelta.'),
  ('PR-COS-002', 3, 'regla', 'Cose 10 cm de prueba y revisa la puntada por ambas caras.'),
  ('PR-COS-002', 4, 'check', 'Repite hasta que la puntada quede pareja y registra el ajuste.'),
  ('PR-COS-003', 0, 'power', 'Apaga la máquina y sube la aguja al punto más alto.'),
  ('PR-COS-003', 1, 'carrete', 'Coloca los conos en el portaconos siguiendo el diagrama de colores.'),
  ('PR-COS-003', 2, 'aguja', 'Enhebra primero el looper y luego las agujas, de izquierda a derecha.'),
  ('PR-COS-003', 3, 'herramienta', 'Usa la pinza enhebradora para pasar el hilo por cada aguja.'),
  ('PR-COS-003', 4, 'check', 'Cose una muestra y confirma que la cadeneta no se suelte.'),
  ('PR-EMP-001', 0, 'etiqueta', 'Verifica que la etiqueta de talla coincida con la prenda.'),
  ('PR-EMP-001', 1, 'prenda', 'Dobla la prenda con la plantilla del cliente.'),
  ('PR-EMP-001', 2, 'caja', 'Embolsa con el código de barras visible.'),
  ('PR-EMP-001', 3, 'check', 'Agrupa por talla y registra cantidades.'),
  ('PR-EMP-002', 0, 'caja', 'Arma la caja y sella el fondo con cinta en H.'),
  ('PR-EMP-002', 1, 'prenda', 'Coloca las bolsas según la distribución por talla.'),
  ('PR-EMP-002', 2, 'regla', 'Pesa la caja y verifica el rango permitido.'),
  ('PR-EMP-002', 3, 'etiqueta', 'Pega el rótulo con pedido, número de caja y destino.'),
  ('PR-EMP-002', 4, 'check', 'Escanea el rótulo para registrar la caja.'),
  ('PR-SST-001', 0, 'escudo', 'Avisa al personal del área que la máquina será intervenida.'),
  ('PR-SST-001', 1, 'power', 'Apaga la máquina y desconecta todas sus fuentes de energía.'),
  ('PR-SST-001', 2, 'etiqueta', 'Coloca tu candado y tarjeta personal en el punto de bloqueo.'),
  ('PR-SST-001', 3, 'buscar', 'Verifica energía cero intentando arrancar el equipo.'),
  ('PR-SST-001', 4, 'check', 'Al terminar, retira solo tu candado y avisa antes de energizar.'),
  ('PR-TEJ-001', 0, 'power', 'Detén la máquina con el botón de parada lenta.'),
  ('PR-TEJ-001', 1, 'carrete', 'Retira el cono vacío de la fileta.'),
  ('PR-TEJ-001', 2, 'carrete', 'Coloca un cono nuevo del mismo lote y título.'),
  ('PR-TEJ-001', 3, 'herramienta', 'Empalma con nudo de tejedor y pasa el hilo por el alimentador.'),
  ('PR-TEJ-001', 4, 'check', 'Reinicia a baja velocidad y revisa la tela durante una vuelta.'),
  ('PR-TEJ-002', 0, 'power', 'Detén la máquina y activa el bloqueo de seguridad.'),
  ('PR-TEJ-002', 1, 'buscar', 'Ubica la aguja rota siguiendo la carrera en la tela.'),
  ('PR-TEJ-002', 2, 'herramienta', 'Abre la leva de acceso y retira la aguja con la pinza.'),
  ('PR-TEJ-002', 3, 'aguja', 'Inserta una aguja del mismo calibre y cierra la leva.'),
  ('PR-TEJ-002', 4, 'check', 'Gira el cilindro a mano y confirma que la carrera desaparece.'),
  ('PR-TIN-001', 0, 'info', 'Verifica la receta y el lote en la orden de tintura.'),
  ('PR-TIN-001', 1, 'escudo', 'Usa guantes, lentes y mascarilla antes de manipular colorantes.'),
  ('PR-TIN-001', 2, 'regla', 'Pesa colorantes y auxiliares con la balanza calibrada.'),
  ('PR-TIN-001', 3, 'gota', 'Disuelve el colorante en agua a 40 °C y pásalo al tanque de dosificación.'),
  ('PR-TIN-001', 4, 'termometro', 'Programa la curva de temperatura indicada en la receta.'),
  ('PR-TIN-001', 5, 'check', 'Registra pesos, lote y hora de inicio.'),
  ('PR-TIN-002', 0, 'termometro', 'Confirma que la máquina esté por debajo de 50 °C.'),
  ('PR-TIN-002', 1, 'escudo', 'Verifica que la puerta esté despresurizada antes de abrir.'),
  ('PR-TIN-002', 2, 'prenda', 'Cose los extremos de la cuerda de tela para cerrar el circuito.'),
  ('PR-TIN-002', 3, 'herramienta', 'Carga la tela a velocidad baja, sin torsiones.'),
  ('PR-TIN-002', 4, 'check', 'Cierra la puerta, verifica los sellos y registra la carga.'),
  ('PR-TIN-003', 0, 'herramienta', 'Calibra el pHmetro con soluciones buffer 4 y 7.'),
  ('PR-TIN-003', 1, 'escudo', 'Toma la muestra con guantes y un vaso limpio.'),
  ('PR-TIN-003', 2, 'termometro', 'Espera a que la muestra baje a 25 °C.'),
  ('PR-TIN-003', 3, 'regla', 'Sumerge el electrodo y anota el valor estable.'),
  ('PR-TIN-003', 4, 'alerta', 'Si el pH está fuera de rango, avisa al supervisor. No corrijas sin autorización.');

INSERT INTO procedimiento_palabras (procedimiento_id, orden, palabra) VALUES
  ('PR-TIN-003', 3, 'acidez'),
  ('PR-COR-002', 3, 'afilar'),
  ('PR-COS-001', 0, 'aguja'),
  ('PR-TEJ-002', 0, 'aguja'),
  ('PR-TEJ-002', 3, 'agujero'),
  ('PR-TIN-003', 4, 'alcalinidad'),
  ('PR-ACA-002', 2, 'aql'),
  ('PR-EMP-002', 4, 'armado'),
  ('PR-ACA-001', 4, 'arruga'),
  ('PR-ACA-002', 5, 'auditoria'),
  ('PR-TIN-001', 0, 'baño'),
  ('PR-SST-001', 0, 'bloqueo'),
  ('PR-EMP-001', 3, 'bolsa'),
  ('PR-COS-003', 5, 'cadeneta'),
  ('PR-EMP-002', 0, 'caja'),
  ('PR-ACA-002', 1, 'calidad'),
  ('PR-COR-002', 4, 'cambio'),
  ('PR-COS-001', 1, 'cambio'),
  ('PR-TEJ-001', 3, 'cambio'),
  ('PR-SST-001', 5, 'candado'),
  ('PR-COR-001', 3, 'capas'),
  ('PR-TIN-002', 0, 'carga'),
  ('PR-TEJ-002', 4, 'carrera'),
  ('PR-TEJ-001', 2, 'circular'),
  ('PR-TEJ-002', 2, 'circular'),
  ('PR-COS-003', 3, 'collareta'),
  ('PR-TIN-001', 5, 'colorante'),
  ('PR-TEJ-001', 0, 'cono'),
  ('PR-COR-002', 1, 'cortadora'),
  ('PR-COR-002', 0, 'cuchilla'),
  ('PR-TIN-002', 4, 'cuerda'),
  ('PR-ACA-002', 4, 'defecto'),
  ('PR-TIN-002', 1, 'descarga'),
  ('PR-EMP-002', 5, 'despacho'),
  ('PR-EMP-001', 2, 'embolsado'),
  ('PR-TEJ-001', 5, 'empalme'),
  ('PR-SST-001', 3, 'energia'),
  ('PR-COS-003', 1, 'enhebrado'),
  ('PR-COS-003', 0, 'enhebrar'),
  ('PR-EMP-001', 0, 'etiqueta'),
  ('PR-EMP-001', 1, 'etiquetado'),
  ('PR-SST-001', 1, 'etiquetado'),
  ('PR-EMP-002', 3, 'exportacion'),
  ('PR-COR-001', 4, 'extender'),
  ('PR-TEJ-001', 4, 'fileta'),
  ('PR-COS-002', 1, 'hilo'),
  ('PR-COS-003', 4, 'hilo'),
  ('PR-TEJ-001', 1, 'hilo'),
  ('PR-ACA-002', 0, 'inspeccion'),
  ('PR-SST-001', 6, 'intervenir'),
  ('PR-TIN-002', 2, 'jet'),
  ('PR-COS-002', 5, 'looper'),
  ('PR-SST-001', 2, 'loto'),
  ('PR-COS-001', 4, 'maquina de coser'),
  ('PR-TIN-003', 2, 'medicion'),
  ('PR-TIN-003', 1, 'medir'),
  ('PR-COR-001', 2, 'mesa'),
  ('PR-ACA-002', 3, 'muestreo'),
  ('PR-COS-002', 3, 'overlock'),
  ('PR-TIN-003', 0, 'ph'),
  ('PR-TIN-003', 5, 'phmetro'),
  ('PR-ACA-001', 1, 'plancha'),
  ('PR-ACA-001', 0, 'planchado'),
  ('PR-TIN-001', 6, 'preparar'),
  ('PR-COS-001', 3, 'puntada'),
  ('PR-COS-002', 4, 'puntada floja'),
  ('PR-TIN-001', 3, 'reactivo'),
  ('PR-TIN-001', 4, 'receta'),
  ('PR-COS-001', 2, 'recta'),
  ('PR-COS-003', 2, 'recubridora'),
  ('PR-COS-002', 2, 'remalladora'),
  ('PR-TEJ-002', 1, 'rota'),
  ('PR-EMP-002', 2, 'rotulado'),
  ('PR-EMP-002', 1, 'rotulo'),
  ('PR-SST-001', 4, 'seguridad'),
  ('PR-EMP-001', 4, 'talla'),
  ('PR-COR-001', 1, 'tela'),
  ('PR-TIN-002', 3, 'tela'),
  ('PR-COR-001', 0, 'tendido'),
  ('PR-TIN-001', 1, 'teñido'),
  ('PR-COS-002', 0, 'tension'),
  ('PR-TIN-001', 2, 'tintura'),
  ('PR-ACA-001', 2, 'vapor'),
  ('PR-ACA-001', 3, 'vaporizado'),
  ('PR-COR-002', 2, 'vertical');

INSERT INTO procedimiento_historial (procedimiento_id, version, vigencia, estado, orden) VALUES
  ('PR-COS-001', '2.0', '2025-08-12', 'obsoleto', 0),
  ('PR-TIN-001', '2.3', '2025-11-02', 'obsoleto', 0);

INSERT INTO maquinas (id, nombre, tipo, area_id, ubicacion, orden) VALUES
  ('MQ-ACA-01', 'Plancha de vapor 1', 'Plancha con caldero', 'acabados', 'Acabados · mesa 1', 8),
  ('MQ-COR-01', 'Cortadora vertical 1', 'Cortadora de cuchilla vertical', 'corte', 'Mesa de corte 1', 4),
  ('MQ-COS-01', 'Recta 1', 'Máquina de costura recta', 'costura', 'Módulo 1 · puesto 1', 5),
  ('MQ-COS-04', 'Remalladora 4', 'Remalladora (overlock)', 'costura', 'Módulo 1 · puesto 4', 6),
  ('MQ-COS-07', 'Recubridora 2', 'Recubridora (collareta)', 'costura', 'Módulo 2 · puesto 7', 7),
  ('MQ-EMP-01', 'Mesa de empaque 1', 'Estación de embolsado', 'empaque', 'Empaque · estación 1', 9),
  ('MQ-TEJ-01', 'Circular 1 · jersey 30\"', 'Máquina circular', 'tejeduria', 'Nave A · línea 1', 0),
  ('MQ-TEJ-02', 'Circular 2 · rib 34\"', 'Máquina circular', 'tejeduria', 'Nave A · línea 2', 1),
  ('MQ-TIN-01', 'Jet 1 · 250 kg', 'Máquina de teñido jet', 'tintoreria', 'Nave B · tanque 1', 2),
  ('MQ-TIN-02', 'Jet 2 · 500 kg', 'Máquina de teñido jet', 'tintoreria', 'Nave B · tanque 2', 3);

INSERT INTO maquina_procedimiento (maquina_id, procedimiento_id, orden) VALUES
  ('MQ-ACA-01', 'PR-ACA-001', 0),
  ('MQ-COR-01', 'PR-COR-001', 1),
  ('MQ-COR-01', 'PR-COR-002', 0),
  ('MQ-COS-01', 'PR-COS-001', 0),
  ('MQ-COS-04', 'PR-COS-002', 0),
  ('MQ-COS-07', 'PR-COS-003', 0),
  ('MQ-EMP-01', 'PR-EMP-001', 0),
  ('MQ-EMP-01', 'PR-EMP-002', 1),
  ('MQ-TEJ-01', 'PR-TEJ-001', 0),
  ('MQ-TEJ-01', 'PR-TEJ-002', 1),
  ('MQ-TEJ-02', 'PR-TEJ-001', 0),
  ('MQ-TEJ-02', 'PR-TEJ-002', 1),
  ('MQ-TIN-01', 'PR-TIN-001', 1),
  ('MQ-TIN-01', 'PR-TIN-002', 0),
  ('MQ-TIN-01', 'PR-TIN-003', 2),
  ('MQ-TIN-02', 'PR-TIN-001', 1),
  ('MQ-TIN-02', 'PR-TIN-002', 0),
  ('MQ-TIN-02', 'PR-TIN-003', 2);

INSERT INTO pedidos (codigo, producto, cantidad, cliente, escenario_area_id, escenario_avance, escenario_dias, en_espera, motivo_espera, etapa_actual_id, avance_etapa, fecha_compromiso, ultima_actualizacion, orden) VALUES
  ('PD-24860', 'Polo piqué manga corta', 3200, 'Marca Alfa', 'costura', '62.00', 5, 0, NULL, 'costura', '62.00', '2026-12-20 04:59:00.000', '2026-12-14 19:45:20.284', 0),
  ('PD-24861', 'Camiseta jersey pima', 5000, 'Marca Beta', 'tintoreria', '40.00', 9, 0, NULL, 'tintoreria', '40.00', '2026-12-24 04:59:00.000', '2026-12-14 19:16:20.284', 1),
  ('PD-24862', 'Polo rib cuello V', 1800, 'Marca Gamma', 'corte', '75.00', 4, 0, NULL, 'corte', '75.00', '2026-12-19 04:59:00.000', '2026-12-14 18:47:20.284', 2),
  ('PD-24863', 'Sudadera french terry', 2400, 'Marca Alfa', 'costura', '20.00', 3, 0, NULL, 'costura', '20.00', '2026-12-18 04:59:00.000', '2026-12-14 19:38:20.284', 3),
  ('PD-24864', 'Camisa oxford', 1500, 'Marca Delta', 'tejeduria', '55.00', 12, 0, NULL, 'tejeduria', '55.00', '2026-12-27 04:59:00.000', '2026-12-14 19:09:20.284', 4),
  ('PD-24865', 'Polo jersey básico', 6000, 'Marca Beta', 'acabados', '30.00', 2, 0, NULL, 'acabados', '30.00', '2026-12-17 04:59:00.000', '2026-12-14 18:40:20.284', 5),
  ('PD-24866', 'Leggings algodón elastano', 2200, 'Marca Épsilon', 'tintoreria', '85.00', 4, 0, NULL, 'tintoreria', '85.00', '2026-12-19 04:59:00.000', '2026-12-14 19:31:20.284', 6),
  ('PD-24867', 'Body bebé pima', 4000, 'Marca Gamma', 'costura', '90.00', 6, 0, NULL, 'costura', '90.00', '2026-12-21 04:59:00.000', '2026-12-14 19:02:20.284', 7),
  ('PD-24868', 'Vestido jersey', 900, 'Marca Delta', 'empaque', '50.00', 1, 0, NULL, 'empaque', '50.00', '2026-12-16 04:59:00.000', '2026-12-14 18:33:20.284', 8),
  ('PD-24869', 'Polo manga larga', 2600, 'Marca Alfa', 'tejeduria', '10.00', 14, 0, NULL, 'tejeduria', '10.00', '2026-12-29 04:59:00.000', '2026-12-14 19:24:20.284', 9),
  ('PD-24870', 'Pijama interlock', 3100, 'Marca Gamma', 'corte', '20.00', 5, 1, 'Falta de entretela en almacén', 'corte', '20.00', '2026-12-20 04:59:00.000', '2026-12-14 18:55:20.284', 10),
  ('PD-24871', 'Polo piqué deportivo', 2800, 'Marca Épsilon', 'costura', '45.00', 7, 0, NULL, 'costura', '45.00', '2026-12-22 04:59:00.000', '2026-12-14 18:26:20.284', 11),
  ('PD-24872', 'Camiseta de tirantes', 1200, 'Marca Beta', NULL, '0.00', -2, 0, NULL, NULL, '0.00', '2026-12-13 04:59:00.000', '2026-12-14 19:17:20.284', 12),
  ('PD-24873', 'Short french terry', 1700, 'Marca Épsilon', 'acabados', '70.00', 3, 0, NULL, 'acabados', '70.00', '2026-12-18 04:59:00.000', '2026-12-14 18:48:20.284', 13);

INSERT INTO pedido_etapas (pedido_codigo, area_id, estado, inicio, fin) VALUES
  ('PD-24860', 'acabados', 'pendiente', NULL, NULL),
  ('PD-24860', 'corte', 'completado', '2026-12-12 21:09:58.684', '2026-12-14 01:57:58.684'),
  ('PD-24860', 'costura', 'en_curso', '2026-12-14 01:57:58.684', NULL),
  ('PD-24860', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24860', 'tejeduria', 'completado', '2026-12-10 11:33:58.684', '2026-12-11 16:21:58.684'),
  ('PD-24860', 'tintoreria', 'completado', '2026-12-11 16:21:58.684', '2026-12-12 21:09:58.684'),
  ('PD-24861', 'acabados', 'pendiente', NULL, NULL),
  ('PD-24861', 'corte', 'pendiente', NULL, NULL),
  ('PD-24861', 'costura', 'pendiente', NULL, NULL),
  ('PD-24861', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24861', 'tejeduria', 'completado', '2026-12-13 03:30:08.284', '2026-12-14 08:18:08.284'),
  ('PD-24861', 'tintoreria', 'en_curso', '2026-12-14 08:18:08.284', NULL),
  ('PD-24862', 'acabados', 'pendiente', NULL, NULL),
  ('PD-24862', 'corte', 'en_curso', '2026-12-13 22:13:20.284', NULL),
  ('PD-24862', 'costura', 'pendiente', NULL, NULL),
  ('PD-24862', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24862', 'tejeduria', 'completado', '2026-12-11 12:37:20.284', '2026-12-12 17:25:20.284'),
  ('PD-24862', 'tintoreria', 'completado', '2026-12-12 17:25:20.284', '2026-12-13 22:13:20.284'),
  ('PD-24863', 'acabados', 'pendiente', NULL, NULL),
  ('PD-24863', 'corte', 'completado', '2026-12-13 09:15:44.284', '2026-12-14 14:03:44.284'),
  ('PD-24863', 'costura', 'en_curso', '2026-12-14 14:03:44.284', NULL),
  ('PD-24863', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24863', 'tejeduria', 'completado', '2026-12-10 23:39:44.284', '2026-12-12 04:27:44.284'),
  ('PD-24863', 'tintoreria', 'completado', '2026-12-12 04:27:44.284', '2026-12-13 09:15:44.284'),
  ('PD-24864', 'acabados', 'pendiente', NULL, NULL),
  ('PD-24864', 'corte', 'pendiente', NULL, NULL),
  ('PD-24864', 'costura', 'pendiente', NULL, NULL),
  ('PD-24864', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24864', 'tejeduria', 'en_curso', '2026-12-14 03:58:56.284', NULL),
  ('PD-24864', 'tintoreria', 'pendiente', NULL, NULL),
  ('PD-24865', 'acabados', 'en_curso', '2026-12-14 11:10:56.284', NULL),
  ('PD-24865', 'corte', 'completado', '2026-12-12 01:34:56.284', '2026-12-13 06:22:56.284'),
  ('PD-24865', 'costura', 'completado', '2026-12-13 06:22:56.284', '2026-12-14 11:10:56.284'),
  ('PD-24865', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24865', 'tejeduria', 'completado', '2026-12-09 15:58:56.284', '2026-12-10 20:46:56.284'),
  ('PD-24865', 'tintoreria', 'completado', '2026-12-10 20:46:56.284', '2026-12-12 01:34:56.284'),
  ('PD-24866', 'acabados', 'pendiente', NULL, NULL),
  ('PD-24866', 'corte', 'pendiente', NULL, NULL),
  ('PD-24866', 'costura', 'pendiente', NULL, NULL),
  ('PD-24866', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24866', 'tejeduria', 'completado', '2026-12-12 14:32:32.284', '2026-12-13 19:20:32.284'),
  ('PD-24866', 'tintoreria', 'en_curso', '2026-12-13 19:20:32.284', NULL),
  ('PD-24867', 'acabados', 'pendiente', NULL, NULL),
  ('PD-24867', 'corte', 'completado', '2026-12-12 13:06:08.284', '2026-12-13 17:54:08.284'),
  ('PD-24867', 'costura', 'en_curso', '2026-12-13 17:54:08.284', NULL),
  ('PD-24867', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24867', 'tejeduria', 'completado', '2026-12-10 03:30:08.284', '2026-12-11 08:18:08.284'),
  ('PD-24867', 'tintoreria', 'completado', '2026-12-11 08:18:08.284', '2026-12-12 13:06:08.284'),
  ('PD-24868', 'acabados', 'completado', '2026-12-13 00:37:20.284', '2026-12-14 05:25:20.284'),
  ('PD-24868', 'corte', 'completado', '2026-12-10 15:01:20.284', '2026-12-11 19:49:20.284'),
  ('PD-24868', 'costura', 'completado', '2026-12-11 19:49:20.284', '2026-12-13 00:37:20.284'),
  ('PD-24868', 'empaque', 'en_curso', '2026-12-14 05:25:20.284', NULL),
  ('PD-24868', 'tejeduria', 'completado', '2026-12-08 05:25:20.284', '2026-12-09 10:13:20.284'),
  ('PD-24868', 'tintoreria', 'completado', '2026-12-09 10:13:20.284', '2026-12-10 15:01:20.284'),
  ('PD-24869', 'acabados', 'pendiente', NULL, NULL),
  ('PD-24869', 'corte', 'pendiente', NULL, NULL),
  ('PD-24869', 'costura', 'pendiente', NULL, NULL),
  ('PD-24869', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24869', 'tejeduria', 'en_curso', '2026-12-14 16:56:32.284', NULL),
  ('PD-24869', 'tintoreria', 'pendiente', NULL, NULL),
  ('PD-24870', 'acabados', 'pendiente', NULL, NULL),
  ('PD-24870', 'corte', 'en_espera', '2026-12-14 14:03:44.284', NULL),
  ('PD-24870', 'costura', 'pendiente', NULL, NULL),
  ('PD-24870', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24870', 'tejeduria', 'completado', '2026-12-12 04:27:44.284', '2026-12-13 09:15:44.284'),
  ('PD-24870', 'tintoreria', 'completado', '2026-12-13 09:15:44.284', '2026-12-14 14:03:44.284'),
  ('PD-24871', 'acabados', 'pendiente', NULL, NULL),
  ('PD-24871', 'corte', 'completado', '2026-12-13 02:03:44.284', '2026-12-14 06:51:44.284'),
  ('PD-24871', 'costura', 'en_curso', '2026-12-14 06:51:44.284', NULL),
  ('PD-24871', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24871', 'tejeduria', 'completado', '2026-12-10 16:27:44.284', '2026-12-11 21:15:44.284'),
  ('PD-24871', 'tintoreria', 'completado', '2026-12-11 21:15:44.284', '2026-12-13 02:03:44.284'),
  ('PD-24872', 'acabados', 'completado', '2026-12-11 22:13:20.284', '2026-12-13 03:01:20.284'),
  ('PD-24872', 'corte', 'completado', '2026-12-09 12:37:20.284', '2026-12-10 17:25:20.284'),
  ('PD-24872', 'costura', 'completado', '2026-12-10 17:25:20.284', '2026-12-11 22:13:20.284'),
  ('PD-24872', 'empaque', 'completado', '2026-12-13 03:01:20.284', '2026-12-14 07:49:20.284'),
  ('PD-24872', 'tejeduria', 'completado', '2026-12-07 03:01:20.284', '2026-12-08 07:49:20.284'),
  ('PD-24872', 'tintoreria', 'completado', '2026-12-08 07:49:20.284', '2026-12-09 12:37:20.284'),
  ('PD-24873', 'acabados', 'en_curso', '2026-12-13 23:39:44.284', NULL),
  ('PD-24873', 'corte', 'completado', '2026-12-11 14:03:44.284', '2026-12-12 18:51:44.284'),
  ('PD-24873', 'costura', 'completado', '2026-12-12 18:51:44.284', '2026-12-13 23:39:44.284'),
  ('PD-24873', 'empaque', 'pendiente', NULL, NULL),
  ('PD-24873', 'tejeduria', 'completado', '2026-12-09 04:27:44.284', '2026-12-10 09:15:44.284'),
  ('PD-24873', 'tintoreria', 'completado', '2026-12-10 09:15:44.284', '2026-12-11 14:03:44.284');

INSERT INTO intents (id, categoria, texto, palabras, para_todos, respuesta, tipo_incidencia_id, contacto_restringido, accion_tipo, accion_label, accion_valor, orden) VALUES
  ('emp_calidad', 'empresa', '¿Quién atiende un problema de calidad?', 'calidad defecto problema responsable analista mancha', 1, NULL, 'calidad', NULL, NULL, NULL, NULL, 1),
  ('emp_maquina', 'empresa', '¿A quién llamo si falla una máquina?', 'falla maquina averia mantenimiento contacto responsable tecnico parada', 1, NULL, 'maquina', NULL, NULL, NULL, NULL, 0),
  ('emp_prioridad', 'empresa', '¿Quién autoriza un cambio de prioridad?', 'autoriza cambiar prioridad urgente adelantar responsable', 1, NULL, NULL, NULL, NULL, NULL, NULL, 2),
  ('emp_seguridad', 'empresa', '¿Con quién consulto sobre seguridad?', 'seguridad salud accidente riesgo epp sst responsable contacto', 1, NULL, 'seguridad', NULL, NULL, NULL, NULL, 3),
  ('guia_instalar', 'guia', '¿Cómo instalo la app en mi celular?', 'instalar app aplicacion celular pantalla inicio', 1, 'Instala TRAMA para abrirlo como una app, sin barra del navegador.', NULL, NULL, 'instalar', 'Instalar ahora', NULL, 9),
  ('guia_pedido', 'guia', '¿Cómo consulto un pedido?', 'consultar pedido codigo buscar guia', 0, 'Consulta un pedido en dos pasos.', NULL, NULL, 'ruta', 'Abrir Pedidos', '#/pedidos', 8),
  ('guia_proc', 'guia', '¿Cómo busco un procedimiento?', 'buscar procedimiento instructivo guia uso', 1, 'Encuentra cualquier procedimiento de tu área en tres pasos.', NULL, NULL, 'ruta', 'Llévame ahí', '#/procedimientos', 7),
  ('guia_reportar', 'guia', '¿Cómo reporto un problema?', 'reportar problema incidencia reporte', 1, 'Reporta un problema en tres pasos; TRAMA solo avisa, no detiene máquinas.', NULL, NULL, 'ruta', 'Reportar ahora', '#/responsables?reportar=1', 10),
  ('ped_estado', 'pedidos', 'Ver estado de un pedido', 'estado pedido avance codigo etapa donde', 0, NULL, NULL, 'Planeamiento', NULL, NULL, NULL, 4),
  ('ped_hoy', 'pedidos', '¿Qué pedidos tengo hoy en mi área?', 'pedidos hoy area lista', 0, NULL, NULL, 'tu supervisor de área', NULL, NULL, NULL, 5),
  ('ped_retraso', 'pedidos', '¿Hay pedidos con retraso?', 'retraso atrasado riesgo demora pedidos', 0, NULL, NULL, 'Planeamiento', NULL, NULL, NULL, 6);

INSERT INTO intent_rol (intent_id, rol_id) VALUES
  ('guia_pedido', 'planeamiento'),
  ('guia_pedido', 'supervisor'),
  ('ped_estado', 'planeamiento'),
  ('ped_estado', 'supervisor'),
  ('ped_hoy', 'planeamiento'),
  ('ped_hoy', 'supervisor'),
  ('ped_retraso', 'planeamiento');

INSERT INTO intent_pasos (intent_id, orden, icono, texto) VALUES
  ('guia_instalar', 0, 'celular', 'Android (Chrome): menú del navegador, luego «Instalar aplicación».'),
  ('guia_instalar', 1, 'celular', 'iPhone (Safari): botón Compartir, luego «Añadir a pantalla de inicio».'),
  ('guia_instalar', 2, 'check', 'Abre TRAMA desde su icono, como cualquier app.'),
  ('guia_pedido', 0, 'carrete', 'Abre Pedidos en la barra de navegación.'),
  ('guia_pedido', 1, 'qr', 'Escribe o escanea el código, por ejemplo PD-24860.'),
  ('guia_proc', 0, 'buscar', 'Escribe tu pregunta en el buscador del inicio.'),
  ('guia_proc', 1, 'etiqueta', 'Toca el procedimiento sugerido.'),
  ('guia_proc', 2, 'check', 'Sigue los pasos y revisa la fuente y la versión.'),
  ('guia_reportar', 0, 'persona', 'Abre Responsables y elige el tipo de incidencia.'),
  ('guia_reportar', 1, 'alerta', 'Toca «Reportar incidencia» y describe lo ocurrido.'),
  ('guia_reportar', 2, 'check', 'TRAMA avisa al responsable (simulado) y te muestra el escalamiento.');

INSERT INTO sistema_config (clave, valor) VALUES
  ('asistente', 'true'),
  ('matriz_fecha', '2026-12-01'),
  ('matriz_version', '3'),
  ('simulacion', 'true');

COMMIT;
SET FOREIGN_KEY_CHECKS = 1;
