// Motor comercial SaaS: cuota diaria de preguntas IA, packs de créditos y planes mensuales.
import { all, get, run, transaction } from '../db.js';
import { HttpError, pedidoInvalido } from '../errores.js';

export const PLANES_SAAS = Object.freeze([
  {
    id: 'starter',
    nombre: 'Starter',
    precioMensualArs: 0,
    cuotaDiaria: 5,
    maxSucursales: 1,
    destacado: false,
    beneficios: ['1 sucursal', '5 consultas IA por día', 'Cierre táctil offline + Arqueo de caja'],
  },
  {
    id: 'pro',
    nombre: 'Pro',
    precioMensualArs: 24900,
    cuotaDiaria: 25,
    maxSucursales: 3,
    destacado: true,
    beneficios: ['Hasta 3 sucursales', '25 consultas IA por día', 'WhatsApp automático + Recetas y costeo + Excel CSV'],
  },
  {
    id: 'empresa',
    nombre: 'Empresa',
    precioMensualArs: 59900,
    cuotaDiaria: 100,
    maxSucursales: 99,
    destacado: false,
    beneficios: ['Sucursales ilimitadas', '100 consultas IA por día', 'Auditoría completa + Backup JSON + Prioridad'],
  },
]);

export const PACKS_IA = Object.freeze([
  {
    id: 'pack_1',
    nombre: '1 pregunta extra',
    creditos: 1,
    precioArs: 600,
    ahorro: null,
    destacado: false,
    descripcion: 'Para resolver una duda urgente hoy mismo.',
  },
  {
    id: 'pack_3',
    nombre: 'Pack x3 preguntas',
    creditos: 3,
    precioArs: 1500,
    ahorro: '17% OFF',
    destacado: false,
    descripcion: '$500 por consulta · No vencen.',
  },
  {
    id: 'pack_10',
    nombre: 'Pack x10 preguntas',
    creditos: 10,
    precioArs: 4200,
    ahorro: '30% OFF',
    destacado: true,
    descripcion: '$420 por consulta · Más elegido · No vencen.',
  },
  {
    id: 'pack_30',
    nombre: 'Pack x30 preguntas',
    creditos: 30,
    precioArs: 10500,
    ahorro: '42% OFF',
    destacado: false,
    descripcion: '$350 por consulta · Ideal para varios turnos.',
  },
]);

export function catalogoComercial() {
  return { moneda: 'ARS', planes: PLANES_SAAS, packs: PACKS_IA };
}

/** Estado actual de la cuota diaria y créditos extra de una tienda. */
export function estadoCuotaIA(tiendaId, hoy) {
  const tienda = get('SELECT id, plan, cuota_diaria, creditos_ia FROM tiendas WHERE id = ?', [tiendaId]);
  if (!tienda) return { plan: 'starter', limiteDiario: 5, usadasHoy: 0, restantesHoy: 5, creditosExtra: 0, disponiblesTotal: 5 };

  const uso = get('SELECT usadas FROM ia_uso_diario WHERE tienda_id = ? AND fecha = ?', [tiendaId, hoy]);
  const usadasHoy = uso?.usadas ?? 0;
  const restantesHoy = Math.max(0, tienda.cuota_diaria - usadasHoy);
  const creditosExtra = Math.max(0, tienda.creditos_ia ?? 0);

  return {
    plan: tienda.plan,
    limiteDiario: tienda.cuota_diaria,
    usadasHoy,
    restantesHoy,
    creditosExtra,
    disponiblesTotal: restantesHoy + creditosExtra,
  };
}

/**
 * Consume atómicamente 1 consulta IA:
 * 1) Primero usa cuota diaria gratuita del plan.
 * 2) Si se agotó el límite del día, descuenta 1 crédito extra comprado.
 * 3) Si no quedan ni cuota ni créditos, lanza HTTP 402 (Payment Required).
 */
