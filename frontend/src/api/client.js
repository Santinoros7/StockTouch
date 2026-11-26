// Cliente de la API con soporte de sesión Bearer, descargas CSV y detección de errores de red.
const BASE = import.meta.env.VITE_API_URL ?? '/api';
const CLAVE_TOKEN = 'stocktouch:token';

export class ErrorDeRed extends Error {}

export class ErrorDelServidor extends Error {
  constructor(mensaje, status, data = null) {
    super(mensaje);
    this.status = status;
    this.data = data;
  }
}

const STATUS_DE_RED = new Set([502, 503, 504]);

export function obtenerToken() {
  try {
    return localStorage.getItem(CLAVE_TOKEN) || null;
  } catch {
    return null;
  }
}

export function guardarToken(token) {
  try {
    if (token) localStorage.setItem(CLAVE_TOKEN, token);
    else localStorage.removeItem(CLAVE_TOKEN);
  } catch {
    /* noop */
  }
}

async function pedir(ruta, { method = 'GET', body, timeoutMs = 8000 } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  const token = obtenerToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(BASE + ruta, {
      method,
      headers: Object.keys(headers).length ? headers : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ErrorDeRed('Sin conexión con el servidor');
  }

  const esJson = res.headers.get('content-type')?.includes('application/json');
  const data = esJson ? await res.json().catch(() => null) : null;

  if (STATUS_DE_RED.has(res.status) || (res.status >= 500 && !esJson)) {
    throw new ErrorDeRed('El servidor no está disponible');
  }
  if (!res.ok) throw new ErrorDelServidor(data?.error || `Error ${res.status}`, res.status, data);
  return data;
}

async function descargarArchivo(ruta, nombreArchivo) {
  const headers = {};
  const token = obtenerToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(BASE + ruta, {
      headers,
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new ErrorDeRed('Sin conexión con el servidor');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ErrorDelServidor(data?.error || `Error ${res.status}`, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const descargarCsv = (localId, tipo = 'stock') =>
  descargarArchivo(
    `/locales/${localId}/export?tipo=${encodeURIComponent(tipo)}`,
    `stocktouch-${tipo}-${new Date().toLocaleDateString('en-CA')}.csv`
  );

const descargarBackup = () =>
  descargarArchivo('/backup', `stocktouch-backup-${new Date().toLocaleDateString('en-CA')}.json`);

export const api = {
  salud: () => pedir('/health', { timeoutMs: 3000 }),
  bootstrap: (localId) => pedir(localId ? `/bootstrap?localId=${encodeURIComponent(localId)}` : '/bootstrap'),
  registroTienda: (body) => pedir('/tiendas/registro', { method: 'POST', body }),
  loginTienda: (body) => pedir('/tiendas/login', { method: 'POST', body }),
  miTienda: () => pedir('/tiendas/me'),
  comprarBilling: (body) => pedir('/billing/comprar', { method: 'POST', body }),
  loginPin: (localId, pin) => pedir('/auth/login', { method: 'POST', body: { localId, pin } }),
  logout: () => pedir('/auth/logout', { method: 'POST' }),
  cambiarPin: (localId, body) => pedir(`/locales/${localId}/pin`, { method: 'PUT', body }),
  locales: () => pedir('/locales'),
  crearLocal: (body) => pedir('/locales', { method: 'POST', body }),
  actualizarLocal: (id, body) => pedir(`/locales/${id}`, { method: 'PUT', body }),
  insumos: (localId) => pedir(`/locales/${localId}/insumos`),
  resumen: (localId) => pedir(`/locales/${localId}/resumen`),
  cerrarTurno: (localId, cierre) => pedir(`/locales/${localId}/cierres`, { method: 'POST', body: cierre }),
  cierres: (localId) => pedir(`/locales/${localId}/cierres`),
  reponer: (insumoId, body = {}) => pedir(`/insumos/${insumoId}/reposiciones`, { method: 'POST', body }),
  pedidos: (localId) => pedir(`/locales/${localId}/pedidos`),
  pedirManual: (insumoId, body = {}) => pedir(`/insumos/${insumoId}/pedidos`, { method: 'POST', body }),
  reintentarPedido: (pedidoId) => pedir(`/pedidos/${pedidoId}/reintentar`, { method: 'POST' }),
  confirmarPedido: (pedidoId, respuesta) => pedir(`/pedidos/${pedidoId}/confirmar`, { method: 'POST', body: { respuesta } }),
  arqueos: (localId) => pedir(`/locales/${localId}/arqueos`),
  guardarArqueo: (localId, body) => pedir(`/locales/${localId}/arqueos`, { method: 'POST', body }),
  proveedores: () => pedir('/proveedores'),
  crearProveedor: (body) => pedir('/proveedores', { method: 'POST', body }),
  actualizarProveedor: (id, body) => pedir(`/proveedores/${id}`, { method: 'PUT', body }),
  eliminarProveedor: (id) => pedir(`/proveedores/${id}`, { method: 'DELETE' }),
  crearInsumo: (localId, body) => pedir(`/locales/${localId}/insumos`, { method: 'POST', body }),
  actualizarInsumo: (id, body) => pedir(`/insumos/${id}`, { method: 'PUT', body }),
  eliminarInsumo: (id) => pedir(`/insumos/${id}`, { method: 'DELETE' }),
  resetDemo: () => pedir('/demo/reset', { method: 'POST' }),
  ayudaIA: (body) => pedir('/ia/ayuda', { method: 'POST', body, timeoutMs: 20000 }),
  descargarCsv,
  descargarBackup,
};
