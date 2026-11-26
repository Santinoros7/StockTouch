// Autenticación multi-tienda (email + contraseña con scrypt) + PIN de encargado en mostrador.
import crypto from 'node:crypto';
import { get, run, transaction } from '../db.js';
import { HttpError, pedidoInvalido, noEncontrado } from '../errores.js';

const PIN_RE = /^\d{4,6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PIN_DEFECTO = '1234';
const DURACION_SESION_HORAS = 24;

export const authEstrictaActiva = () => process.env.AUTH_ESTRICTA === 'true';

export function hashSecreto(texto) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivado = crypto.scryptSync(String(texto), salt, 32).toString('hex');
  return `${salt}:${derivado}`;
}

export const hashPin = hashSecreto;

export function verificarHash(texto, guardado) {
  if (!guardado || !guardado.includes(':')) return false;
  const [salt, esperadoHex] = guardado.split(':');
  const derivado = crypto.scryptSync(String(texto), salt, 32);
  const esperado = Buffer.from(esperadoHex, 'hex');
  return derivado.length === esperado.length && crypto.timingSafeEqual(derivado, esperado);
}

export const verificarPinHash = verificarHash;

function crearTokenSesion({ tiendaId, localId = null, rol }) {
  run(`DELETE FROM sesiones WHERE expira_en <= datetime('now')`);
  const token = crypto.randomBytes(32).toString('hex');
  const expiraEn = new Date(Date.now() + DURACION_SESION_HORAS * 3600 * 1000)
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);

  run('INSERT INTO sesiones (token, tienda_id, local_id, rol, expira_en) VALUES (?, ?, ?, ?, ?)', [
    token, tiendaId ?? null, localId, rol, expiraEn,
  ]);
  return { token, expiraEn };
}

export function tiendaPublica(tienda) {
  if (!tienda) return null;
  return {
    id: tienda.id,
    nombreComercial: tienda.nombre_comercial,
    email: tienda.email,
    plan: tienda.plan,
    cuotaDiaria: tienda.cuota_diaria,
    creditosIA: tienda.creditos_ia,
    creadoEn: tienda.creado_en,
  };
}

/** Garantiza que siempre exista una tienda base si la DB viene migrada sin tabla tiendas poblada. */
export function asegurarTiendaPorDefecto() {
  let tienda = get('SELECT * FROM tiendas ORDER BY id LIMIT 1');
  if (!tienda) {
    const id = run(
      `INSERT INTO tiendas (nombre_comercial, email, password_hash, plan, cuota_diaria, creditos_ia)
       VALUES (?, ?, ?, 'starter', 5, 2)`,
      ['Café Al Paso S.R.L.', 'demo@stocktouch.app', hashSecreto('stocktouch123')]
    ).lastId;
    run('UPDATE locales SET tienda_id = ? WHERE tienda_id IS NULL', [id]);
    run('UPDATE proveedores SET tienda_id = ? WHERE tienda_id IS NULL', [id]);
    tienda = get('SELECT * FROM tiendas WHERE id = ?', [id]);
  }
  return tienda;
}

/* ---------- Registro e inicio de sesión por Tienda (Empresa cliente) ---------- */

export function registrarTienda({ nombreComercial, email, password, nombreLocal, direccion }) {
  const nombre = typeof nombreComercial === 'string' ? nombreComercial.trim() : '';
  const correo = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const pass = typeof password === 'string' ? password : '';

  if (nombre.length < 2 || nombre.length > 80) throw pedidoInvalido('El nombre comercial debe tener entre 2 y 80 caracteres');
  if (!EMAIL_RE.test(correo) || correo.length > 120) throw pedidoInvalido('Ingresá un email válido');
  if (pass.length < 8 || pass.length > 100) throw pedidoInvalido('La contraseña debe tener al menos 8 caracteres');

  if (get('SELECT id FROM tiendas WHERE email = ?', [correo])) {
    throw new HttpError(409, 'Ya existe una tienda registrada con ese email');
  }

  return transaction(() => {
    const tiendaId = run(
      `INSERT INTO tiendas (nombre_comercial, email, password_hash, plan, cuota_diaria, creditos_ia)
       VALUES (?, ?, ?, 'starter', 5, 3)`,
      [nombre, correo, hashSecreto(pass)]
    ).lastId;

    const sucursalNombre =
      typeof nombreLocal === 'string' && nombreLocal.trim() ? nombreLocal.trim().slice(0, 80) : `${nombre} · Principal`;
    const dir = typeof direccion === 'string' ? direccion.trim().slice(0, 120) : '';
    const localId = run(
      'INSERT INTO locales (tienda_id, nombre, direccion, pin_hash) VALUES (?, ?, ?, ?)',
      [tiendaId, sucursalNombre, dir, hashSecreto(PIN_DEFECTO)]
    ).lastId;

    const tienda = get('SELECT * FROM tiendas WHERE id = ?', [tiendaId]);
    const { token, expiraEn } = crearTokenSesion({ tiendaId, localId, rol: 'dueno' });
    return { token, expiraEn, rol: 'dueno', localId, tienda: tiendaPublica(tienda) };
  });
}

