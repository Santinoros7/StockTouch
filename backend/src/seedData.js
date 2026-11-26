// Datos de demo comerciales: Café Al Paso (con costos unitarios, 5 días de historial y arqueos previos)
import { run, resetDb } from './db.js';
import { sumarDias, nivelACantidad } from './services/burnRate.js';
import { hashPin, hashSecreto } from './services/auth.js';

const PROVEEDORES = [
  { key: 'packaging', nombre: 'Packaging Express', whatsapp: '+5491100000001', dias_entrega: 1 },
  { key: 'lacteos', nombre: 'Lácteos La Granja', whatsapp: '+5491100000002', dias_entrega: 1 },
  { key: 'tostadero', nombre: 'Tostadero del Sur', whatsapp: '+5491100000003', dias_entrega: 2 },
  { key: 'almacen', nombre: 'Almacén Mayorista', whatsapp: '+5491100000004', dias_entrega: 2 },
  { key: 'panaderia', nombre: 'Panadería Don Julio', whatsapp: '+5491100000005', dias_entrega: 1 },
];

// historial: niveles de cierre de los últimos 5 días (del más viejo a ayer)
const INSUMOS = [
  { nombre: 'Vasos', icono: 'vasos', unidad: 'vasos', capacidad: 500, cantidad_pedido: 500, costo_unitario: 45, prov: 'packaging', historial: [100, 100, 100, 100, 50] },
  { nombre: 'Tapas', icono: 'tapas', unidad: 'tapas', capacidad: 500, cantidad_pedido: 500, costo_unitario: 28, prov: 'packaging', historial: [100, 50, 100, 100, 100], repo: 2 },
  { nombre: 'Leche', icono: 'leche', unidad: 'litros', capacidad: 24, cantidad_pedido: 24, costo_unitario: 1450, prov: 'lacteos', historial: [25, 100, 100, 100, 50], repo: 1 },
  { nombre: 'Café en grano', icono: 'cafe', unidad: 'kg', capacidad: 10, cantidad_pedido: 10, costo_unitario: 24000, prov: 'tostadero', historial: [100, 50, 100, 100, 100], repo: 2 },
  { nombre: 'Azúcar', icono: 'azucar', unidad: 'sobres', capacidad: 1000, cantidad_pedido: 1000, costo_unitario: 12, prov: 'almacen', historial: [100, 100, 100, 100, 100] },
  { nombre: 'Servilletas', icono: 'servilletas', unidad: 'servilletas', capacidad: 2000, cantidad_pedido: 2000, costo_unitario: 6, prov: 'packaging', historial: [100, 50, 100, 100, 100], repo: 2 },
  { nombre: 'Bolsas', icono: 'bolsas', unidad: 'bolsas', capacidad: 300, cantidad_pedido: 300, costo_unitario: 65, prov: 'packaging', historial: [100, 100, 100, 100, 100] },
  { nombre: 'Medialunas', icono: 'medialunas', unidad: 'unidades', capacidad: 60, cantidad_pedido: 60, costo_unitario: 380, prov: 'panaderia', margen_dias: 0, historial: [100, 50, 100, 50, 100], repos: [2, 4] },
];

export function seed(hoy = new Date().toLocaleDateString('en-CA')) {
  resetDb();
  const tiendaId = run(
    `INSERT INTO tiendas (nombre_comercial, email, password_hash, plan, cuota_diaria, creditos_ia)
     VALUES (?, ?, ?, 'starter', 5, 2)`,
    ['Café Al Paso S.R.L.', 'demo@stocktouch.app', hashSecreto('stocktouch123')]
  ).lastId;

  const pinHash = hashPin('1234');
  const localId = run(
    'INSERT INTO locales (tienda_id, nombre, direccion, pin_hash) VALUES (?, ?, ?, ?)',
    [tiendaId, 'Café Al Paso · Centro', 'Av. Corrientes 1420', pinHash]
  ).lastId;

  const provIds = {};
  for (const p of PROVEEDORES) {
    provIds[p.key] = run('INSERT INTO proveedores (tienda_id, nombre, whatsapp, dias_entrega) VALUES (?, ?, ?, ?)', [
      tiendaId, p.nombre, p.whatsapp, p.dias_entrega,
    ]).lastId;
  }

  const dias = INSUMOS[0].historial.length;
  const fechas = Array.from({ length: dias }, (_, i) => sumarDias(hoy, i - dias)); // [-5 ... -1]
  const cierreIds = fechas.map((f) =>
    run(`INSERT INTO cierres (local_id, fecha, turno, responsable) VALUES (?, ?, 'noche', 'Turno cierre')`, [localId, f]).lastId
  );

  INSUMOS.forEach((ins, orden) => {
    const insumoId = run(
      `INSERT INTO insumos (local_id, proveedor_id, nombre, icono, unidad, capacidad, cantidad_pedido, costo_unitario, margen_dias, orden)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        localId, provIds[ins.prov], ins.nombre, ins.icono, ins.unidad,
        ins.capacidad, ins.cantidad_pedido, ins.costo_unitario, ins.margen_dias ?? 1, orden,
      ]
    ).lastId;

    const diasRepo = ins.repos ?? (ins.repo !== undefined ? [ins.repo] : []);
    ins.historial.forEach((nivel, i) => {
      if (diasRepo.includes(i)) {
        run(`INSERT INTO registros_stock (insumo_id, tipo, fecha, cantidad) VALUES (?, 'reposicion', ?, ?)`, [
          insumoId, fechas[i], ins.cantidad_pedido,
        ]);
      }
      run(
        `INSERT INTO registros_stock (insumo_id, cierre_id, tipo, fecha, nivel, cantidad) VALUES (?, ?, 'cierre', ?, ?, ?)`,
        [insumoId, cierreIds[i], fechas[i], nivel, nivelACantidad(nivel, ins.capacidad)]
      );
    });
  });

  // Arqueos previos de ejemplo para que el asistente y el historial ya detecten patrones reales
  const arqueosDemo = [
    { fecha: fechas[2], fondo: 15000, ventas: 62000, gastos: 4500, real: 72500, notas: 'Cierre sin novedades' },
    { fecha: fechas[3], fondo: 15000, ventas: 74000, gastos: 6000, real: 81500, notas: 'Faltaron $1.500 (posible vuelto)' },
    { fecha: fechas[4], fondo: 15000, ventas: 81000, gastos: 5000, real: 91000, notas: 'Caja cuadrada' },
  ];
  for (const a of arqueosDemo) {
    const esperado = a.fondo + a.ventas - a.gastos;
    run(
      `INSERT INTO arqueos_caja (local_id, fecha, turno, fondo_inicial, ventas_efectivo, gastos_caja, esperado, real, diferencia, notas)
       VALUES (?, ?, 'noche', ?, ?, ?, ?, ?, ?, ?)`,
      [localId, a.fecha, a.fondo, a.ventas, a.gastos, esperado, a.real, a.real - esperado, a.notas]
    );
  }

  return localId;
}
