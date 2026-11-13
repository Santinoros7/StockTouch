// Definición de la API REST (separada de server.js para poder testearla)
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { all, get } from './db.js';
import { crearRouter } from './router.js';
import { seed } from './seedData.js';
import { HttpError, pedidoInvalido, noEncontrado } from './errores.js';
import { modoWhatsapp } from './services/whatsapp.js';
import {
  estadoInsumos, registrarCierre, registrarReposicion,
  procesarPedidosAutomaticos, listarPedidos, hoyLocal,
} from './services/stock.js';
import { consultarAsistenteIA, modoIA } from './services/ai.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PREGUNTA = 500;

/** El botón "Reiniciar demo" borra todo: se puede apagar con PERMITIR_RESET_DEMO=false */
export const resetDemoPermitido = () => process.env.PERMITIR_RESET_DEMO !== 'false';

/** Convierte un parámetro de la URL en id numérico, o 400 si no lo es. */
function idValido(valor, nombre) {
  const id = Number(valor);
  if (!Number.isInteger(id) || id <= 0) throw pedidoInvalido(`${nombre} inválido`);
  return id;
}

function localExistente(valor) {
  const localId = idValido(valor, 'Local');
  if (!get('SELECT id FROM locales WHERE id = ?', [localId])) throw noEncontrado('Local inexistente');
  return localId;
}

export function crearServidor() {
  const api = crearRouter({
    staticDir: path.resolve(__dirname, '../../frontend/dist'),
    corsOrigin: process.env.CORS_ORIGIN || null,
  });

  // Salud del servidor (lo usa el frontend para saber si hay conexión y qué está habilitado)
  api.get('/api/health', () => ({
    ok: true,
    hoy: hoyLocal(),
    whatsapp: modoWhatsapp(),
    ia: modoIA(),
    resetDemo: resetDemoPermitido(),
  }));

  api.get('/api/locales', () => all('SELECT * FROM locales ORDER BY id'));

  // Insumos + estado calculado (burn rate, autonomía, crítico/alerta/ok)
  api.get('/api/locales/:localId/insumos', ({ params }) => estadoInsumos(localExistente(params.localId)));

  // Cierre de turno: { fecha?, items: [{ insumoId, nivel }] }
  // Después de guardar, dispara los pedidos automáticos de los insumos críticos.
  api.post('/api/locales/:localId/cierres', async ({ params, body }) => {
    const localId = localExistente(params.localId);
    const fecha = FECHA_RE.test(body.fecha ?? '') ? body.fecha : hoyLocal();
    const cierreId = registrarCierre(localId, fecha, body.items);
    const pedidos = await procesarPedidosAutomaticos(localId);
    return { status: 201, data: { cierreId, fecha, pedidos, insumos: estadoInsumos(localId) } };
  });

  // "Llegó el pedido" → repone stock (por defecto, la cantidad que se le pide al proveedor)
  api.post('/api/insumos/:insumoId/reposiciones', ({ params, body }) => {
    const fecha = FECHA_RE.test(body.fecha ?? '') ? body.fecha : hoyLocal();
    const cantidad = body.cantidad !== undefined ? Number(body.cantidad) : undefined;
    const total = registrarReposicion(idValido(params.insumoId, 'Insumo'), fecha, cantidad);
    return { status: 201, data: { ok: true, cantidad: total } };
  });

  api.get('/api/locales/:localId/pedidos', ({ params }) => listarPedidos(localExistente(params.localId)));

  // Modo demo para el jurado: vuelve todo a los datos iniciales
  api.post('/api/demo/reset', () => {
    if (!resetDemoPermitido()) throw new HttpError(403, 'El reinicio de la demo está desactivado en este servidor');
    return { ok: true, localId: seed() };
  });

  // Asistente: recibe la pregunta y los números de caja; el stock en riesgo lo busca el servidor
  api.post('/api/ia/ayuda', async ({ body }) => {
    const localId = localExistente(body.localId ?? 1);
    const pregunta = typeof body.pregunta === 'string' ? body.pregunta.trim() : '';
    if (pregunta.length > MAX_PREGUNTA) throw pedidoInvalido(`La pregunta no puede superar ${MAX_PREGUNTA} caracteres`);
    const enRiesgo = estadoInsumos(localId).filter((i) => i.estado === 'critico' || i.estado === 'alerta');
    return consultarAsistenteIA({ pregunta, datosCaja: limpiarCaja(body.datosCaja), stockCritico: enRiesgo });
  });

  return http.createServer(api.handle);
}

/** Solo dejamos pasar números: nada de texto libre escondido en los datos de caja. */
function limpiarCaja(datos) {
  if (!datos || typeof datos !== 'object') return undefined;
  const limpio = {};
  for (const clave of ['esperado', 'real', 'gastos', 'diferencia']) {
    const n = Number(datos[clave]);
    if (datos[clave] !== undefined && Number.isFinite(n)) limpio[clave] = n;
  }
  return limpio.esperado !== undefined && limpio.real !== undefined ? limpio : undefined;
}