export function consumirConsultaIA(tiendaId, hoy) {
  return transaction(() => {
    const tienda = get('SELECT id, plan, cuota_diaria, creditos_ia FROM tiendas WHERE id = ?', [tiendaId]);
    if (!tienda) throw pedidoInvalido('Tienda inexistente');

    const uso = get('SELECT usadas FROM ia_uso_diario WHERE tienda_id = ? AND fecha = ?', [tiendaId, hoy]);
    const usadas = uso?.usadas ?? 0;

    if (usadas < tienda.cuota_diaria) {
      if (uso) {
        run('UPDATE ia_uso_diario SET usadas = usadas + 1 WHERE tienda_id = ? AND fecha = ?', [tiendaId, hoy]);
      } else {
        run('INSERT INTO ia_uso_diario (tienda_id, fecha, usadas) VALUES (?, ?, 1)', [tiendaId, hoy]);
      }
      return { origen: 'cuota_diaria', cuota: estadoCuotaIA(tiendaId, hoy) };
    }

    if ((tienda.creditos_ia ?? 0) > 0) {
      run('UPDATE tiendas SET creditos_ia = creditos_ia - 1 WHERE id = ?', [tiendaId]);
      return { origen: 'credito_extra', cuota: estadoCuotaIA(tiendaId, hoy) };
    }

    const err = new HttpError(
      402,
      `Alcanzaste tu límite de ${tienda.cuota_diaria} preguntas IA de hoy. Comprá un pack desde $600 o pasate a Plan Pro para seguir consultando.`
    );
    err.cuotaAgotada = true;
    throw err;
  });
}

/** Devuelve 1 consulta si hubo un fallo total del backend (nunca cobrar por un error técnico). */
export function reembolsarConsultaIA(tiendaId, hoy, origen) {
  if (origen === 'credito_extra') {
    run('UPDATE tiendas SET creditos_ia = creditos_ia + 1 WHERE id = ?', [tiendaId]);
  } else if (origen === 'cuota_diaria') {
    run('UPDATE ia_uso_diario SET usadas = MAX(0, usadas - 1) WHERE tienda_id = ? AND fecha = ?', [tiendaId, hoy]);
  }
}

/** Compra un pack de preguntas extra o cambia el plan mensual de la tienda. */
export function procesarCompra(tiendaId, { packId, planId, metodo = 'mercadopago_demo' }, hoy) {
  const metodoLimpio = typeof metodo === 'string' && metodo.trim() ? metodo.trim().slice(0, 40) : 'mercadopago_demo';

  if (packId) {
    const pack = PACKS_IA.find((p) => p.id === packId);
    if (!pack) throw pedidoInvalido('Pack de preguntas inexistente');

    return transaction(() => {
      run('UPDATE tiendas SET creditos_ia = creditos_ia + ? WHERE id = ?', [pack.creditos, tiendaId]);
      const { lastId } = run(
        `INSERT INTO compras_ia (tienda_id, tipo, item_id, descripcion, creditos, monto_ars, metodo, estado)
         VALUES (?, 'pack', ?, ?, ?, ?, ?, 'aprobado')`,
        [tiendaId, pack.id, pack.nombre, pack.creditos, pack.precioArs, metodoLimpio]
      );
      return {
        ok: true,
        compra: get('SELECT * FROM compras_ia WHERE id = ?', [lastId]),
        cuota: estadoCuotaIA(tiendaId, hoy),
      };
    });
  }

  if (planId) {
    const plan = PLANES_SAAS.find((p) => p.id === planId);
    if (!plan) throw pedidoInvalido('Plan inexistente');

    return transaction(() => {
      run('UPDATE tiendas SET plan = ?, cuota_diaria = ? WHERE id = ?', [plan.id, plan.cuotaDiaria, tiendaId]);
      const { lastId } = run(
        `INSERT INTO compras_ia (tienda_id, tipo, item_id, descripcion, creditos, monto_ars, metodo, estado)
         VALUES (?, 'plan', ?, ?, 0, ?, ?, 'aprobado')`,
        [tiendaId, plan.id, `Plan ${plan.nombre} (${plan.cuotaDiaria} consultas IA/día)`, plan.precioMensualArs, metodoLimpio]
      );
      return {
        ok: true,
        compra: get('SELECT * FROM compras_ia WHERE id = ?', [lastId]),
        cuota: estadoCuotaIA(tiendaId, hoy),
      };
    });
  }

  throw pedidoInvalido('Indicá un packId o un planId para continuar');
}

export function listarCompras(tiendaId, limite = 20) {
  return all('SELECT * FROM compras_ia WHERE tienda_id = ? ORDER BY id DESC LIMIT ?', [tiendaId, limite]);
}
