// Arqueo de caja con guardado persistente en SQLite e historial de turnos anteriores.
import { useEffect, useState } from 'react';
import { pesos } from '../../utils/formato.js';

const CLAVE = 'stocktouch:arqueo';
const VACIO = { fondoInicial: '', ventasEfectivo: '', gastosCaja: '', esperadoManual: '', real: '', turno: 'noche', notas: '' };

const aNumero = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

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
      /* noop */
    }
  }, [valores]);

  const { fondoInicial, ventasEfectivo, gastosCaja, esperadoManual, real, turno, notas } = valores;
  const usaDesglose = fondoInicial !== '' || ventasEfectivo !== '' || gastosCaja !== '';
  const esperado = usaDesglose
    ? (aNumero(fondoInicial) ?? 0) + (aNumero(ventasEfectivo) ?? 0) - (aNumero(gastosCaja) ?? 0)
    : aNumero(esperadoManual);
  const contado = aNumero(real);
  const completo = esperado !== null && Number.isFinite(esperado) && contado !== null;
  const diferencia = completo ? contado - esperado : null;
  const hayAlgo = Object.entries(valores).some(([k, v]) => k !== 'turno' && v !== '');

  return {
    valores,
    cambiar: (campo, valor) => setValores((prev) => ({ ...prev, [campo]: valor })),
    limpiar: () => setValores(VACIO),
    usaDesglose,
    esperado,
    diferencia,
    hayAlgo,
    completo,
    datosCaja: completo
      ? {
          fondoInicial: aNumero(fondoInicial) ?? 0,
          ventasEfectivo: aNumero(ventasEfectivo) ?? 0,
          gastosCaja: aNumero(gastosCaja) ?? 0,
          gastos: aNumero(gastosCaja) ?? 0,
          esperado,
          real: contado,
          diferencia,
          turno,
          notas,
        }
      : undefined,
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

export default function ArqueoCaja({ arqueo, historial = [], online, onGuardar, onExportarCsv }) {
  const { valores, cambiar, limpiar, usaDesglose, esperado, diferencia, hayAlgo, completo, datosCaja } = arqueo;
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const estado = diferencia === null ? null : diferencia === 0 ? 'ok' : diferencia < 0 ? 'falta' : 'sobra';

  async function guardarEnHistorial() {
    if (!datosCaja || !onGuardar) return;
    setGuardando(true);
    setError(null);
    try {
      await onGuardar(datosCaja);
      limpiar();
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="tarjeta">
      <div className="tarjeta__cabecera">
        <h2>Arqueo de caja</h2>
        <div className="tarjeta__cabecera-der">
          <select
            className="select-chico"
            value={valores.turno}
            onChange={(e) => cambiar('turno', e.target.value)}
            aria-label="Turno del arqueo"
          >
            <option value="mañana">🌅 Mañana</option>
            <option value="tarde">☀️ Tarde</option>
            <option value="noche">🌙 Noche</option>
          </select>
          {hayAlgo && (
            <button type="button" className="btn btn--fantasma btn--chico" onClick={limpiar}>
              Limpiar
            </button>
          )}
        </div>
      </div>

      <div className="campos">
        <Campo signo="+" etiqueta="Fondo inicial" placeholder="15.000" valor={valores.fondoInicial} onChange={(v) => cambiar('fondoInicial', v)} />
        <Campo signo="+" etiqueta="Ventas en efectivo" placeholder="74.000" valor={valores.ventasEfectivo} onChange={(v) => cambiar('ventasEfectivo', v)} />
        <Campo signo="−" etiqueta="Gastos y retiros" placeholder="5.000" valor={valores.gastosCaja} onChange={(v) => cambiar('gastosCaja', v)} />
      </div>

      <div className="campos campos--dos separador">
        <Campo
          etiqueta={usaDesglose ? 'Esperado (calculado)' : 'Esperado según el sistema'}
          placeholder="84.000"
          valor={usaDesglose ? String(esperado) : valores.esperadoManual}
          disabled={usaDesglose}
          onChange={(v) => cambiar('esperadoManual', v)}
        />
        <Campo etiqueta="Contado en el cajón" placeholder="82.500" valor={valores.real} onChange={(v) => cambiar('real', v)} />
      </div>

      <div className={`balance ${estado ? `balance--${estado}` : ''}`} aria-live="polite">
        {estado === null && <span className="texto-suave">Completá el esperado y lo contado para ver la diferencia.</span>}
        {estado === 'ok' && (
          <>
            <strong>✓ Caja cuadrada</strong>
            <span>No falta ni sobra nada.</span>
          </>
        )}
        {estado === 'falta' && (
          <>
            <strong>Faltan {pesos(Math.abs(diferencia))}</strong>
            <span>Pedile al asistente qué revisar o guardalo con una nota.</span>
          </>
        )}
        {estado === 'sobra' && (
          <>
            <strong>Sobran {pesos(diferencia)}</strong>
            <span>Puede ser un fondo o una venta sin fichar.</span>
          </>
        )}
      </div>

      <div className="arqueo-guardar">
        <input
          className="campo__input pregunta__input"
          type="text"
          maxLength={240}
          placeholder="Nota opcional (ej: pago en efectivo al proveedor)"
          value={valores.notas}
          onChange={(e) => cambiar('notas', e.target.value)}
        />
        <button
          type="button"
          className="btn btn--primario"
          disabled={!completo || !online || guardando}
          onClick={guardarEnHistorial}
        >
          {guardando ? 'Guardando…' : '💾 Guardar arqueo'}
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      {historial.length > 0 && (
        <div className="arqueos-hist separador">
          <div className="tarjeta__cabecera">
            <h3>Últimos arqueos</h3>
            {onExportarCsv && (
              <button type="button" className="btn btn--fantasma btn--chico" disabled={!online} onClick={() => onExportarCsv('arqueos')}>
                📥 CSV
              </button>
            )}
          </div>
          <ul className="cierres-lista">
            {historial.slice(0, 5).map((a) => (
              <li key={a.id} className="cierres-lista__item">
                <div>
                  <strong>
                    {a.fecha} · {a.turno}
                  </strong>
                  {a.notas && <div className="texto-suave">{a.notas}</div>}
                </div>
                <span
                  className={`chip chip--chico ${
                    a.diferencia === 0 ? 'chip--ok' : a.diferencia < 0 ? 'chip--critico' : 'chip--alerta'
                  }`}
                >
                  {a.diferencia === 0 ? '✓ $0' : a.diferencia < 0 ? `−${pesos(Math.abs(a.diferencia))}` : `+${pesos(a.diferencia)}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
