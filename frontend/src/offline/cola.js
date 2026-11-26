// =========================================================
//  Offline-first: si se corta el wifi al cerrar el turno,
//  el cierre se guarda en la tablet (localStorage) y se
//  envía solo cuando vuelve la conexión.
//
//  Si el servidor RECHAZA un cierre guardado (no es un problema
//  de red), no se borra en silencio: pasa a "rechazados" para
//  que el encargado lo vea y decida qué hacer.
// =========================================================
import { api, ErrorDeRed } from '../api/client.js';

const CLAVE_COLA = 'stocktouch:cola';
const CLAVE_REPOSICIONES = 'stocktouch:cola-reposiciones';
const CLAVE_RECHAZADOS = 'stocktouch:rechazados';
const CLAVE_CACHE = 'stocktouch:cache';

function leer(clave, porDefecto) {
  try {
    return JSON.parse(localStorage.getItem(clave)) ?? porDefecto;
  } catch {
    return porDefecto;
  }
}
function escribir(clave, valor) {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* almacenamiento lleno o bloqueado: seguimos igual */
  }
}

/* ---------- Cola de cierres y reposiciones pendientes ---------- */

export const colaPendiente = () => leer(CLAVE_COLA, []);
export const reposicionesPendientes = () => leer(CLAVE_REPOSICIONES, []);
export const totalPendientes = () => colaPendiente().length + reposicionesPendientes().length;
export const cierresRechazados = () => leer(CLAVE_RECHAZADOS, []);
export const descartarRechazados = () => escribir(CLAVE_RECHAZADOS, []);

export function encolarCierre(localId, cierre) {
  // Si ya había un cierre pendiente de ese día, el nuevo lo reemplaza (igual que en el servidor)
  const cola = colaPendiente().filter((c) => !(c.localId === localId && c.cierre.fecha === cierre.fecha));
  cola.push({ localId, cierre, guardadoEn: new Date().toISOString() });
  escribir(CLAVE_COLA, cola);
}

export function encolarReposicion(insumoId, { fecha, insumoNombre, cantidad } = {}) {
  // Evita duplicar la misma reposición pendiente para el mismo insumo
  const cola = reposicionesPendientes().filter((r) => r.insumoId !== insumoId);
  cola.push({ tipo: 'reposicion', insumoId, insumoNombre, fecha, cantidad, guardadoEn: new Date().toISOString() });
  escribir(CLAVE_REPOSICIONES, cola);
}

let sincronizando = null;

/**
 * Intenta mandar todo lo pendiente (cierres y reposiciones). Devuelve lo que se pudo enviar.
 * Si ya hay una sincronización en curso, devuelve esa misma (evita mandar dos veces lo mismo
 * cuando coinciden el evento "online" y el chequeo periódico).
 */
export function sincronizar() {
  sincronizando ??= enviarPendientes().finally(() => {
    sincronizando = null;
  });
  return sincronizando;
}

async function enviarPendientes() {
  const enviados = [];
  for (const item of colaPendiente()) {
    try {
      enviados.push(await api.cerrarTurno(item.localId, item.cierre));
    } catch (err) {
      if (err instanceof ErrorDeRed) return enviados; // sigue sin conexión: lo intentamos más tarde
      escribir(CLAVE_RECHAZADOS, [...cierresRechazados(), { ...item, motivo: err.message }]);
    }
    // Lo sacamos de la cola recién cuando se resolvió (enviado o rechazado)
    escribir(CLAVE_COLA, colaPendiente().filter((c) => c.guardadoEn !== item.guardadoEn));
  }

  for (const repo of reposicionesPendientes()) {
    try {
      const body = {};
      if (repo.fecha) body.fecha = repo.fecha;
      if (repo.cantidad !== undefined) body.cantidad = repo.cantidad;
      enviados.push(await api.reponer(repo.insumoId, body));
    } catch (err) {
      if (err instanceof ErrorDeRed) return enviados;
      escribir(CLAVE_RECHAZADOS, [...cierresRechazados(), { ...repo, motivo: err.message }]);
    }
    escribir(CLAVE_REPOSICIONES, reposicionesPendientes().filter((r) => r.guardadoEn !== repo.guardadoEn));
  }

  return enviados;
}

/* ---------- Cache de la última lectura (para abrir sin internet) ---------- */

export const leerCache = () => leer(CLAVE_CACHE, null);
export const guardarCache = (datos) => escribir(CLAVE_CACHE, datos);
