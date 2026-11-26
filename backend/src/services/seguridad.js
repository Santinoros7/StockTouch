// Seguridad empresarial: rate limiting en memoria, firma HMAC-SHA1 de Twilio y audit log.
import crypto from 'node:crypto';
import { all, run } from '../db.js';
import { HttpError } from '../errores.js';

/**
 * Crea un limitador de tasa por clave (IP) con ventana deslizante en memoria.
 * Acotado a 2.000 entradas simultáneas para evitar consumo excesivo de RAM.
 */
export function crearRateLimiter({ max, ventanaMs, mensaje = 'Demasiados intentos, esperá un momento' }) {
  const registros = new Map();

  function verificar(clave) {
    const ahora = Date.now();
    const id = String(clave || 'desconocida');
    const actual = registros.get(id);

    if (!actual || ahora > actual.resetEn) {
      if (registros.size > 2000) {
        for (const [k, v] of registros) if (ahora > v.resetEn) registros.delete(k);
      }
      registros.set(id, { cuenta: 1, resetEn: ahora + ventanaMs });
      return;
    }

    actual.cuenta += 1;
    if (actual.cuenta > max) {
      const segundos = Math.max(1, Math.ceil((actual.resetEn - ahora) / 1000));
      const err = new HttpError(429, `${mensaje} (${segundos}s)`);
      err.retryAfter = segundos;
      throw err;
    }
  }

  function reiniciar(clave) {
    if (clave) registros.delete(String(clave));
    else registros.clear();
  }

  return { verificar, reiniciar };
}

/**
 * Valida la firma oficial X-Twilio-Signature (HMAC-SHA1 base64).
 * Especificación: concatenar URL completa + pares clave/valor ordenados alfabéticamente.
 */
export function calcularFirmaTwilio(urlCompleta, params = {}, authToken) {
  let cadena = urlCompleta;
  const claves = Object.keys(params).sort();
  for (const k of claves) cadena += k + String(params[k] ?? '');
  return crypto.createHmac('sha1', authToken).update(cadena, 'utf8').digest('base64');
}

export function verificarFirmaTwilio({ urlCompleta, params, firmaRecibida, authToken }) {
  if (!authToken || !firmaRecibida) return false;
  const esperada = Buffer.from(calcularFirmaTwilio(urlCompleta, params, authToken), 'utf8');
  const recibida = Buffer.from(String(firmaRecibida), 'utf8');
  return esperada.length === recibida.length && crypto.timingSafeEqual(esperada, recibida);
}

/* ---------- Registro de auditoría en SQLite ---------- */

export function registrarAuditoria({ localId = null, accion, detalle = '', ip = '' }) {
  try {
    run('INSERT INTO audit_log (local_id, accion, detalle, ip) VALUES (?, ?, ?, ?)', [
      localId,
      String(accion).slice(0, 60),
      String(detalle).slice(0, 240),
      String(ip).slice(0, 60),
    ]);
  } catch {
    /* nunca bloquear la operación principal por un fallo de log */
  }
}

export function listarAuditoria(localId, limite = 30) {
  return all(
    `SELECT * FROM audit_log
      WHERE local_id = ? OR local_id IS NULL
      ORDER BY id DESC LIMIT ?`,
    [localId, limite]
  );
}
