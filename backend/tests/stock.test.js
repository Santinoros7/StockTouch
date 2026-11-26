// Tests unitarios de la lógica de stock (sin socket HTTP, directo contra SQLite en memoria)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { initDb } from '../src/db.js';
import { seed } from '../src/seedData.js';
import {
  estadoInsumos, registrarCierre, registrarReposicion, procesarPedidosAutomaticos, listarPedidos,
} from '../src/services/stock.js';

beforeEach(() => {
  delete process.env.TWILIO_ACCOUNT_SID;
  initDb({ inMemory: true });
  seed('2026-10-10');
});

test('re-cerrar el mismo día después de una reposición preserva el orden cronológico', () => {
  const [vasos] = estadoInsumos(1, '2026-10-10');
  // 1) Cierre del día con 25% (125 vasos)
  registrarCierre(1, '2026-10-10', [{ insumoId: vasos.id, nivel: 25 }]);
  // 2) Llega reposición el mismo día (+500 vasos → stockActual = 625)
  registrarReposicion(vasos.id, '2026-10-10', 500);
  // 3) Se corrige el cierre del mismo día a 0% (0 vasos), la reposición posterior sigue sumando (+500)
  registrarCierre(1, '2026-10-10', [{ insumoId: vasos.id, nivel: 0 }]);

  const actualizado = estadoInsumos(1, '2026-10-10').find((i) => i.id === vasos.id);
  assert.equal(actualizado.stockActual, 500);
});

test('procesarPedidosAutomaticos concurrente no duplica pedidos para el mismo insumo', async () => {
  const insumos = estadoInsumos(1, '2026-10-10');
  const items = insumos.map((i) => ({ insumoId: i.id, nivel: i.nombre === 'Vasos' ? 0 : i.ultimoNivel }));
  registrarCierre(1, '2026-10-10', items);

  const [res1, res2] = await Promise.all([
    procesarPedidosAutomaticos(1, '2026-10-10'),
    procesarPedidosAutomaticos(1, '2026-10-10'),
  ]);

  const totalVasos = [...res1, ...res2].filter((p) => p.insumo === 'Vasos');
  assert.equal(totalVasos.length, 1);

  const pedidosVasos = listarPedidos(1).filter((p) => p.insumo_nombre === 'Vasos');
  assert.equal(pedidosVasos.length, 1);
  assert.equal(pedidosVasos[0].estado, 'enviado');
});
