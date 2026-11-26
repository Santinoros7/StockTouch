-- =========================================================
--  StockTouch · Esquema relacional SaaS Multi-tienda (SQLite)
-- =========================================================
--  tiendas ──< locales ──< insumos >── proveedores
--     │           │           ├──< registros_stock >── cierres
--     │           │           └──< pedidos
--     │           └──< arqueos_caja
--     ├──< ia_uso_diario
--     ├──< compras_ia
--     └──< sesiones
-- =========================================================

PRAGMA foreign_keys = ON;

-- Cuenta comercial / empresa cliente (cada comprador de StockTouch)
CREATE TABLE IF NOT EXISTS tiendas (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre_comercial  TEXT NOT NULL,
  email             TEXT NOT NULL UNIQUE,
  password_hash     TEXT NOT NULL,
  plan              TEXT NOT NULL DEFAULT 'starter', -- 'starter' | 'pro' | 'empresa'
  cuota_diaria      INTEGER NOT NULL DEFAULT 5,
  creditos_ia       INTEGER NOT NULL DEFAULT 0,
  creado_en         TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Local / sucursal gastronómica perteneciente a una tienda
CREATE TABLE IF NOT EXISTS locales (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  tienda_id   INTEGER REFERENCES tiendas(id) ON DELETE CASCADE,
  nombre      TEXT NOT NULL,
  direccion   TEXT NOT NULL DEFAULT '',
  pin_hash    TEXT,
  creado_en   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Proveedores a los que se les pide por WhatsApp (aislados por tienda)
CREATE TABLE IF NOT EXISTS proveedores (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  tienda_id     INTEGER REFERENCES tiendas(id) ON DELETE CASCADE,
  nombre        TEXT NOT NULL,
  whatsapp      TEXT NOT NULL,              -- formato internacional: +5491112345678
  dias_entrega  INTEGER NOT NULL DEFAULT 1  -- cuántos días tarda en llegar un pedido
);

-- Insumos que se controlan al cierre (vasos, leche, café...)
CREATE TABLE IF NOT EXISTS insumos (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  local_id          INTEGER NOT NULL REFERENCES locales(id) ON DELETE CASCADE,
  proveedor_id      INTEGER REFERENCES proveedores(id) ON DELETE SET NULL,
  nombre            TEXT NOT NULL,
  icono             TEXT NOT NULL,
  unidad            TEXT NOT NULL,
  capacidad         REAL NOT NULL,
  cantidad_pedido   REAL NOT NULL,
  costo_unitario    REAL NOT NULL DEFAULT 0,
  margen_dias       INTEGER NOT NULL DEFAULT 1,
  orden             INTEGER NOT NULL DEFAULT 0
);

-- Un cierre de turno (soporta múltiples turnos por día: mañana, tarde, noche)
CREATE TABLE IF NOT EXISTS cierres (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  local_id      INTEGER NOT NULL REFERENCES locales(id) ON DELETE CASCADE,
  fecha         TEXT NOT NULL,
  turno         TEXT NOT NULL DEFAULT 'noche',
  responsable   TEXT NOT NULL DEFAULT '',
  creado_en     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (local_id, fecha, turno)
);

-- Cada lectura de stock: cierre o reposición
CREATE TABLE IF NOT EXISTS registros_stock (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  insumo_id   INTEGER NOT NULL REFERENCES insumos(id) ON DELETE CASCADE,
  cierre_id   INTEGER REFERENCES cierres(id) ON DELETE CASCADE,
  tipo        TEXT NOT NULL CHECK (tipo IN ('cierre', 'reposicion')),
  fecha       TEXT NOT NULL,
  nivel       INTEGER,
  cantidad    REAL NOT NULL,
  creado_en   TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Pedidos automáticos o manuales enviados al proveedor
CREATE TABLE IF NOT EXISTS pedidos (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  insumo_id             INTEGER NOT NULL REFERENCES insumos(id) ON DELETE CASCADE,
  proveedor_id          INTEGER REFERENCES proveedores(id) ON DELETE SET NULL,
  mensaje               TEXT NOT NULL,
  canal                 TEXT NOT NULL,
  estado                TEXT NOT NULL,
  detalle               TEXT,
  respuesta_proveedor   TEXT,
  costo_estimado        REAL NOT NULL DEFAULT 0,
  creado_en             TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Historial persistente de arqueos de caja por local y turno
CREATE TABLE IF NOT EXISTS arqueos_caja (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  local_id          INTEGER NOT NULL REFERENCES locales(id) ON DELETE CASCADE,
  fecha             TEXT NOT NULL,
  turno             TEXT NOT NULL DEFAULT 'noche',
  fondo_inicial     REAL NOT NULL DEFAULT 0,
  ventas_efectivo   REAL NOT NULL DEFAULT 0,
  gastos_caja       REAL NOT NULL DEFAULT 0,
  esperado          REAL NOT NULL,
  real              REAL NOT NULL,
  diferencia        REAL NOT NULL,
  notas             TEXT NOT NULL DEFAULT '',
  creado_en         TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Consumo diario de preguntas IA por tienda
CREATE TABLE IF NOT EXISTS ia_uso_diario (
  tienda_id   INTEGER NOT NULL REFERENCES tiendas(id) ON DELETE CASCADE,
  fecha       TEXT NOT NULL,
  usadas      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (tienda_id, fecha)
);

-- Historial de compras de packs de preguntas IA y upgrades de plan
CREATE TABLE IF NOT EXISTS compras_ia (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  tienda_id     INTEGER NOT NULL REFERENCES tiendas(id) ON DELETE CASCADE,
  tipo          TEXT NOT NULL,      -- 'pack' | 'plan'
  item_id       TEXT NOT NULL,
  descripcion   TEXT NOT NULL,
  creditos      INTEGER NOT NULL DEFAULT 0,
  monto_ars     REAL NOT NULL,
  metodo        TEXT NOT NULL DEFAULT 'demo_checkout',
  estado        TEXT NOT NULL DEFAULT 'aprobado',
  creado_en     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Sesiones autenticadas (cuenta de tienda o PIN de encargado)
CREATE TABLE IF NOT EXISTS sesiones (
  token       TEXT PRIMARY KEY,
  tienda_id   INTEGER REFERENCES tiendas(id) ON DELETE CASCADE,
  local_id    INTEGER REFERENCES locales(id) ON DELETE CASCADE,
  rol         TEXT NOT NULL DEFAULT 'encargado', -- 'dueno' | 'encargado'
  creado_en   TEXT NOT NULL DEFAULT (datetime('now')),
  expira_en   TEXT NOT NULL
);

-- Registro de auditoría empresarial
CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  local_id    INTEGER,
  accion      TEXT NOT NULL,
  detalle     TEXT NOT NULL DEFAULT '',
  ip          TEXT NOT NULL DEFAULT '',
  creado_en   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_registros_insumo_fecha ON registros_stock (insumo_id, fecha);
CREATE INDEX IF NOT EXISTS idx_pedidos_insumo ON pedidos (insumo_id, creado_en);
CREATE INDEX IF NOT EXISTS idx_arqueos_local_fecha ON arqueos_caja (local_id, fecha);
CREATE INDEX IF NOT EXISTS idx_compras_tienda ON compras_ia (tienda_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_fecha ON audit_log (id DESC);
