// Definición de la API REST SaaS Multi-tienda (segura, monetizable y sin dependencias externas)
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get } from './db.js';
import { crearRouter } from './router.js';
import { seed } from './seedData.js';
import { HttpError, pedidoInvalido } from './errores.js';
import { modoWhatsapp } from './services/whatsapp.js';
import {
  estadoInsumos, registrarCierre, registrarReposicion,
  procesarPedidosAutomaticos, listarPedidos, crearPedidoManual,
  reintentarPedido, confirmarPedido, procesarWebhookWhatsapp,
  listarCierres, registrarArqueo, listarArqueos,
  resumenEjecutivo, calcularResumenDesdeDatos, generarBackupCompleto,
  exportarCSV, hoyLocal,
} from './services/stock.js';
import {
  listarLocales, crearLocal, actualizarLocal,
  listarProveedores, crearProveedor, actualizarProveedor, eliminarProveedor,
  crearInsumo, actualizarInsumo, eliminarInsumo,
} from './services/catalogo.js';
import {
  registrarTienda, iniciarSesionTienda, iniciarSesionPin, validarToken,
  cerrarSesion, cambiarPinLocal, exigirEncargado, authEstrictaActiva,
  resolverTiendaActiva, verificarAccesoLocal, tiendaPublica,
} from './services/auth.js';
import {
  catalogoComercial, estadoCuotaIA, consumirConsultaIA,
  reembolsarConsultaIA, procesarCompra, listarCompras,
} from './services/monetizacion.js';
import {
  crearRateLimiter, verificarFirmaTwilio, registrarAuditoria, listarAuditoria,
} from './services/seguridad.js';
import { consultarAsistenteIA, modoIA } from './services/ai.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PREGUNTA = 500;

export const resetDemoPermitido = () => process.env.PERMITIR_RESET_DEMO !== 'false';

function idValido(valor, nombre) {
  const id = Number(valor);
  if (!Number.isInteger(id) || id <= 0) throw pedidoInvalido(`${nombre} inválido`);
  return id;
}

function localAccesible(valor, sesion) {
  const localId = idValido(valor, 'Local');
  verificarAccesoLocal(localId, sesion);
  return localId;
}

