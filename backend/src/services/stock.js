// Lógica de negocio comercial: stock, burn rate + estacionalidad, costos, multi-turno,
// pedidos automáticos/manuales, webhook de confirmación, arqueos de caja y exportación CSV.
import { all, get, run, transaction } from '../db.js';
import { calcularBurnRate, proyectarAutonomia, analizarTendencia, nivelACantidad } from './burnRate.js';
import { armarMensaje, enviarWhatsapp } from './whatsapp.js';
import { esNivelValido } from '../../../shared/niveles.js';
import { pedidoInvalido, noEncontrado } from '../errores.js';

const TURNOS_VALIDOS = new Set(['mañana', 'tarde', 'noche']);
const CONFIRMACION_RE = /\b(ok|okay|si|sí|confirm|dale|listo|va|sale|mañana|envio|envío|recibido|perfecto|genial|bueno)\b/i;

/** Fecha local de hoy en formato YYYY-MM-DD */
export function hoyLocal() {
  return new Date().toLocaleDateString('en-CA');
}

function normalizarTurno(turno) {
  if (!turno) return 'noche';
  const t = String(turno).trim().toLowerCase();
  return TURNOS_VALIDOS.has(t) ? t : 'noche';
}

/** Insumos de un local con estado calculado, tendencia, costos y pedidos activos. */
export function estadoInsumos(localId, hoy = hoyLocal()) {
  const insumos = all(
    `SELECT i.*, p.nombre AS proveedor_nombre, p.whatsapp AS proveedor_whatsapp, p.dias_entrega
       FROM insumos i LEFT JOIN proveedores p ON p.id = i.proveedor_id
      WHERE i.local_id = ? ORDER BY i.orden, i.id`,
    [localId]
  );

  if (insumos.length === 0) return [];

  const todosRegistros = all(
    `SELECT r.insumo_id, r.tipo, r.fecha, r.nivel, r.cantidad
       FROM registros_stock r
       JOIN insumos i ON i.id = r.insumo_id
      WHERE i.local_id = ? AND r.fecha >= date(?, '-21 days')
      ORDER BY r.fecha, r.id`,
    [localId, hoy]
  );
  const registrosPorInsumo = new Map();
  for (const r of todosRegistros) {
    let lista = registrosPorInsumo.get(r.insumo_id);
    if (!lista) {
      lista = [];
      registrosPorInsumo.set(r.insumo_id, lista);
    }
    lista.push(r);
  }

  const pendientes = new Map(
    all(
      `SELECT p.insumo_id, p.estado
         FROM pedidos p
         JOIN insumos i ON i.id = p.insumo_id
        WHERE i.local_id = ? AND p.estado IN ('pendiente', 'enviado', 'confirmado')
        ORDER BY p.id DESC`,
      [localId]
    ).map((p) => [p.insumo_id, p.estado])
  );

  return insumos.map((insumo) => {
    const registros = registrosPorInsumo.get(insumo.id) ?? [];
    const cierresInsumo = registros.filter((r) => r.tipo === 'cierre');
    const ultimoCierre = cierresInsumo[cierresInsumo.length - 1] ?? null;
    const historialNiveles = cierresInsumo.slice(-5).map((r) => ({ fecha: r.fecha, nivel: r.nivel }));
    const burn = calcularBurnRate(registros);
    const proy = proyectarAutonomia(
      burn,
      { diasEntrega: insumo.dias_entrega ?? 1, margenDias: insumo.margen_dias },
      hoy
    );
    const extra = analizarTendencia(registros, hoy);
    const costoUnitario = Number(insumo.costo_unitario || 0);
    const valorStock = burn.stockActual === null ? 0 : Math.round(burn.stockActual * costoUnitario);
    const costoDiario = burn.burnRate === null ? 0 : Math.round(burn.burnRate * costoUnitario);
    const costoPedido = Math.round(insumo.cantidad_pedido * costoUnitario);

    return {
      id: insumo.id,
      nombre: insumo.nombre,
      icono: insumo.icono,
      unidad: insumo.unidad,
      capacidad: insumo.capacidad,
      cantidadPedido: insumo.cantidad_pedido,
      costoUnitario,
      valorStock,
      costoDiario,
      costoPedido,
      margenDias: insumo.margen_dias,
      proveedor: insumo.proveedor_id
        ? { id: insumo.proveedor_id, nombre: insumo.proveedor_nombre, diasEntrega: insumo.dias_entrega }
        : null,
      ultimoNivel: ultimoCierre?.nivel ?? null,
      ultimaFecha: burn.ultimaFecha,
      historialNiveles,
      stockActual: burn.stockActual,
      porcentaje: burn.stockActual === null ? null : Math.min(100, Math.round((burn.stockActual / insumo.capacidad) * 100)),
      burnRate: burn.burnRate === null ? null : Number(burn.burnRate.toFixed(2)),
      autonomiaDias:
        proy.autonomiaDias === null ? null : Number.isFinite(proy.autonomiaDias) ? Number(proy.autonomiaDias.toFixed(1)) : 'infinita',
      estado: proy.estado,
      fechaQuiebre: proy.fechaQuiebre,
      umbralCritico: proy.umbralCritico,
      tendencia: extra.tendencia,
      factorFinde: extra.factorFinde,
      esFindeProximo: extra.esFindeProximo,
      pedidoPendiente: pendientes.has(insumo.id),
      pedidoEstado: pendientes.get(insumo.id) ?? null,
    };
  });
}

