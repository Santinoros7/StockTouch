// Cliente de la API. En desarrollo, Vite redirige /api → http://localhost:3001
const BASE = import.meta.env.VITE_API_URL ?? '/api';

/** No se pudo hablar con el servidor (sin wifi, servidor apagado, timeout). Se reintenta más tarde. */
export class ErrorDeRed extends Error {}

/** El servidor respondió, pero rechazó el pedido. Reintentar no sirve. */
export class ErrorDelServidor extends Error {
  constructor(mensaje, status) {
    super(mensaje);
    this.status = status;
  }
}

// Respuestas que en realidad significan "no llegué al backend" (proxy de Vite, gateway, etc.)
const STATUS_DE_RED = new Set([502, 503, 504]);

async function pedir(ruta, { method = 'GET', body, timeoutMs = 8000 } = {}) {
  let res;
  try {
    res = await fetch(BASE + ruta, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ErrorDeRed('Sin conexión con el servidor');
  }

  const esJson = res.headers.get('content-type')?.includes('application/json');
  const data = esJson ? await res.json().catch(() => null) : null;

  // Un 5xx que no es JSON de nuestra API viene de un intermediario (ej: el proxy de Vite
  // cuando el backend está apagado): lo tratamos como falta de conexión.
  if (STATUS_DE_RED.has(res.status) || (res.status >= 500 && !esJson)) {
    throw new ErrorDeRed('El servidor no está disponible');
  }
  if (!res.ok) throw new ErrorDelServidor(data?.error || `Error ${res.status}`, res.status);
  return data;
}

export const api = {
  salud: () => pedir('/health', { timeoutMs: 3000 }),
  locales: () => pedir('/locales'),
  insumos: (localId) => pedir(`/locales/${localId}/insumos`),
  cerrarTurno: (localId, cierre) => pedir(`/locales/${localId}/cierres`, { method: 'POST', body: cierre }),
  reponer: (insumoId, body = {}) => pedir(`/insumos/${insumoId}/reposiciones`, { method: 'POST', body }),
  pedidos: (localId) => pedir(`/locales/${localId}/pedidos`),
  resetDemo: () => pedir('/demo/reset', { method: 'POST' }),
  ayudaIA: (body) => pedir('/ia/ayuda', { method: 'POST', body, timeoutMs: 20000 }),
};
