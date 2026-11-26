// ABM de locales (sucursales), proveedores e insumos (validación + SQLite)
import { all, get, run } from '../db.js';
import { pedidoInvalido, noEncontrado } from '../errores.js';
import { hashPin } from './auth.js';

const WHATSAPP_RE = /^\+?\d{8,15}$/;

function textoObligatorio(valor, nombre, max = 80) {
  if (typeof valor !== 'string' || !valor.trim()) throw pedidoInvalido(`${nombre} es obligatorio`);
  const limpio = valor.trim();
  if (limpio.length > max) throw pedidoInvalido(`${nombre} no puede superar ${max} caracteres`);
  return limpio;
}

function numeroPositivo(valor, nombre) {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) throw pedidoInvalido(`${nombre} debe ser un número mayor a 0`);
  return n;
}

function numeroNoNegativo(valor, nombre, defecto = 0) {
  if (valor === undefined || valor === null || valor === '') return defecto;
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0) throw pedidoInvalido(`${nombre} debe ser un número mayor o igual a 0`);
  return n;
}

function enteroNoNegativo(valor, nombre, defecto = 0) {
  if (valor === undefined || valor === null || valor === '') return defecto;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 0 || n > 60) throw pedidoInvalido(`${nombre} debe ser un entero entre 0 y 60`);
  return n;
}

/* ---------- Locales (sucursales aisladas por tienda) ---------- */

export function listarLocales(tiendaId = null) {
  if (tiendaId) {
    return all('SELECT id, tienda_id, nombre, direccion, creado_en FROM locales WHERE tienda_id = ? ORDER BY id', [tiendaId]);
  }
  return all('SELECT id, tienda_id, nombre, direccion, creado_en FROM locales ORDER BY id');
}

export function crearLocal(datos, tiendaId = null) {
  const nombre = textoObligatorio(datos?.nombre, 'El nombre de la sucursal');
  const direccion = typeof datos?.direccion === 'string' ? datos.direccion.trim().slice(0, 120) : '';
  const pin = typeof datos?.pin === 'string' && /^\d{4,6}$/.test(datos.pin) ? datos.pin : '1234';
  const { lastId } = run('INSERT INTO locales (tienda_id, nombre, direccion, pin_hash) VALUES (?, ?, ?, ?)', [
    tiendaId,
    nombre,
    direccion,
    hashPin(pin),
  ]);
  return get('SELECT id, tienda_id, nombre, direccion, creado_en FROM locales WHERE id = ?', [lastId]);
}

export function actualizarLocal(id, datos) {
  const actual = get('SELECT id, nombre, direccion FROM locales WHERE id = ?', [id]);
  if (!actual) throw noEncontrado('Local inexistente');
  const nombre = datos?.nombre !== undefined ? textoObligatorio(datos.nombre, 'El nombre de la sucursal') : actual.nombre;
  const direccion =
    datos?.direccion !== undefined
      ? (typeof datos.direccion === 'string' ? datos.direccion.trim().slice(0, 120) : '')
      : actual.direccion;
  run('UPDATE locales SET nombre = ?, direccion = ? WHERE id = ?', [nombre, direccion, id]);
  return get('SELECT id, tienda_id, nombre, direccion, creado_en FROM locales WHERE id = ?', [id]);
}

/* ---------- Proveedores (aislados por tienda) ---------- */

export function listarProveedores(tiendaId = null) {
  if (tiendaId) {
    return all(
      `SELECT p.*, (SELECT COUNT(*) FROM insumos i WHERE i.proveedor_id = p.id) AS cantidad_insumos
         FROM proveedores p
        WHERE p.tienda_id = ? OR p.tienda_id IS NULL
        ORDER BY p.nombre, p.id`,
      [tiendaId]
    );
  }
  return all(
    `SELECT p.*, (SELECT COUNT(*) FROM insumos i WHERE i.proveedor_id = p.id) AS cantidad_insumos
       FROM proveedores p
      ORDER BY p.nombre, p.id`
  );
}

export function crearProveedor(datos, tiendaId = null) {
  const nombre = textoObligatorio(datos?.nombre, 'El nombre del proveedor');
  const whatsapp = textoObligatorio(datos?.whatsapp, 'El WhatsApp', 24).replace(/[\s-]/g, '');
  if (!WHATSAPP_RE.test(whatsapp)) throw pedidoInvalido('El WhatsApp debe tener formato internacional (ej: +5491112345678)');
  const whatsappNorm = whatsapp.startsWith('+') ? whatsapp : `+${whatsapp}`;
  const diasEntrega = enteroNoNegativo(datos?.diasEntrega ?? datos?.dias_entrega, 'Los días de entrega', 1);

  const { lastId } = run(
    'INSERT INTO proveedores (tienda_id, nombre, whatsapp, dias_entrega) VALUES (?, ?, ?, ?)',
    [tiendaId, nombre, whatsappNorm, diasEntrega]
  );
  return get('SELECT * FROM proveedores WHERE id = ?', [lastId]);
}