/**
 * Registra un cierre de turno (soporta mañana / tarde / noche).
 * Si ya había cierre para ese (local, fecha, turno), actualiza sus registros in-place.
 */
export function registrarCierre(localId, fecha, items, { turno = 'noche', responsable = '' } = {}) {
  if (!Array.isArray(items) || items.length === 0) throw pedidoInvalido('El cierre no tiene insumos');
  const vistos = new Set();
  for (const it of items) {
    if (!it || !Number.isInteger(Number(it.insumoId))) throw pedidoInvalido('Cada ítem necesita un insumoId');
    if (!esNivelValido(it.nivel)) throw pedidoInvalido(`Nivel inválido: ${it.nivel}`);
    if (vistos.has(Number(it.insumoId))) throw pedidoInvalido(`El insumo ${it.insumoId} está repetido en el cierre`);
    vistos.add(Number(it.insumoId));
  }

  const turnoNorm = normalizarTurno(turno);
  const respLimpio = typeof responsable === 'string' ? responsable.trim().slice(0, 60) : '';

  return transaction(() => {
    let cierre = get('SELECT id FROM cierres WHERE local_id = ? AND fecha = ? AND turno = ?', [localId, fecha, turnoNorm]);
    const existentes = new Map();
    if (cierre) {
      run('UPDATE cierres SET responsable = ? WHERE id = ?', [respLimpio, cierre.id]);
      for (const r of all('SELECT id, insumo_id FROM registros_stock WHERE cierre_id = ?', [cierre.id])) {
        existentes.set(r.insumo_id, r.id);
      }
    } else {
      cierre = {
        id: run('INSERT INTO cierres (local_id, fecha, turno, responsable) VALUES (?, ?, ?, ?)', [
          localId, fecha, turnoNorm, respLimpio,
        ]).lastId,
      };
    }

    for (const it of items) {
      const insumo = get('SELECT id, capacidad FROM insumos WHERE id = ? AND local_id = ?', [it.insumoId, localId]);
      if (!insumo) throw pedidoInvalido(`El insumo ${it.insumoId} no existe en este local`);
      const nivel = Number(it.nivel);
      const cantidad = nivelACantidad(nivel, insumo.capacidad);
      const registroId = existentes.get(insumo.id);
      if (registroId) {
        run('UPDATE registros_stock SET nivel = ?, cantidad = ? WHERE id = ?', [nivel, cantidad, registroId]);
        existentes.delete(insumo.id);
      } else {
        run(
          `INSERT INTO registros_stock (insumo_id, cierre_id, tipo, fecha, nivel, cantidad) VALUES (?, ?, 'cierre', ?, ?, ?)`,
          [insumo.id, cierre.id, fecha, nivel, cantidad]
        );
      }
    }

    for (const registroId of existentes.values()) {
      run('DELETE FROM registros_stock WHERE id = ?', [registroId]);
    }
    return cierre.id;
  });
}