export function iniciarSesionTienda({ email, password }) {
  const correo = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const pass = typeof password === 'string' ? password : '';
  if (!EMAIL_RE.test(correo) || !pass) throw pedidoInvalido('Ingresá tu email y contraseña');

  const tienda = get('SELECT * FROM tiendas WHERE email = ?', [correo]);
  if (!tienda || !verificarHash(pass, tienda.password_hash)) {
    throw new HttpError(401, 'Email o contraseña incorrectos');
  }

  const primerLocal = get('SELECT id FROM locales WHERE tienda_id = ? ORDER BY id LIMIT 1', [tienda.id]);
  const { token, expiraEn } = crearTokenSesion({ tiendaId: tienda.id, localId: primerLocal?.id ?? null, rol: 'dueno' });
  return { token, expiraEn, rol: 'dueno', localId: primerLocal?.id ?? null, tienda: tiendaPublica(tienda) };
}

/* ---------- Inicio de sesión por PIN de encargado en mostrador ---------- */

export function iniciarSesionPin(localId, pin) {
  const local = get('SELECT id, tienda_id, nombre, pin_hash FROM locales WHERE id = ?', [localId]);
  if (!local) throw noEncontrado('Local inexistente');
  if (typeof pin !== 'string' || !PIN_RE.test(pin)) throw pedidoInvalido('El PIN debe tener entre 4 y 6 dígitos');

  let pinHash = local.pin_hash;
  if (!pinHash) {
    pinHash = hashSecreto(PIN_DEFECTO);
    run('UPDATE locales SET pin_hash = ? WHERE id = ?', [pinHash, localId]);
  }
  if (!verificarHash(pin, pinHash)) throw new HttpError(401, 'PIN incorrecto');

  const tiendaId = local.tienda_id ?? asegurarTiendaPorDefecto().id;
  const { token, expiraEn } = crearTokenSesion({ tiendaId, localId, rol: 'encargado' });
  const tienda = get('SELECT * FROM tiendas WHERE id = ?', [tiendaId]);
  return { token, localId, rol: 'encargado', expiraEn, tienda: tiendaPublica(tienda) };
}

export function validarToken(token) {
  if (!token) return null;
  const sesion = get(
    `SELECT token, tienda_id, local_id, rol, expira_en FROM sesiones WHERE token = ? AND expira_en > datetime('now')`,
    [token]
  );
  return sesion ?? null;
}

export function cerrarSesion(token) {
  if (token) run('DELETE FROM sesiones WHERE token = ?', [token]);
  return { ok: true };
}

export function cambiarPinLocal(localId, { pinActual, pinNuevo }) {
  const local = get('SELECT id, pin_hash FROM locales WHERE id = ?', [localId]);
  if (!local) throw noEncontrado('Local inexistente');
  if (typeof pinNuevo !== 'string' || !PIN_RE.test(pinNuevo)) {
    throw pedidoInvalido('El nuevo PIN debe tener entre 4 y 6 dígitos');
  }
  if (pinActual !== undefined) {
    const hashActual = local.pin_hash || hashSecreto(PIN_DEFECTO);
    if (!verificarHash(String(pinActual), hashActual)) {
      throw new HttpError(401, 'El PIN actual no coincide');
    }
  }
  run('UPDATE locales SET pin_hash = ? WHERE id = ?', [hashSecreto(pinNuevo), localId]);
  return { ok: true };
}

/** Exige sesión válida cuando AUTH_ESTRICTA=true (o si siempreExigir=true). */
export function exigirEncargado(sesion, siempreExigir = false) {
  if (!siempreExigir && !authEstrictaActiva()) return;
  if (!sesion) throw new HttpError(401, 'Necesitás iniciar sesión como tienda o encargado');
}

/** Resuelve la tienda activa: si hay sesión autenticada usa su tienda_id; si no, la tienda demo por defecto. */
export function resolverTiendaActiva(sesion) {
  if (sesion?.tienda_id) {
    const t = get('SELECT * FROM tiendas WHERE id = ?', [sesion.tienda_id]);
    if (t) return t;
  }
  return asegurarTiendaPorDefecto();
}

/** Aislamiento multi-tenant: si hay sesión con tienda_id, bloquea acceso a locales ajenos (403). */
export function verificarAccesoLocal(localId, sesion) {
  const local = get('SELECT id, tienda_id FROM locales WHERE id = ?', [localId]);
  if (!local) throw noEncontrado('Local inexistente');
  if (sesion?.tienda_id && local.tienda_id && local.tienda_id !== sesion.tienda_id) {
    throw new HttpError(403, 'No tenés permiso para acceder a esta sucursal');
  }
  return local;
}
