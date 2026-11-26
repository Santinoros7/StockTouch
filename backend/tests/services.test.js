// Tests unitarios de servicios: catalogo (ABM), whatsapp y ai (incluyendo fallback ante error)
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { initDb } from '../src/db.js';
import { seed } from '../src/seedData.js';
import {
  listarProveedores, crearProveedor, actualizarProveedor, eliminarProveedor,
  crearInsumo, actualizarInsumo, eliminarInsumo,
} from '../src/services/catalogo.js';
import { armarMensaje, enviarWhatsapp } from '../src/services/whatsapp.js';
import { consultarAsistenteIA } from '../src/services/ai.js';

const fetchOriginal = globalThis.fetch;

beforeEach(() => {
  initDb({ inMemory: true });
  seed('2026-10-10');
});

afterEach(() => {
  globalThis.fetch = fetchOriginal;
  delete process.env.TWILIO_ACCOUNT_SID;
  delete process.env.TWILIO_AUTH_TOKEN;
  delete process.env.TWILIO_WHATSAPP_FROM;
  delete process.env.GEMINI_API_KEY;
});

test('ABM de proveedores: crear, editar, validar y borrar', () => {
  const inicial = listarProveedores().length;
  const nuevo = crearProveedor({ nombre: 'Hielos Sur', whatsapp: '+54 9 11 5555-6666', diasEntrega: 2 });
  assert.equal(nuevo.whatsapp, '+5491155556666');
  assert.equal(nuevo.dias_entrega, 2);
  assert.equal(listarProveedores().length, inicial + 1);

  const editado = actualizarProveedor(nuevo.id, { diasEntrega: 3 });
  assert.equal(editado.dias_entrega, 3);

  assert.throws(() => crearProveedor({ nombre: 'Malo', whatsapp: 'abc' }), { status: 400 });

  eliminarProveedor(nuevo.id);
  assert.equal(listarProveedores().length, inicial);
});

test('ABM de insumos: crear, editar, validar y borrar', () => {
  const [prov] = listarProveedores();
  const nuevo = crearInsumo(1, {
    nombre: 'Hielo en cubos',
    icono: 'hielo',
    unidad: 'kg',
    capacidad: 30,
    cantidadPedido: 20,
    margenDias: 1,
    proveedorId: prov.id,
  });
  assert.equal(nuevo.nombre, 'Hielo en cubos');
  assert.equal(nuevo.icono, 'hielo');

  const editado = actualizarInsumo(nuevo.id, { capacidad: 40, proveedorId: null });
  assert.equal(editado.capacidad, 40);
  assert.equal(editado.proveedor_id, null);

  assert.throws(() => crearInsumo(1, { nombre: 'X', unidad: 'u', capacidad: -5 }), { status: 400 });
  assert.throws(() => crearInsumo(1, { nombre: 'X', unidad: 'u', capacidad: 10, proveedorId: 9999 }), { status: 400 });

  eliminarInsumo(nuevo.id);
  assert.throws(() => eliminarInsumo(nuevo.id), { status: 404 });
});

test('whatsapp: arma mensaje claro y maneja respuesta real/error de Twilio', async () => {
  const texto = armarMensaje({
    local: { nombre: 'Café Al Paso' },
    proveedor: { nombre: 'Packaging Express' },
    insumo: { nombre: 'Vasos', cantidad_pedido: 500, unidad: 'vasos' },
    autonomiaDias: 0.4,
  });
  assert.match(texto, /500 vasos/);
  assert.match(texto, /Ya casi no nos queda/);

  process.env.TWILIO_ACCOUNT_SID = 'AC_TEST';
  process.env.TWILIO_AUTH_TOKEN = 'secret';
  process.env.TWILIO_WHATSAPP_FROM = 'whatsapp:+14155238886';

  globalThis.fetch = async () => ({ ok: true, json: async () => ({ sid: 'SM123' }) });
  const ok = await enviarWhatsapp('+5491100000001', texto);
  assert.equal(ok.canal, 'twilio');
  assert.equal(ok.estado, 'enviado');
  assert.match(ok.detalle, /SM123/);

  globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({ message: 'Auth failed' }) });
  const fail = await enviarWhatsapp('+5491100000001', texto);
  assert.equal(fail.estado, 'error');
  assert.equal(fail.detalle, 'Auth failed');
});

test('ai: usa Gemini cuando responde OK y hace fallback al motor local si falla', async () => {
  process.env.GEMINI_API_KEY = 'fake-key';

  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ candidates: [{ content: { parts: [{ text: 'Revisá los retiros en efectivo.' }] } }] }),
  });
  const resOk = await consultarAsistenteIA({
    pregunta: '¿Por qué falta plata?',
    datosCaja: { esperado: 10000, real: 9000, gastos: 0 },
    stockCritico: [],
  });
  assert.equal(resOk.modo, 'gemini');
  assert.match(resOk.respuesta, /retiros/);

  globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
  const resFallback = await consultarAsistenteIA({
    pregunta: '¿Por qué falta plata?',
    datosCaja: { esperado: 10000, real: 9000, gastos: 0 },
    stockCritico: [],
  });
  assert.equal(resFallback.modo, 'local');
  assert.ok(resFallback.aviso);
  assert.match(resFallback.respuesta, /FALTANTE DE CAJA/i);
});

test('ai local: entiende intención (presupuesto, insumo puntual, resumen y patrón de faltantes)', async () => {
  const insumos = [
    {
      nombre: 'Leche', estado: 'critico', stockActual: 6, unidad: 'litros', burnRate: 6,
      autonomiaDias: 1, tendencia: 'subiendo', valorStock: 8700, costoDiario: 8700,
      costoPedido: 34800, cantidadPedido: 24, proveedor: { nombre: 'Lácteos La Granja', diasEntrega: 1 },
      pedidoPendiente: false,
    },
  ];
  const arqueos = [
    { fecha: '2026-10-09', turno: 'noche', esperado: 50000, real: 48000, diferencia: -2000 },
    { fecha: '2026-10-08', turno: 'noche', esperado: 45000, real: 44000, diferencia: -1000 },
  ];

  const rInsumo = await consultarAsistenteIA({ pregunta: '¿Cómo viene la leche?', insumos });
  assert.match(rInsumo.respuesta, /DIAGNÓSTICO DE LECHE/i);
  assert.match(rInsumo.respuesta, /34\.800/);

  const rPresu = await consultarAsistenteIA({ pregunta: '¿Cuánto presupuesto necesito hoy?', insumos });
  assert.match(rPresu.respuesta, /PRESUPUESTO ESTIMADO HOY/i);
  assert.match(rPresu.respuesta, /Lácteos La Granja/);

  const rResumen = await consultarAsistenteIA({ pregunta: 'Armame un resumen para el dueño', insumos, arqueos, hoy: '2026-10-10' });
  assert.match(rResumen.respuesta, /PARTE EJECUTIVO/i);

  const rPatron = await consultarAsistenteIA({
    pregunta: 'Auditá mi caja',
    datosCaja: { esperado: 40000, real: 39000, gastos: 0 },
    insumos,
    arqueos,
  });
  assert.match(rPatron.respuesta, /PATRÓN DETECTADO/i);

  const rGuia = await consultarAsistenteIA({ pregunta: '¿Cómo funciona el Burn Rate y cómo usar la app?', insumos });
  assert.match(rGuia.respuesta, /GUÍA RÁPIDA DE STOCKTOUCH/i);

  const rRecetas = await consultarAsistenteIA({ pregunta: 'Proponeme recetas y combos con margen', insumos });
  assert.match(rRecetas.respuesta, /RECETAS Y COMBOS/i);
});