export function crearServidor() {
  const api = crearRouter({
    staticDir: path.resolve(__dirname, '../../frontend/dist'),
    corsOrigin: process.env.CORS_ORIGIN || null,
  });

  const limitadorLogin = crearRateLimiter({
    max: Number(process.env.RATE_LIMIT_LOGIN) || 8,
    ventanaMs: 5 * 60 * 1000,
    mensaje: 'Demasiados intentos de acceso, esperá antes de reintentar',
  });
  const limitadorRegistro = crearRateLimiter({
    max: Number(process.env.RATE_LIMIT_REGISTRO) || 5,
    ventanaMs: 15 * 60 * 1000,
    mensaje: 'Demasiados registros desde esta red, intentá más tarde',
  });
  const limitadorIA = crearRateLimiter({
    max: Number(process.env.RATE_LIMIT_IA) || 30,
    ventanaMs: 5 * 60 * 1000,
    mensaje: 'Límite temporal de consultas al asistente alcanzado',
  });

  const saludServidor = () => ({
    ok: true,
    hoy: hoyLocal(),
    whatsapp: modoWhatsapp(),
    ia: modoIA(),
    resetDemo: resetDemoPermitido(),
    authEstricta: authEstrictaActiva(),
  });

  api.get('/api/health', () => saludServidor());

  // Bootstrap unificado multi-tienda: devuelve todo en 1 solo round-trip HTTP (con gzip)
  api.get('/api/bootstrap', ({ query, token }) => {
    const salud = saludServidor();
    const sesion = validarToken(token);
    const tienda = resolverTiendaActiva(sesion);
    const locales = listarLocales(tienda.id);
    const cuotaIA = estadoCuotaIA(tienda.id, salud.hoy);
    const compras = listarCompras(tienda.id, 15);

    if (locales.length === 0) {
      return {
        salud,
        autenticado: Boolean(sesion),
        rol: sesion?.rol ?? null,
        tienda: tiendaPublica(tienda),
        cuotaIA,
        catalogoBilling: catalogoComercial(),
        compras,
        locales: [],
        local: null,
        insumos: [],
        resumen: null,
        pedidos: [],
        proveedores: listarProveedores(tienda.id),
        cierres: [],
        arqueos: [],
        auditoria: [],
      };
    }

    const pedidoId = query.localId ? Number(query.localId) : null;
    const local = locales.find((l) => l.id === pedidoId) ?? locales[0];
    const hoy = salud.hoy;
    const insumos = estadoInsumos(local.id, hoy);
    const pedidos = listarPedidos(local.id, 50);
    const arqueos = listarArqueos(local.id, 15);
    const resumen = calcularResumenDesdeDatos({ insumos, pedidos, arqueos });

    return {
      salud,
      autenticado: Boolean(sesion),
      rol: sesion?.rol ?? null,
      tienda: tiendaPublica(tienda),
      cuotaIA,
      catalogoBilling: catalogoComercial(),
      compras,
      locales,
      local,
      insumos,
      resumen,
      pedidos,
      proveedores: listarProveedores(tienda.id),
      cierres: listarCierres(local.id, 20),
      arqueos,
      auditoria: listarAuditoria(local.id, 25),
    };
  });

  /* ---------- Cuentas comerciales por Tienda (Registro y Login) ---------- */
  api.post('/api/tiendas/registro', ({ body, ip }) => {
    limitadorRegistro.verificar(ip);
    const res = registrarTienda(body);
    registrarAuditoria({ localId: res.localId, accion: 'tienda.registro', detalle: res.tienda.nombreComercial, ip });
    return { status: 201, data: res };
  });

  api.post('/api/tiendas/login', ({ body, ip }) => {
    limitadorLogin.verificar(ip);
    try {
      const res = iniciarSesionTienda(body);
      limitadorLogin.reiniciar(ip);
      registrarAuditoria({ localId: res.localId, accion: 'tienda.login', detalle: res.tienda.email, ip });
      return res;
    } catch (err) {
      registrarAuditoria({ accion: 'tienda.login_fallido', detalle: String(body.email || '').slice(0, 60), ip });
      throw err;
    }
  });

  api.get('/api/tiendas/me', ({ token }) => {
    const sesion = validarToken(token);
    const tienda = resolverTiendaActiva(sesion);
    return {
      autenticado: Boolean(sesion),
      rol: sesion?.rol ?? null,
      tienda: tiendaPublica(tienda),
      cuotaIA: estadoCuotaIA(tienda.id, hoyLocal()),
      compras: listarCompras(tienda.id, 20),
    };
  });

  /* ---------- Monetización: Catálogo de Planes, Packs de Preguntas IA y Compras ---------- */
  api.get('/api/billing/catalogo', () => catalogoComercial());

  api.get('/api/billing/compras', ({ token }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const tienda = resolverTiendaActiva(sesion);
    return { cuotaIA: estadoCuotaIA(tienda.id, hoyLocal()), compras: listarCompras(tienda.id, 30) };
  });

  api.post('/api/billing/comprar', ({ body, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const tienda = resolverTiendaActiva(sesion);
    const res = procesarCompra(tienda.id, body, hoyLocal());
    registrarAuditoria({
      localId: sesion?.local_id ?? null,
      accion: 'billing.compra',
      detalle: `${res.compra.descripcion} ($${res.compra.monto_ars})`,
      ip,
    });
    return { status: 201, data: res };
  });

  /* ---------- Autenticación por PIN de encargado en mostrador ---------- */
  api.post('/api/auth/login', ({ body, ip }) => {
    limitadorLogin.verificar(ip);
    const localId = localAccesible(body.localId ?? 1, null);
    try {
      const sesion = iniciarSesionPin(localId, String(body.pin ?? ''));
      limitadorLogin.reiniciar(ip);
      registrarAuditoria({ localId, accion: 'auth.login', detalle: 'Acceso encargado desbloqueado', ip });
      return sesion;
    } catch (err) {
      registrarAuditoria({ localId, accion: 'auth.fallido', detalle: 'Intento de PIN incorrecto', ip });
      throw err;
    }
  });

  api.post('/api/auth/logout', ({ token, ip }) => {
    const sesion = validarToken(token);
    if (sesion) registrarAuditoria({ localId: sesion.local_id, accion: 'auth.logout', detalle: 'Sesión cerrada', ip });
    return cerrarSesion(token);
  });

  api.get('/api/auth/estado', ({ token }) => {
    const sesion = validarToken(token);
    return {
      autenticado: Boolean(sesion),
      authEstricta: authEstrictaActiva(),
      tiendaId: sesion?.tienda_id ?? null,
      localId: sesion?.local_id ?? null,
      rol: sesion?.rol ?? null,
    };
  });

  api.put('/api/locales/:localId/pin', ({ params, body, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const localId = localAccesible(params.localId, sesion);
    const res = cambiarPinLocal(localId, {
      pinActual: body.pinActual,
      pinNuevo: String(body.pinNuevo ?? ''),
    });
    registrarAuditoria({ localId, accion: 'auth.pin', detalle: 'PIN de encargado actualizado', ip });
    return res;
  });

  /* ---------- Sucursales ---------- */
  api.get('/api/locales', ({ token }) => {
    const sesion = validarToken(token);
    return listarLocales(sesion?.tienda_id ?? null);
  });

  api.post('/api/locales', ({ body, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const tienda = resolverTiendaActiva(sesion);
    const creado = crearLocal(body, tienda.id);
    registrarAuditoria({ localId: creado.id, accion: 'local.crear', detalle: creado.nombre, ip });
    return { status: 201, data: creado };
  });

  api.put('/api/locales/:localId', ({ params, body, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const localId = localAccesible(params.localId, sesion);
    const actualizado = actualizarLocal(localId, body);
    registrarAuditoria({ localId, accion: 'local.editar', detalle: actualizado.nombre, ip });
    return actualizado;
  });

  /* ---------- Stock, Cierres, KPIs y Auditoría ---------- */
  api.get('/api/locales/:localId/insumos', ({ params, token }) =>
    estadoInsumos(localAccesible(params.localId, validarToken(token)))
  );
  api.get('/api/locales/:localId/resumen', ({ params, token }) =>
    resumenEjecutivo(localAccesible(params.localId, validarToken(token)))
  );
  api.get('/api/locales/:localId/cierres', ({ params, token }) =>
    listarCierres(localAccesible(params.localId, validarToken(token)))
  );
  api.get('/api/locales/:localId/auditoria', ({ params, token }) =>
    listarAuditoria(localAccesible(params.localId, validarToken(token)), 30)
  );

  api.post('/api/locales/:localId/cierres', async ({ params, body, token, ip }) => {
    const localId = localAccesible(params.localId, validarToken(token));
    const fecha = FECHA_RE.test(body.fecha ?? '') ? body.fecha : hoyLocal();
    const cierreId = registrarCierre(localId, fecha, body.items, {
      turno: body.turno,
      responsable: body.responsable,
    });
    const pedidos = await procesarPedidosAutomaticos(localId);
    registrarAuditoria({
      localId,
      accion: 'cierre.registrar',
      detalle: `Fecha ${fecha} (${body.turno || 'noche'}) · ${body.items.length} insumos · ${pedidos.length} pedidos`,
      ip,
    });
    return { status: 201, data: { cierreId, fecha, pedidos, insumos: estadoInsumos(localId) } };
  });

  api.post('/api/insumos/:insumoId/reposiciones', ({ params, body, token, ip }) => {
    const insumoId = idValido(params.insumoId, 'Insumo');
    const ins = get('SELECT local_id, nombre FROM insumos WHERE id = ?', [insumoId]);
    if (ins) verificarAccesoLocal(ins.local_id, validarToken(token));
    const fecha = FECHA_RE.test(body.fecha ?? '') ? body.fecha : hoyLocal();
    const cantidad = body.cantidad !== undefined ? Number(body.cantidad) : undefined;
    const total = registrarReposicion(insumoId, fecha, cantidad);
    registrarAuditoria({ localId: ins?.local_id ?? null, accion: 'stock.reposicion', detalle: `${ins?.nombre ?? insumoId}: +${total}`, ip });
    return { status: 201, data: { ok: true, cantidad: total } };
  });

  /* ---------- Pedidos y Webhook Twilio ---------- */
  api.get('/api/locales/:localId/pedidos', ({ params, token }) =>
    listarPedidos(localAccesible(params.localId, validarToken(token)))
  );

  api.post('/api/insumos/:insumoId/pedidos', async ({ params, body, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const insumoId = idValido(params.insumoId, 'Insumo');
    const ins = get('SELECT local_id FROM insumos WHERE id = ?', [insumoId]);
    if (ins) verificarAccesoLocal(ins.local_id, sesion);
    const pedido = await crearPedidoManual(insumoId, body.cantidad);
    registrarAuditoria({ localId: ins?.local_id ?? null, accion: 'pedido.manual', detalle: `${pedido.insumo} → ${pedido.proveedor}`, ip });
    return { status: 201, data: pedido };
  });

  api.post('/api/pedidos/:pedidoId/reintentar', async ({ params, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const res = await reintentarPedido(idValido(params.pedidoId, 'Pedido'));
    registrarAuditoria({ accion: 'pedido.reintentar', detalle: `${res.insumo} (${res.estado})`, ip });
    return res;
  });

  api.post('/api/pedidos/:pedidoId/confirmar', ({ params, body, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const res = confirmarPedido(idValido(params.pedidoId, 'Pedido'), body.respuesta);
    registrarAuditoria({ accion: 'pedido.confirmar', detalle: `Pedido #${res.id} confirmado`, ip });
    return res;
  });

  api.post('/api/webhooks/twilio', ({ body, headers, pathname, ip }) => {
    const validarFirma = process.env.TWILIO_VALIDAR_FIRMA === 'true' || Boolean(process.env.TWILIO_AUTH_TOKEN && process.env.PUBLIC_URL);
    if (validarFirma) {
      const basePublica = (process.env.PUBLIC_URL || `https://${headers.host || 'localhost'}`).replace(/\/$/, '');
      const valida = verificarFirmaTwilio({
        urlCompleta: `${basePublica}${pathname}`,
        params: body,
        firmaRecibida: headers['x-twilio-signature'],
        authToken: process.env.TWILIO_AUTH_TOKEN,
      });
      if (!valida) {
        registrarAuditoria({ accion: 'webhook.rechazado', detalle: 'Firma X-Twilio-Signature inválida', ip });
        throw new HttpError(403, 'Firma de Twilio inválida');
      }
    }

    const res = procesarWebhookWhatsapp({ from: body.From ?? body.from, body: body.Body ?? body.body });
    if (res.procesado) {
      registrarAuditoria({ accion: 'webhook.twilio', detalle: `${res.proveedor}: "${res.respuesta}"`, ip });
    }
    const reply = res.confirmado
      ? `¡Gracias ${res.proveedor}! Confirmación registrada en StockTouch.`
      : 'Mensaje recibido en StockTouch.';
    return {
      status: 200,
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      raw: `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${reply}</Message></Response>`,
    };
  });

  /* ---------- Arqueos de caja ---------- */
  api.get('/api/locales/:localId/arqueos', ({ params, token }) =>
    listarArqueos(localAccesible(params.localId, validarToken(token)))
  );

  api.post('/api/locales/:localId/arqueos', ({ params, body, token, ip }) => {
    const localId = localAccesible(params.localId, validarToken(token));
    const arqueo = registrarArqueo(localId, body);
    registrarAuditoria({ localId, accion: 'caja.arqueo', detalle: `Turno ${arqueo.turno} · Dif: $${arqueo.diferencia}`, ip });
    return { status: 201, data: arqueo };
  });

  /* ---------- Exportación CSV y Backup JSON ---------- */
  api.get('/api/locales/:localId/export', ({ params, query, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const localId = localAccesible(params.localId, sesion);
    const tipo = ['stock', 'pedidos', 'arqueos'].includes(query.tipo) ? query.tipo : 'stock';
    const csv = exportarCSV(localId, tipo);
    registrarAuditoria({ localId, accion: 'export.csv', detalle: `Reporte ${tipo}`, ip });
    return {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="stocktouch-${tipo}-${hoyLocal()}.csv"`,
      },
      raw: csv,
    };
  });

  api.get('/api/backup', ({ token, ip }) => {
    exigirEncargado(validarToken(token));
    registrarAuditoria({ accion: 'backup.json', detalle: 'Descarga de respaldo completo', ip });
    return {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="stocktouch-backup-${hoyLocal()}.json"`,
      },
      raw: JSON.stringify(generarBackupCompleto(), null, 2),
    };
  });

  /* ---------- ABM de proveedores e insumos ---------- */
  api.get('/api/proveedores', ({ token }) => {
    const sesion = validarToken(token);
    return listarProveedores(sesion?.tienda_id ?? null);
  });

  api.post('/api/proveedores', ({ body, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const tienda = resolverTiendaActiva(sesion);
    const creado = crearProveedor(body, tienda.id);
    registrarAuditoria({ accion: 'proveedor.crear', detalle: creado.nombre, ip });
    return { status: 201, data: creado };
  });

  api.put('/api/proveedores/:proveedorId', ({ params, body, token, ip }) => {
    exigirEncargado(validarToken(token));
    const act = actualizarProveedor(idValido(params.proveedorId, 'Proveedor'), body);
    registrarAuditoria({ accion: 'proveedor.editar', detalle: act.nombre, ip });
    return act;
  });

  api.delete('/api/proveedores/:proveedorId', ({ params, token, ip }) => {
    exigirEncargado(validarToken(token));
    const id = idValido(params.proveedorId, 'Proveedor');
    const res = eliminarProveedor(id);
    registrarAuditoria({ accion: 'proveedor.borrar', detalle: `Proveedor #${id}`, ip });
    return res;
  });

  api.post('/api/locales/:localId/insumos', ({ params, body, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const localId = localAccesible(params.localId, sesion);
    const creado = crearInsumo(localId, body);
    registrarAuditoria({ localId, accion: 'insumo.crear', detalle: creado.nombre, ip });
    return { status: 201, data: creado };
  });

  api.put('/api/insumos/:insumoId', ({ params, body, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const insumoId = idValido(params.insumoId, 'Insumo');
    const actual = get('SELECT local_id FROM insumos WHERE id = ?', [insumoId]);
    if (actual) verificarAccesoLocal(actual.local_id, sesion);
    const act = actualizarInsumo(insumoId, body);
    registrarAuditoria({ localId: act.local_id, accion: 'insumo.editar', detalle: act.nombre, ip });
    return act;
  });

  api.delete('/api/insumos/:insumoId', ({ params, token, ip }) => {
    const sesion = validarToken(token);
    exigirEncargado(sesion);
    const insumoId = idValido(params.insumoId, 'Insumo');
    const actual = get('SELECT local_id FROM insumos WHERE id = ?', [insumoId]);
    if (actual) verificarAccesoLocal(actual.local_id, sesion);
    const res = eliminarInsumo(insumoId);
    registrarAuditoria({ localId: actual?.local_id ?? null, accion: 'insumo.borrar', detalle: `Insumo #${insumoId}`, ip });
    return res;
  });

  /* ---------- Modo demo ---------- */
  api.post('/api/demo/reset', ({ token, ip }) => {
    if (!resetDemoPermitido()) throw new HttpError(403, 'El reinicio de la demo está desactivado en este servidor');
    exigirEncargado(validarToken(token));
    const localId = seed();
    registrarAuditoria({ localId, accion: 'demo.reset', detalle: 'Base restaurada a datos de demo', ip });
    return { ok: true, localId };
  });

  /* ---------- Asistente Operativo IA (cuota diaria + créditos extra + rate limit) ---------- */
  api.post('/api/ia/ayuda', async ({ body, token, ip }) => {
    limitadorIA.verificar(ip);
    const sesion = validarToken(token);
    const localId = localAccesible(body.localId ?? 1, sesion);
    const pregunta = typeof body.pregunta === 'string' ? body.pregunta.trim() : '';
    if (pregunta.length > MAX_PREGUNTA) throw pedidoInvalido(`La pregunta no puede superar ${MAX_PREGUNTA} caracteres`);

    const hoy = hoyLocal();
    const localRow = get('SELECT tienda_id FROM locales WHERE id = ?', [localId]);
    const tienda = localRow?.tienda_id
      ? get('SELECT * FROM tiendas WHERE id = ?', [localRow.tienda_id])
      : resolverTiendaActiva(sesion);

    let consumo;
    try {
      consumo = consumirConsultaIA(tienda.id, hoy);
    } catch (err) {
      if (err.cuotaAgotada) {
        return {
          status: 402,
          data: {
            error: err.message,
            cuotaAgotada: true,
            cuotaIA: estadoCuotaIA(tienda.id, hoy),
          },
        };
      }
      throw err;
    }

    try {
      const insumos = estadoInsumos(localId, hoy);
      const enRiesgo = insumos.filter((i) => i.estado === 'critico' || i.estado === 'alerta');
      const pedidos = listarPedidos(localId, 20);
      const arqueos = listarArqueos(localId, 10);
      const resumen = calcularResumenDesdeDatos({ insumos, pedidos, arqueos });

      const respuesta = await consultarAsistenteIA({
        pregunta,
        datosCaja: limpiarCaja(body.datosCaja),
        stockCritico: enRiesgo,
        insumos,
        resumen,
        pedidos,
        arqueos,
        historial: body.historial,
        hoy,
      });

      return { ...respuesta, origenCuota: consumo.origen, cuotaIA: consumo.cuota };
    } catch (err) {
      reembolsarConsultaIA(tienda.id, hoy, consumo.origen);
      throw err;
    }
  });

  return http.createServer(api.handle);
}

function limpiarCaja(datos) {
  if (!datos || typeof datos !== 'object') return undefined;
  const limpio = {};
  for (const clave of ['esperado', 'real', 'gastos', 'diferencia']) {
    const n = Number(datos[clave]);
    if (datos[clave] !== undefined && Number.isFinite(n)) limpio[clave] = n;
  }
  return limpio.esperado !== undefined && limpio.real !== undefined ? limpio : undefined;
}