/** "Llegó el pedido": suma la cantidad recibida al stock y cierra pedidos activos. */
export function registrarReposicion(insumoId, fecha = hoyLocal(), cantidad) {
  const insumo = get('SELECT id, cantidad_pedido FROM insumos WHERE id = ?', [insumoId]);
  if (!insumo) throw noEncontrado('Insumo inexistente');
  const total = cantidad ?? insumo.cantidad_pedido;
  if (!Number.isFinite(total) || total <= 0) throw pedidoInvalido('La cantidad repuesta tiene que ser un número mayor a 0');
  return transaction(() => {
    run(`INSERT INTO registros_stock (insumo_id, tipo, fecha, cantidad) VALUES (?, 'reposicion', ?, ?)`, [insumoId, fecha, total]);
    run(
      `UPDATE pedidos SET estado = 'recibido' WHERE insumo_id = ? AND estado IN ('pendiente', 'enviado', 'confirmado')`,
      [insumoId]
    );
    return total;
  });
}

/** Dispara pedidos automáticos para insumos CRÍTICOS sin pedido activo (con reserva atómica). */
export async function procesarPedidosAutomaticos(localId, hoy = hoyLocal()) {
  const local = get('SELECT * FROM locales WHERE id = ?', [localId]);
  if (!local) return [];

  const aEnviar = transaction(() => {
    const criticos = estadoInsumos(localId, hoy).filter((i) => i.estado === 'critico' && !i.pedidoPendiente && i.proveedor);
    const reservados = [];
    for (const item of criticos) {
      const yaExiste = get(
        `SELECT id FROM pedidos WHERE insumo_id = ? AND estado IN ('pendiente', 'enviado', 'confirmado') LIMIT 1`,
        [item.id]
      );
      if (yaExiste) continue;
      const insumo = get('SELECT * FROM insumos WHERE id = ?', [item.id]);
      const proveedor = get('SELECT * FROM proveedores WHERE id = ?', [insumo.proveedor_id]);
      const autonomia = typeof item.autonomiaDias === 'number' ? item.autonomiaDias : null;
      const mensaje = armarMensaje({ local, proveedor, insumo, autonomiaDias: autonomia });
      const costoEstimado = Math.round(insumo.cantidad_pedido * Number(insumo.costo_unitario || 0));
      const { lastId } = run(
        `INSERT INTO pedidos (insumo_id, proveedor_id, mensaje, canal, estado, detalle, costo_estimado)
         VALUES (?, ?, ?, 'pendiente', 'pendiente', NULL, ?)`,
        [insumo.id, proveedor.id, mensaje, costoEstimado]
      );
      reservados.push({ id: lastId, insumo, proveedor, mensaje, costoEstimado });
    }
    return reservados;
  });

  const enviados = [];
  for (const r of aEnviar) {
    const resultado = await enviarWhatsapp(r.proveedor.whatsapp, r.mensaje);
    run(`UPDATE pedidos SET canal = ?, estado = ?, detalle = ? WHERE id = ?`, [
      resultado.canal, resultado.estado, resultado.detalle, r.id,
    ]);
    enviados.push({ id: r.id, insumo: r.insumo.nombre, proveedor: r.proveedor.nombre, costoEstimado: r.costoEstimado, ...resultado });
  }
  return enviados;
}

export function listarPedidos(localId, limite = 50) {
  return all(
    `SELECT pe.*, i.nombre AS insumo_nombre, i.icono, pr.nombre AS proveedor_nombre, pr.whatsapp
       FROM pedidos pe
       JOIN insumos i ON i.id = pe.insumo_id
       LEFT JOIN proveedores pr ON pr.id = pe.proveedor_id
      WHERE i.local_id = ?
      ORDER BY pe.id DESC LIMIT ?`,
    [localId, limite]
  );
}

