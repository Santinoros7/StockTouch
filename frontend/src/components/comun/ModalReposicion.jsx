// Modal para registrar "Llegó el pedido": 1 toque para entrega completa o atajos para entrega parcial.
import { useEffect, useState } from 'react';
import InsumoIcon from '../../icons/InsumoIcon.jsx';
import { numero } from '../../utils/formato.js';

export default function ModalReposicion({ insumo, cargando, onConfirmar, onCancelar }) {
  const pedido = insumo.cantidadPedido;
  const [modoManual, setModoManual] = useState(false);
  const [cantidadManual, setCantidadManual] = useState(String(pedido));

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && !cargando && onCancelar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [cargando, onCancelar]);

  const mitad = Math.max(1, Math.round(pedido * 0.5));
  const tresCuartos = Math.max(1, Math.round(pedido * 0.75));
  const manualNum = Number(cantidadManual);
  const manualValido = Number.isFinite(manualNum) && manualNum > 0;

  return (
    <div className="hoja-fondo" onClick={() => !cargando && onCancelar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={`Reposición de ${insumo.nombre}`} onClick={(e) => e.stopPropagation()}>
        <header className="hoja__titulo">
          <InsumoIcon nombre={insumo.icono} size={44} />
          <h2>¿Cuánto llegó de {insumo.nombre}?</h2>
          <button type="button" className="hoja__cerrar" disabled={cargando} onClick={onCancelar} aria-label="Cerrar">
            ✕
          </button>
        </header>

        <button
          type="button"
          className="btn btn--primario btn--grande modal__completo"
          disabled={cargando}
          onClick={() => onConfirmar(pedido)}
        >
          {cargando ? 'Guardando…' : `✓ Llegó todo (${numero(pedido)} ${insumo.unidad})`}
        </button>

        <div className="modal__parciales">
          <span className="texto-suave">¿Entrega parcial?</span>
          <div className="modal__chips">
            <button type="button" className="btn btn--secundario" disabled={cargando} onClick={() => onConfirmar(tresCuartos)}>
              75% ({numero(tresCuartos)})
            </button>
            <button type="button" className="btn btn--secundario" disabled={cargando} onClick={() => onConfirmar(mitad)}>
              50% ({numero(mitad)})
            </button>
            <button type="button" className="btn btn--fantasma" disabled={cargando} onClick={() => setModoManual((m) => !m)}>
              Otra cantidad
            </button>
          </div>
        </div>

        {modoManual && (
          <form
            className="modal__manual"
            onSubmit={(e) => {
              e.preventDefault();
              if (manualValido) onConfirmar(manualNum);
            }}
          >
            <input
              className="campo__input pregunta__input"
              type="number"
              inputMode="decimal"
              min="1"
              step="any"
              value={cantidadManual}
              onChange={(e) => setCantidadManual(e.target.value)}
              placeholder={`Cantidad en ${insumo.unidad}`}
              autoFocus
            />
            <button type="submit" className="btn btn--primario" disabled={cargando || !manualValido}>
              Confirmar
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
