// Arqueo de caja: lo que DEBERÍA haber en el cajón vs. lo que HAY.
import { useEffect, useState } from 'react';
import { pesos } from '../../utils/formato.js';

const CLAVE = 'stocktouch:arqueo';
const VACIO = { fondoInicial: '', ventasEfectivo: '', gastosCaja: '', esperadoManual: '', real: '' };

const aNumero = (v) => (v === '' ? null : Number(v));

/** Estado del arqueo, guardado en la tablet para no perderlo si se recarga la página. */
export function useArqueo() {
  const [valores, setValores] = useState(() => {
    try {
      return { ...VACIO, ...JSON.parse(localStorage.getItem(CLAVE) || '{}') };
    } catch {
      return VACIO;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(valores));
    } catch {
      /* almacenamiento bloqueado: seguimos igual */
    }
  }, [valores]);

  const { fondoInicial, ventasEfectivo, gastosCaja, esperadoManual, real } = valores;

  // Si cargó el desglose, el esperado se calcula solo; si no, se usa el que dice el sistema de ventas
  const usaDesglose = fondoInicial !== '' || ventasEfectivo !== '' || gastosCaja !== '';
  const esperado = usaDesglose
    ? (aNumero(fondoInicial) ?? 0) + (aNumero(ventasEfectivo) ?? 0) - (aNumero(gastosCaja) ?? 0)
    : aNumero(esperadoManual);
  const contado = aNumero(real);
  const completo = esperado !== null && contado !== null;
  const diferencia = completo ? contado - esperado : null;
  const hayAlgo = Object.values(valores).some((v) => v !== '');

  return {
    valores,
    cambiar: (campo, valor) => setValores((prev) => ({ ...prev, [campo]: valor })),
    limpiar: () => setValores(VACIO),
    usaDesglose,
    esperado,
    diferencia,
    hayAlgo,
    datosCaja: completo ? { esperado, real: contado, gastos: aNumero(gastosCaja) ?? 0, diferencia } : undefined,
  };
}

function Campo({ etiqueta, signo, valor, onChange, placeholder, disabled }) {
  return (
    <label className="campo">
      <span className="campo__etiqueta">
        {signo && <span className="campo__signo">{signo}</span>}
        {etiqueta}
      </span>
      <span className="campo__caja">
        <span className="campo__prefijo">$</span>
        <input
          className="campo__input"
          type="number"
          inputMode="decimal"
          min="0"
          placeholder={placeholder}
          value={valor}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
    </label>
  );
}

export default function ArqueoCaja({ arqueo }) {
  const { valores, cambiar, limpiar, usaDesglose, esperado, diferencia, hayAlgo } = arqueo;
  const estado = diferencia === null ? null : diferencia === 0 ? 'ok' : diferencia < 0 ? 'falta' : 'sobra';

  return (
    <div className="tarjeta">
      <div className="tarjeta__cabecera">
        <h2>Arqueo de caja</h2>
        {hayAlgo && (
          <button type="button" className="btn btn--fantasma btn--chico" onClick={limpiar}>
            Limpiar
          </button>
        )}
      </div>

      <div className="campos">
        <Campo
          signo="+"
          etiqueta="Fondo inicial"
          placeholder="10.000"
          valor={valores.fondoInicial}
          onChange={(v) => cambiar('fondoInicial', v)}
        />
        <Campo
          signo="+"
          etiqueta="Ventas en efectivo"
          placeholder="38.000"
          valor={valores.ventasEfectivo}
          onChange={(v) => cambiar('ventasEfectivo', v)}
        />
        <Campo
          signo="−"
          etiqueta="Gastos y retiros"
          placeholder="3.000"
          valor={valores.gastosCaja}
          onChange={(v) => cambiar('gastosCaja', v)}
        />
      </div>

      <div className="campos campos--dos separador">
        <Campo
          etiqueta={usaDesglose ? 'Esperado (calculado)' : 'Esperado según el sistema'}
          placeholder="45.000"
          valor={usaDesglose ? String(esperado) : valores.esperadoManual}
          disabled={usaDesglose}
          onChange={(v) => cambiar('esperadoManual', v)}
        />
        <Campo
          etiqueta="Contado en el cajón"
          placeholder="41.500"
          valor={valores.real}
          onChange={(v) => cambiar('real', v)}
        />
      </div>

      <div className={`balance ${estado ? `balance--${estado}` : ''}`} aria-live="polite">
        {estado === null && (
          <span className="texto-suave">Completá el esperado y lo contado para ver la diferencia.</span>
        )}
        {estado === 'ok' && (
          <>
            <strong>✓ Caja cuadrada</strong>
            <span>No falta ni sobra nada.</span>
          </>
        )}
        {estado === 'falta' && (
          <>
            <strong>Faltan {pesos(Math.abs(diferencia))}</strong>
            <span>Pedile al asistente qué revisar.</span>
          </>
        )}
        {estado === 'sobra' && (
          <>
            <strong>Sobran {pesos(diferencia)}</strong>
            <span>Puede ser un fondo o una venta sin fichar.</span>
          </>
        )}
      </div>
    </div>
  );
}
