// Test de punta a punta de la API (base en memoria, WhatsApp simulado)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initDb } from '../src/db.js';
import { seed } from '../src/seedData.js';
import { crearServidor } from '../src/app.js';

let server;
let base;

before(async () => {
  delete process.env.TWILIO_ACCOUNT_SID;
  delete process.env.GEMINI_API_KEY;
  delete process.env.CORS_ORIGIN;
  initDb({ inMemory: true });
  seed();
  server = crearServidor().listen(0);
  await new Promise((ok) => server.once('listening', ok));
  base = `http://localhost:${server.address().port}/api`;
});
after(() => server.close());

const api = async (path, opts = {}) => {
  const res = await fetch(base + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: res.status, data: await res.json() };
};

test('flujo completo: cierre → pedido automático → reposición', async () => {
  const { data: insumos } = await api('/locales/1/insumos');
  assert.equal(insumos.length, 8);
  assert.ok(insumos.every((i) => i.burnRate !== null), 'todos tienen burn rate por el historial de demo');

  // Cierre: los vasos quedan vacíos, el resto igual que ayer
  const items = insumos.map((i) => ({ insumoId: i.id, nivel: i.nombre === 'Vasos' ? 0 : i.ultimoNivel }));
  const cierre = await api('/locales/1/cierres', { method: 'POST', body: { items } });
  assert.equal(cierre.status, 201);

  const vasos = cierre.data.insumos.find((i) => i.nombre === 'Vasos');
  assert.equal(vasos.estado, 'critico');
  assert.ok(cierre.data.pedidos.some((p) => p.insumo === 'Vasos' && p.canal === 'simulado'));

  // Repetir el cierre no duplica pedidos (ya hay uno pendiente)
  const repetido = await api('/locales/1/cierres', { method: 'POST', body: { items } });
  assert.ok(!repetido.data.pedidos.some((p) => p.insumo === 'Vasos'));

  // Llega el pedido
  const repo = await api(`/insumos/${vasos.id}/reposiciones`, { method: 'POST', body: {} });
  assert.equal(repo.status, 201);
  const { data: despues } = await api('/locales/1/insumos');
  const vasos2 = despues.find((i) => i.nombre === 'Vasos');
  assert.equal(vasos2.stockActual, 500);
  assert.equal(vasos2.pedidoPendiente, false);

  const { data: pedidos } = await api('/locales/1/pedidos');
  assert.ok(pedidos.find((p) => p.insumo_nombre === 'Vasos').estado === 'recibido');
});

test('rechaza niveles inválidos (solo 0, 25, 50, 100)', async () => {
  const r = await api('/locales/1/cierres', { method: 'POST', body: { items: [{ insumoId: 1, nivel: 37 }] } });
  assert.equal(r.status, 400);
});

test('el asistente diagnostica faltante de caja y stock en riesgo (motor local)', async () => {
  const r = await api('/ia/ayuda', {
    method: 'POST',
    body: { localId: 1, pregunta: 'Revisar cierre y stock', datosCaja: { esperado: 45000, real: 41500, gastos: 3000 } },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.modo, 'local');
  assert.match(r.data.respuesta, /FALTANTE DE CAJA/i);
  assert.match(r.data.respuesta, /PRIORIDAD DE REPOSICIÓN/i);
});

test('el asistente rechaza preguntas larguísimas', async () => {
  const r = await api('/ia/ayuda', { method: 'POST', body: { localId: 1, pregunta: 'a'.repeat(501) } });
  assert.equal(r.status, 400);
});

test('local o insumo inexistente → 404, id inválido → 400', async () => {
  assert.equal((await api('/locales/999/insumos')).status, 404);
  assert.equal((await api('/locales/abc/insumos')).status, 400);
  assert.equal((await api('/insumos/999/reposiciones', { method: 'POST', body: {} })).status, 404);
});

test('rechaza nivel null (Number(null) sería 0 = "vacío")', async () => {
  const r = await api('/locales/1/cierres', { method: 'POST', body: { items: [{ insumoId: 1, nivel: null }] } });
  assert.equal(r.status, 400);
});

test('rechaza insumos repetidos en un mismo cierre', async () => {
  const items = [{ insumoId: 1, nivel: 100 }, { insumoId: 1, nivel: 0 }];
  assert.equal((await api('/locales/1/cierres', { method: 'POST', body: { items } })).status, 400);
});

test('rechaza reposiciones con cantidad inválida', async () => {
  for (const cantidad of [0, -5, 'mucho']) {
    const r = await api('/insumos/1/reposiciones', { method: 'POST', body: { cantidad } });
    assert.equal(r.status, 400, `cantidad ${cantidad}`);
  }
});

test('JSON roto → 400 y no 500', async () => {
  const res = await fetch(`${base}/locales/1/cierres`, { method: 'POST', body: '{roto' });
  assert.equal(res.status, 400);
});

test('el reinicio de la demo se puede desactivar', async () => {
  process.env.PERMITIR_RESET_DEMO = 'false';
  try {
    assert.equal((await api('/demo/reset', { method: 'POST' })).status, 403);
    assert.equal((await api('/health')).data.resetDemo, false);
  } finally {
    delete process.env.PERMITIR_RESET_DEMO;
  }
  assert.equal((await api('/demo/reset', { method: 'POST' })).status, 200);
});

test('sin CORS_ORIGIN no se habilita CORS para cualquiera', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});