/** Dispara un pedido manual por WhatsApp para un insumo específico. */
export async function crearPedidoManual(insumoId, cantidadPersonalizada) {
  const insumo = get('SELECT * FROM insumos WHERE id = ?', [insumoId]);
  if (!insumo) throw noEncontrado('Insumo inexistente');
  if (!insumo.proveedor_id) throw pedidoInvalido('Este insumo no tiene un proveedor asignado');
  const proveedor = get('SELECT * FROM proveedores WHERE id = ?', [insumo.proveedor_id]);
  if (!proveedor) throw pedidoInvalido('El proveedor asignado ya no existe');
  const local = get('SELECT * FROM locales WHERE id = ?', [insumo.local_id]);

  const cantidad = cantidadPersonalizada !== undefined ? Number(cantidadPersonalizada) : insumo.cantidad_pedido;
  if (!Number.isFinite(cantidad) || cantidad <= 0) throw pedidoInvalido('La cantidad a pedir debe ser mayor a 0');

  const insumoConCantidad = { ...insumo, cantidad_pedido: cantidad };
  const estadoActual = estadoInsumos(insumo.local_id).find((i) => i.id === insumo.id);
  const autonomia = typeof estadoActual?.autonomiaDias === 'number' ? estadoActual.autonomiaDias : null;
  const mensaje = armarMensaje({ local, proveedor, insumo: insumoConCantidad, autonomiaDias: autonomia });
  const costoEstimado = Math.round(cantidad * Number(insumo.costo_unitario || 0));

  const pedidoId = transaction(() => {
    const yaPendiente = get(
      `SELECT id FROM pedidos WHERE insumo_id = ? AND estado IN ('pendiente', 'enviado', 'confirmado') LIMIT 1`,
      [insumo.id]
    );
    if (yaPendiente) throw pedidoInvalido('Ya existe un pedido activo para este insumo');
    return run(
      `INSERT INTO pedidos (insumo_id, proveedor_id, mensaje, canal, estado, detalle, costo_estimado)
       VALUES (?, ?, ?, 'pendiente', 'pendiente', NULL, ?)`,
      [insumo.id, proveedor.id, mensaje, costoEstimado]
    ).lastId;
  });

  const resultado = await enviarWhatsapp(proveedor.whatsapp, mensaje);
  run(`UPDATE pedidos SET canal = ?, estado = ?, detalle = ? WHERE id = ?`, [
    resultado.canal, resultado.estado, resultado.detalle, pedidoId,
  ]);
  return { id: pedidoId, insumo: insumo.nombre, proveedor: proveedor.nombre, mensaje, costoEstimado, ...resultado };
}

/** Reintenta el envío de un pedido que quedó en estado 'error'. */
export async function reintentarPedido(pedidoId) {
  const pedido = get(
    `SELECT pe.*, pr.whatsapp, pr.nombre AS proveedor_nombre, i.nombre AS insumo_nombre
       FROM pedidos pe
       JOIN insumos i ON i.id = pe.insumo_id
       LEFT JOIN proveedores pr ON pr.id = pe.proveedor_id
      WHERE pe.id = ?`,
    [pedidoId]
  );
  if (!pedido) throw noEncontrado('Pedido inexistente');
  if (pedido.estado !== 'error') throw pedidoInvalido('Solo se pueden reintentar pedidos con error');
  if (!pedido.whatsapp) throw pedidoInvalido('El proveedor no tiene número de WhatsApp');

  const resultado = await enviarWhatsapp(pedido.whatsapp, pedido.mensaje);
  run(`UPDATE pedidos SET canal = ?, estado = ?, detalle = ? WHERE id = ?`, [
    resultado.canal, resultado.estado, resultado.detalle, pedidoId,
  ]);
  return { id: pedidoId, insumo: pedido.insumo_nombre, proveedor: pedido.proveedor_nombre, ...resultado };
}

/** Marca un pedido como confirmado por el proveedor (manual o simulado). */
export function confirmarPedido(pedidoId, respuesta = 'Confirmado por el proveedor') {
  const pedido = get('SELECT * FROM pedidos WHERE id = ?', [pedidoId]);
  if (!pedido) throw noEncontrado('Pedido inexistente');
  if (!['enviado', 'confirmado'].includes(pedido.estado)) {
    throw pedidoInvalido('Solo se pueden confirmar pedidos enviados');
  }
  const texto = typeof respuesta === 'string' && respuesta.trim() ? respuesta.trim().slice(0, 300) : 'Confirmado';
  run(`UPDATE pedidos SET estado = 'confirmado', respuesta_proveedor = ? WHERE id = ?`, [texto, pedidoId]);
  return get('SELECT * FROM pedidos WHERE id = ?', [pedidoId]);
}

