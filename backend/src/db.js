// Capa de base de datos: SQLite nativo de Node (node:sqlite), sin dependencias externas.
// Incluye cache de prepared statements y migración automática segura para bases existentes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let db = null;
let stmtCache = new Map();

function preparar(sql) {
  let stmt = stmtCache.get(sql);
  if (!stmt) {
    stmt = db.prepare(sql);
    if (stmtCache.size > 250) stmtCache.clear();
    stmtCache.set(sql, stmt);
  }
  return stmt;
}

function columnasDe(tabla) {
  return new Set(db.prepare(`PRAGMA table_info(${tabla})`).all().map((c) => c.name));
}

function migrarSiHaceFalta() {
  const colsLocales = columnasDe('locales');
  if (!colsLocales.has('direccion')) db.exec("ALTER TABLE locales ADD COLUMN direccion TEXT NOT NULL DEFAULT ''");
  if (!colsLocales.has('pin_hash')) db.exec('ALTER TABLE locales ADD COLUMN pin_hash TEXT');
  if (!colsLocales.has('tienda_id')) db.exec('ALTER TABLE locales ADD COLUMN tienda_id INTEGER REFERENCES tiendas(id) ON DELETE CASCADE');
  db.exec('CREATE INDEX IF NOT EXISTS idx_locales_tienda ON locales (tienda_id)');

  const colsProv = columnasDe('proveedores');
  if (!colsProv.has('tienda_id')) db.exec('ALTER TABLE proveedores ADD COLUMN tienda_id INTEGER REFERENCES tiendas(id) ON DELETE CASCADE');
  db.exec('CREATE INDEX IF NOT EXISTS idx_proveedores_tienda ON proveedores (tienda_id)');

  const colsSesiones = columnasDe('sesiones');
  if (!colsSesiones.has('tienda_id')) db.exec('ALTER TABLE sesiones ADD COLUMN tienda_id INTEGER REFERENCES tiendas(id) ON DELETE CASCADE');

  const colsInsumos = columnasDe('insumos');
  if (!colsInsumos.has('costo_unitario')) db.exec('ALTER TABLE insumos ADD COLUMN costo_unitario REAL NOT NULL DEFAULT 0');

  const colsPedidos = columnasDe('pedidos');
  if (!colsPedidos.has('respuesta_proveedor')) db.exec('ALTER TABLE pedidos ADD COLUMN respuesta_proveedor TEXT');
  if (!colsPedidos.has('costo_estimado')) db.exec('ALTER TABLE pedidos ADD COLUMN costo_estimado REAL NOT NULL DEFAULT 0');

  const colsCierres = columnasDe('cierres');
  if (!colsCierres.has('turno')) {
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE cierres_nueva (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          local_id      INTEGER NOT NULL REFERENCES locales(id) ON DELETE CASCADE,
          fecha         TEXT NOT NULL,
          turno         TEXT NOT NULL DEFAULT 'noche',
          responsable   TEXT NOT NULL DEFAULT '',
          creado_en     TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (local_id, fecha, turno)
        );
        INSERT INTO cierres_nueva (id, local_id, fecha, turno, responsable, creado_en)
        SELECT id, local_id, fecha, 'noche', '', creado_en FROM cierres;
        DROP TABLE cierres;
        ALTER TABLE cierres_nueva RENAME TO cierres;
      `);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
    }
  }
}

export function initDb({ inMemory = false } = {}) {
  let destino = ':memory:';
  if (!inMemory) {
    destino = path.resolve(__dirname, '..', process.env.DB_PATH || './data/stocktouch.sqlite');
    fs.mkdirSync(path.dirname(destino), { recursive: true });
  }
  db = new DatabaseSync(destino);
  stmtCache = new Map();
  if (!inMemory) db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  migrarSiHaceFalta();
  return db;
}

/** SELECT → array de objetos */
export function all(sql, params = []) {
  return preparar(sql).all(...params);
}

/** SELECT → primer objeto o null */
export function get(sql, params = []) {
  return preparar(sql).get(...params) ?? null;
}

/** INSERT/UPDATE/DELETE → { lastId, changes } */
export function run(sql, params = []) {
  const r = preparar(sql).run(...params);
  return { lastId: Number(r.lastInsertRowid), changes: Number(r.changes) };
}

/** Ejecuta varias operaciones juntas: si una falla, no se guarda ninguna. */
export function transaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function resetDb() {
  db.exec(`
    DELETE FROM audit_log; DELETE FROM sesiones; DELETE FROM compras_ia; DELETE FROM ia_uso_diario;
    DELETE FROM arqueos_caja; DELETE FROM pedidos; DELETE FROM registros_stock; DELETE FROM cierres;
    DELETE FROM insumos; DELETE FROM proveedores; DELETE FROM locales; DELETE FROM tiendas;
    DELETE FROM sqlite_sequence;
  `);
}
