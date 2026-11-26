// Test de punta a punta de la API (base en memoria, WhatsApp simulado)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initDb } from '../src/db.js';
import { seed } from '../src/seedData.js';
import { crearServidor } from '../src/app.js';
import { calcularFirmaTwilio } from '../src/services/seguridad.js';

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

test('ABM de proveedores e insumos + pedido manual + historial de cierres', async () => {
  // Crear proveedor
  const prov = await api('/proveedores', {
    method: 'POST',
    body: { nombre: 'Hielos Demo', whatsapp: '+5491199998888', diasEntrega: 1 },
  });
  assert.equal(prov.status, 201);

  // Crear insumo asociado
  const ins = await api('/locales/1/insumos', {
    method: 'POST',
    body: {
      nombre: 'Hielo',
      icono: 'hielo',
      unidad: 'kg',
      capacidad: 20,
      cantidadPedido: 20,
      margenDias: 1,
      proveedorId: prov.data.id,
    },
  });
  assert.equal(ins.status, 201);

  // Editar insumo
  const upd = await api(`/insumos/${ins.data.id}`, { method: 'PUT', body: { capacidad: 30 } });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.capacidad, 30);

  // Pedido manual por WhatsApp
  const ped = await api(`/insumos/${ins.data.id}/pedidos`, { method: 'POST', body: {} });
  assert.equal(ped.status, 201);
  assert.equal(ped.data.estado, 'enviado');

  // No permite duplicar pedido manual si ya hay uno pendiente
  const dup = await api(`/insumos/${ins.data.id}/pedidos`, { method: 'POST', body: {} });
  assert.equal(dup.status, 400);

  // Historial de cierres e historialNiveles
  const cierres = await api('/locales/1/cierres');
  assert.equal(cierres.status, 200);
  assert.ok(cierres.data.length >= 5);

  const listado = await api('/locales/1/insumos');
  assert.ok(Array.isArray(listado.data[0].historialNiveles));

  // Borrar insumo y proveedor creados
  assert.equal((await api(`/insumos/${ins.data.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await api(`/proveedores/${prov.data.id}`, { method: 'DELETE' })).status, 200);
});

test('multi-turno, multi-sucursal, arqueos persistentes, KPIs, CSV, webhook Twilio y AUTH_ESTRICTA', async () => {
  // 1) Multi-turno: cierre mañana y noche el mismo día coexisten
  const { data: insumos } = await api('/locales/1/insumos');
  const hoy = (await api('/health')).data.hoy;
  const items = insumos.map((i) => ({ insumoId: i.id, nivel: i.nombre === 'Leche' ? 0 : 100 }));
  assert.equal((await api('/locales/1/cierres', { method: 'POST', body: { fecha: hoy, turno: 'mañana', responsable: 'Ana', items } })).status, 201);
  assert.equal((await api('/locales/1/cierres', { method: 'POST', body: { fecha: hoy, turno: 'noche', responsable: 'Luis', items } })).status, 201);
  const { data: cierres } = await api('/locales/1/cierres');
  assert.ok(cierres.some((c) => c.fecha === hoy && c.turno === 'mañana' && c.responsable === 'Ana'));
  assert.ok(cierres.some((c) => c.fecha === hoy && c.turno === 'noche' && c.responsable === 'Luis'));

  // 2) Webhook Twilio (x-www-form-urlencoded) confirma el pedido de Leche (+5491100000002)
  const wh = await fetch(`${base}/webhooks/twilio`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ From: 'whatsapp:+5491100000002', Body: 'OK confirmado, sale mañana!' }),
  });
  assert.equal(wh.status, 200);
  const { data: pedidos } = await api('/locales/1/pedidos');
  const pedidoLeche = pedidos.find((p) => p.insumo_nombre === 'Leche');
  assert.equal(pedidoLeche.estado, 'confirmado');
  assert.match(pedidoLeche.respuesta_proveedor, /confirmado/i);

  // 3) Arqueos persistentes + KPIs + CSV
  const arq = await api('/locales/1/arqueos', {
    method: 'POST',
    body: { turno: 'noche', fondoInicial: 10000, ventasEfectivo: 50000, gastosCaja: 2000, esperado: 58000, real: 57500, notas: 'Falta vuelto' },
  });
  assert.equal(arq.status, 201);
  assert.equal(arq.data.diferencia, -500);

  const { data: resumen } = await api('/locales/1/resumen');
  assert.ok(resumen.valorTotalStock > 0);
  assert.equal(resumen.pedidosConfirmados >= 1, true);

  const csvRes = await fetch(`${base}/locales/1/export?tipo=stock`);
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers.get('content-type'), /text\/csv/);
  assert.match(await csvRes.text(), /Insumo,Estado,Stock Actual/);

  // 4) Multi-sucursal + AUTH_ESTRICTA
  process.env.AUTH_ESTRICTA = 'true';
  try {
    // Sin token → 401
    const sinAuth = await api('/locales', { method: 'POST', body: { nombre: 'Sucursal Palermo' } });
    assert.equal(sinAuth.status, 401);

    // PIN inválido → 401
    assert.equal((await api('/auth/login', { method: 'POST', body: { localId: 1, pin: '9999' } })).status, 401);

    // PIN válido → devuelve Bearer token y habilita gestión
    const login = await api('/auth/login', { method: 'POST', body: { localId: 1, pin: '1234' } });
    assert.equal(login.status, 200);
    assert.ok(login.data.token);

    const creada = await fetch(`${base}/locales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.data.token}` },
      body: JSON.stringify({ nombre: 'Café Al Paso · Palermo', direccion: 'Honduras 4820' }),
    });
    assert.equal(creada.status, 201);
  } finally {
    delete process.env.AUTH_ESTRICTA;
  }
});

test('seguridad y rendimiento: bootstrap gzip, headers de seguridad, backup, auditoría, firma Twilio y rate limit', async () => {
  // 1) Bootstrap + security headers + gzip + Cache-Control: no-store
  const bootRes = await fetch(`${base}/bootstrap?localId=1`, { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(bootRes.status, 200);
  assert.equal(bootRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(bootRes.headers.get('x-frame-options'), 'DENY');
  assert.equal(bootRes.headers.get('cache-control'), 'no-store');
  assert.equal(bootRes.headers.get('content-encoding'), 'gzip');
  const boot = await bootRes.json();
  assert.ok(boot.local && boot.insumos.length > 0 && boot.resumen && Array.isArray(boot.auditoria));

  // 2) Backup JSON no expone pin_hash
  const bakRes = await fetch(`${base}/backup`);
  assert.equal(bakRes.status, 200);
  const bak = await bakRes.json();
  assert.equal(bak.locales[0].pin_hash, undefined);

  // 3) Firma criptográfica X-Twilio-Signature (403 si es falsa, 200 si es válida)
  process.env.TWILIO_VALIDAR_FIRMA = 'true';
  process.env.TWILIO_AUTH_TOKEN = 'twilio-secret-token';
  process.env.PUBLIC_URL = 'https://stocktouch.example.com';
  try {
    const params = { From: 'whatsapp:+5491100000002', Body: 'OK sale' };
    const falsa = await fetch(`${base}/webhooks/twilio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': 'firma-trucha' },
      body: new URLSearchParams(params),
    });
    assert.equal(falsa.status, 403);

    const firmaOk = calcularFirmaTwilio('https://stocktouch.example.com/api/webhooks/twilio', params, 'twilio-secret-token');
    const valida = await fetch(`${base}/webhooks/twilio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': firmaOk },
      body: new URLSearchParams(params),
    });
    assert.equal(valida.status, 200);
  } finally {
    delete process.env.TWILIO_VALIDAR_FIRMA;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.PUBLIC_URL;
  }

  // 4) Rate limiting en login de PIN (tras exceder el límite devuelve 429 + Retry-After)
  let statusFinal = 0;
  for (let i = 0; i < 10; i++) {
    const r = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.77' },
      body: JSON.stringify({ localId: 1, pin: '0000' }),
    });
    statusFinal = r.status;
    if (statusFinal === 429) {
      assert.ok(Number(r.headers.get('retry-after')) >= 1);
      break;
    }
  }
  assert.equal(statusFinal, 429);

  // 5) Auditoría registra eventos de seguridad
  const { data: audit } = await api('/locales/1/auditoria');
  assert.ok(audit.some((e) => e.accion === 'auth.fallido'));
});

test('multi-tienda (registro, login, aislamiento 403) + cuota diaria IA (402) + compra de packs y plan Pro', async () => {
  // 1) Registro de nueva tienda cliente
  const reg = await api('/tiendas/registro', {
    method: 'POST',
    body: {
      nombreComercial: 'Tostadores Norte',
      email: 'hola@tostadoresnorte.com',
      password: 'miClaveSegura123',
      nombreLocal: 'Sucursal Belgrano',
    },
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.data.token);
  assert.equal(reg.data.tienda.plan, 'starter');
  const tokenB = reg.data.token;
  const localB = reg.data.localId;

  // Email duplicado → 409; contraseña inválida → 401
  assert.equal(
    (await api('/tiendas/registro', {
      method: 'POST',
      body: { nombreComercial: 'Otra', email: 'hola@tostadoresnorte.com', password: 'otraClave123' },
    })).status,
    409
  );
  assert.equal(
    (await api('/tiendas/login', {
      method: 'POST',
      body: { email: 'hola@tostadoresnorte.com', password: 'incorrecta' },
    })).status,
    401
  );

  // 2) Aislamiento multi-tenant: la tienda B NO puede acceder al local 1 de la tienda A (403)
  const ajeno = await fetch(`${base}/locales/1/insumos`, { headers: { Authorization: `Bearer ${tokenB}` } });
  assert.equal(ajeno.status, 403);

  // Bootstrap de tienda B devuelve SOLO su local
  const bootB = await (await fetch(`${base}/bootstrap`, { headers: { Authorization: `Bearer ${tokenB}` } })).json();
  assert.equal(bootB.tienda.email, 'hola@tostadoresnorte.com');
  assert.equal(bootB.locales.length, 1);
  assert.equal(bootB.locales[0].id, localB);
  assert.equal(bootB.cuotaIA.limiteDiario, 5);
  assert.equal(bootB.cuotaIA.creditosExtra, 3);

  // 3) Consumir las 8 preguntas disponibles (5 diarias + 3 bienvenida) → la 9na devuelve 402
  for (let i = 0; i < 8; i++) {
    const r = await fetch(`${base}/ia/ayuda`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ localId: localB, pregunta: '¿Cómo usar la app?' }),
    });
    assert.equal(r.status, 200, `consulta ${i + 1}`);
  }

  const agotada = await fetch(`${base}/ia/ayuda`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ localId: localB, pregunta: 'Una más' }),
  });
  assert.equal(agotada.status, 402);
  const agotadaData = await agotada.json();
  assert.equal(agotadaData.cuotaAgotada, true);
  assert.equal(agotadaData.cuotaIA.disponiblesTotal, 0);

  // 4) Comprar Pack x3 preguntas ($1.500) → vuelve a responder 200 y quedan 2 créditos extra
  const compraPack = await fetch(`${base}/billing/comprar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ packId: 'pack_3' }),
  });
  assert.equal(compraPack.status, 201);
  const compraData = await compraPack.json();
  assert.equal(compraData.cuota.creditosExtra, 3);

  const postCompra = await fetch(`${base}/ia/ayuda`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ localId: localB, pregunta: 'Proponeme recetas con mi stock' }),
  });
  assert.equal(postCompra.status, 200);
  const postData = await postCompra.json();
  assert.equal(postData.origenCuota, 'credito_extra');
  assert.equal(postData.cuotaIA.creditosExtra, 2);

  // 5) Upgrade a Plan Pro → sube límite diario a 25
  const upgrade = await fetch(`${base}/billing/comprar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
    body: JSON.stringify({ planId: 'pro' }),
  });
  assert.equal(upgrade.status, 201);
  assert.equal((await upgrade.json()).cuota.limiteDiario, 25);
});