export function actualizarProveedor(id, datos) {
  const actual = get('SELECT * FROM proveedores WHERE id = ?', [id]);
  if (!actual) throw noEncontrado('Proveedor inexistente');

  const nombre = datos?.nombre !== undefined ? textoObligatorio(datos.nombre, 'El nombre del proveedor') : actual.nombre;
  let whatsappNorm = actual.whatsapp;
  if (datos?.whatsapp !== undefined) {
    const raw = textoObligatorio(datos.whatsapp, 'El WhatsApp', 24).replace(/[\s-]/g, '');
    if (!WHATSAPP_RE.test(raw)) throw pedidoInvalido('El WhatsApp debe tener formato internacional (ej: +5491112345678)');
    whatsappNorm = raw.startsWith('+') ? raw : `+${raw}`;
  }
  const diasRaw = datos?.diasEntrega ?? datos?.dias_entrega;
  const diasEntrega = diasRaw !== undefined ? enteroNoNegativo(diasRaw, 'Los días de entrega', 1) : actual.dias_entrega;

  run('UPDATE proveedores SET nombre = ?, whatsapp = ?, dias_entrega = ? WHERE id = ?', [
    nombre, whatsappNorm, diasEntrega, id,
  ]);
  return get('SELECT * FROM proveedores WHERE id = ?', [id]);
}

export function eliminarProveedor(id) {
  const { changes } = run('DELETE FROM proveedores WHERE id = ?', [id]);
  if (!changes) throw noEncontrado('Proveedor inexistente');
  return { ok: true };
}

/* ---------- Insumos ---------- */

function validarProveedorOpcional(proveedorId) {
  if (proveedorId === undefined || proveedorId === null || proveedorId === '') return null;
  const id = Number(proveedorId);
  if (!Number.isInteger(id) || id <= 0) throw pedidoInvalido('Proveedor inválido');
  if (!get('SELECT id FROM proveedores WHERE id = ?', [id])) throw pedidoInvalido('El proveedor indicado no existe');
  return id;
}

export function crearInsumo(localId, datos) {
  const nombre = textoObligatorio(datos?.nombre, 'El nombre del insumo');
  const icono = typeof datos?.icono === 'string' && datos.icono.trim() ? datos.icono.trim().slice(0, 32) : 'generico';
  const unidad = textoObligatorio(datos?.unidad, 'La unidad', 30);
  const capacidad = numeroPositivo(datos?.capacidad, 'La capacidad');
  const cantidadPedido = numeroPositivo(datos?.cantidadPedido ?? datos?.cantidad_pedido ?? capacidad, 'La cantidad de pedido');
  const costoUnitario = numeroNoNegativo(datos?.costoUnitario ?? datos?.costo_unitario, 'El costo unitario', 0);
  const margenDias = enteroNoNegativo(datos?.margenDias ?? datos?.margen_dias, 'El margen de días', 1);
  const proveedorId = validarProveedorOpcional(datos?.proveedorId ?? datos?.proveedor_id);
  const maxOrden = get('SELECT COALESCE(MAX(orden), -1) AS m FROM insumos WHERE local_id = ?', [localId])?.m ?? -1;

  const { lastId } = run(
    `INSERT INTO insumos (local_id, proveedor_id, nombre, icono, unidad, capacidad, cantidad_pedido, costo_unitario, margen_dias, orden)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [localId, proveedorId, nombre, icono, unidad, capacidad, cantidadPedido, costoUnitario, margenDias, maxOrden + 1]
  );
  return get('SELECT * FROM insumos WHERE id = ?', [lastId]);
}

export function actualizarInsumo(id, datos) {
  const actual = get('SELECT * FROM insumos WHERE id = ?', [id]);
  if (!actual) throw noEncontrado('Insumo inexistente');

  const nombre = datos?.nombre !== undefined ? textoObligatorio(datos.nombre, 'El nombre del insumo') : actual.nombre;
  const icono = datos?.icono !== undefined
    ? (typeof datos.icono === 'string' && datos.icono.trim() ? datos.icono.trim().slice(0, 32) : 'generico')
    : actual.icono;
  const unidad = datos?.unidad !== undefined ? textoObligatorio(datos.unidad, 'La unidad', 30) : actual.unidad;
  const capacidad = datos?.capacidad !== undefined ? numeroPositivo(datos.capacidad, 'La capacidad') : actual.capacidad;
  const cantRaw = datos?.cantidadPedido ?? datos?.cantidad_pedido;
  const cantidadPedido = cantRaw !== undefined ? numeroPositivo(cantRaw, 'La cantidad de pedido') : actual.cantidad_pedido;
  const costoRaw = datos?.costoUnitario !== undefined ? datos.costoUnitario : datos?.costo_unitario;
  const costoUnitario = costoRaw !== undefined ? numeroNoNegativo(costoRaw, 'El costo unitario', 0) : actual.costo_unitario;
  const margenRaw = datos?.margenDias ?? datos?.margen_dias;
  const margenDias = margenRaw !== undefined ? enteroNoNegativo(margenRaw, 'El margen de días', 1) : actual.margen_dias;
  const provRaw = datos?.proveedorId !== undefined ? datos.proveedorId : datos?.proveedor_id;
  const proveedorId = provRaw !== undefined ? validarProveedorOpcional(provRaw) : actual.proveedor_id;

  run(
    `UPDATE insumos
        SET proveedor_id = ?, nombre = ?, icono = ?, unidad = ?, capacidad = ?, cantidad_pedido = ?, costo_unitario = ?, margen_dias = ?
      WHERE id = ?`,
    [proveedorId, nombre, icono, unidad, capacidad, cantidadPedido, costoUnitario, margenDias, id]
  );
  return get('SELECT * FROM insumos WHERE id = ?', [id]);
}

export function eliminarInsumo(id) {
  const { changes } = run('DELETE FROM insumos WHERE id = ?', [id]);
  if (!changes) throw noEncontrado('Insumo inexistente');
  return { ok: true };
}