/** Procesa webhook entrante de WhatsApp (Twilio): busca proveedor y confirma el último pedido enviado. */
export function procesarWebhookWhatsapp({ from, body }) {
  const telLimpio = String(from || '').replace(/^whatsapp:/i, '').replace(/[\s-]/g, '');
  const texto = String(body || '').trim().slice(0, 300);
  if (!telLimpio || !texto) return { procesado: false, motivo: 'Faltan From o Body' };

  const proveedor = get(`SELECT * FROM proveedores WHERE REPLACE(REPLACE(whatsapp, ' ', ''), '-', '') = ?`, [telLimpio]);
  if (!proveedor) return { procesado: false, motivo: 'Proveedor no reconocido' };

  const pedido = get(
    `SELECT * FROM pedidos WHERE proveedor_id = ? AND estado = 'enviado' ORDER BY id DESC LIMIT 1`,
    [proveedor.id]
  );
  if (!pedido) return { procesado: false, motivo: 'No hay pedido pendiente de confirmación para este proveedor' };

  const esConfirmacion = CONFIRMACION_RE.test(texto);
  const nuevoEstado = esConfirmacion ? 'confirmado' : pedido.estado;
  run('UPDATE pedidos SET estado = ?, respuesta_proveedor = ? WHERE id = ?', [nuevoEstado, texto, pedido.id]);

  return { procesado: true, pedidoId: pedido.id, proveedor: proveedor.nombre, confirmado: esConfirmacion, respuesta: texto };
}

/** Últimos cierres realizados en un local. */
export function listarCierres(localId, limite = 20) {
  return all(
    `SELECT c.id, c.fecha, c.turno, c.responsable, c.creado_en,
            COUNT(r.id) AS total_insumos,
            SUM(CASE WHEN r.nivel <= 25 THEN 1 ELSE 0 END) AS bajos
       FROM cierres c
       LEFT JOIN registros_stock r ON r.cierre_id = c.id
      WHERE c.local_id = ?
      GROUP BY c.id
      ORDER BY c.fecha DESC, c.id DESC
      LIMIT ?`,
    [localId, limite]
  );
}

/* ---------- Arqueos de caja persistentes ---------- */

export function registrarArqueo(localId, datos) {
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(datos?.fecha ?? '') ? datos.fecha : hoyLocal();
  const turno = normalizarTurno(datos?.turno);
  const fondoInicial = Number(datos?.fondoInicial ?? datos?.fondo_inicial ?? 0);
  const ventasEfectivo = Number(datos?.ventasEfectivo ?? datos?.ventas_efectivo ?? 0);
  const gastosCaja = Number(datos?.gastosCaja ?? datos?.gastos_caja ?? 0);
  const esperado = Number(datos?.esperado);
  const real = Number(datos?.real);
  const notas = typeof datos?.notas === 'string' ? datos.notas.trim().slice(0, 240) : '';

  if (!Number.isFinite(esperado) || !Number.isFinite(real)) {
    throw pedidoInvalido('Esperado y contado en caja deben ser números válidos');
  }
  const diferencia = Number((real - esperado).toFixed(2));

  const { lastId } = run(
    `INSERT INTO arqueos_caja (local_id, fecha, turno, fondo_inicial, ventas_efectivo, gastos_caja, esperado, real, diferencia, notas)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      localId, fecha, turno,
      Number.isFinite(fondoInicial) ? fondoInicial : 0,
      Number.isFinite(ventasEfectivo) ? ventasEfectivo : 0,
      Number.isFinite(gastosCaja) ? gastosCaja : 0,
      esperado, real, diferencia, notas,
    ]
  );
  return get('SELECT * FROM arqueos_caja WHERE id = ?', [lastId]);
}

export function listarArqueos(localId, limite = 15) {
  return all(
    'SELECT * FROM arqueos_caja WHERE local_id = ? ORDER BY fecha DESC, id DESC LIMIT ?',
    [localId, limite]
  );
}

/* ---------- KPIs ejecutivos, backup JSON y exportación CSV ---------- */

export function calcularResumenDesdeDatos({ insumos, pedidos, arqueos }) {
  const criticos = insumos.filter((i) => i.estado === 'critico');
  const alertas = insumos.filter((i) => i.estado === 'alerta');
  const ok = insumos.filter((i) => i.estado === 'ok');

  const valorTotalStock = insumos.reduce((s, i) => s + (i.valorStock || 0), 0);
  const costoDiarioTotal = insumos.reduce((s, i) => s + (i.costoDiario || 0), 0);
  const costoReposicionUrgente = [...criticos, ...alertas]
    .filter((i) => !i.pedidoPendiente)
    .reduce((s, i) => s + (i.costoPedido || 0), 0);

  const saludPorcentaje = insumos.length ? Math.round((ok.length / insumos.length) * 100) : 100;
  const pedidosEnviados = pedidos.filter((p) => p.estado === 'enviado').length;
  const pedidosConfirmados = pedidos.filter((p) => p.estado === 'confirmado').length;
  const pedidosError = pedidos.filter((p) => p.estado === 'error').length;

  let faltantesConsecutivos = 0;
  for (const a of arqueos) {
    if (a.diferencia < 0) faltantesConsecutivos++;
    else break;
  }
  const diferenciaAcumulada = arqueos.slice(0, 7).reduce((s, a) => s + Number(a.diferencia || 0), 0);

  return {
    totalInsumos: insumos.length,
    criticos: criticos.length,
    alertas: alertas.length,
    ok: ok.length,
    saludPorcentaje,
    valorTotalStock,
    costoDiarioTotal,
    costoReposicionUrgente,
    pedidosActivos: pedidosEnviados + pedidosConfirmados,
    pedidosConfirmados,
    pedidosError,
    faltantesConsecutivos,
    diferenciaAcumulada,
  };
}

export function resumenEjecutivo(localId, hoy = hoyLocal()) {
  const insumos = estadoInsumos(localId, hoy);
  const pedidos = listarPedidos(localId, 50);
  const arqueos = listarArqueos(localId, 10);
  return calcularResumenDesdeDatos({ insumos, pedidos, arqueos });
}

/** Genera respaldo completo de los datos de negocio (excluyendo hashes de PIN y tokens). */
export function generarBackupCompleto() {
  return {
    version: '1.0',
    exportadoEn: new Date().toISOString(),
    locales: all('SELECT id, nombre, direccion, creado_en FROM locales ORDER BY id'),
    proveedores: all('SELECT * FROM proveedores ORDER BY id'),
    insumos: all('SELECT * FROM insumos ORDER BY id'),
    cierres: all('SELECT * FROM cierres ORDER BY id'),
    registros_stock: all('SELECT * FROM registros_stock ORDER BY id'),
    pedidos: all('SELECT * FROM pedidos ORDER BY id'),
    arqueos_caja: all('SELECT * FROM arqueos_caja ORDER BY id'),
  };
}

function escaparCsv(valor) {
  let s = valor === null || valor === undefined ? '' : String(valor);
  // Evita CSV Formula Injection en Excel
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  if (/[",\n\r;]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

function aCsv(encabezados, filas) {
  const lineas = [encabezados.map(escaparCsv).join(',')];
  for (const f of filas) lineas.push(f.map(escaparCsv).join(','));
  return '\uFEFF' + lineas.join('\r\n');
}

export function exportarCSV(localId, tipo = 'stock', hoy = hoyLocal()) {
  if (tipo === 'pedidos') {
    const pedidos = listarPedidos(localId, 200);
    return aCsv(
      ['ID', 'Fecha', 'Insumo', 'Proveedor', 'WhatsApp', 'Estado', 'Canal', 'Costo Estimado', 'Respuesta Proveedor'],
      pedidos.map((p) => [
        p.id, p.creado_en, p.insumo_nombre, p.proveedor_nombre ?? '', p.whatsapp ?? '',
        p.estado, p.canal, p.costo_estimado ?? 0, p.respuesta_proveedor ?? '',
      ])
    );
  }
  if (tipo === 'arqueos') {
    const arqueos = listarArqueos(localId, 200);
    return aCsv(
      ['ID', 'Fecha', 'Turno', 'Fondo Inicial', 'Ventas Efectivo', 'Gastos', 'Esperado', 'Real', 'Diferencia', 'Notas'],
      arqueos.map((a) => [
        a.id, a.fecha, a.turno, a.fondo_inicial, a.ventas_efectivo, a.gastos_caja,
        a.esperado, a.real, a.diferencia, a.notas,
      ])
    );
  }
  const insumos = estadoInsumos(localId, hoy);
  return aCsv(
    ['Insumo', 'Estado', 'Stock Actual', 'Unidad', 'Burn Rate/dia', 'Autonomia (dias)', 'Tendencia', 'Valor Stock ($)', 'Costo Pedido ($)', 'Proveedor', 'Pedido Activo'],
    insumos.map((i) => [
      i.nombre, i.estado, i.stockActual ?? '', i.unidad, i.burnRate ?? '',
      i.autonomiaDias ?? '', i.tendencia ?? '', i.valorStock, i.costoPedido,
      i.proveedor?.nombre ?? '', i.pedidoEstado ?? 'no',
    ])
  );
}
