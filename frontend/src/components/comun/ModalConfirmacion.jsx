// Modal de confirmación táctil (reemplaza window.confirm, consistente con la estética PWA).
import { useEffect } from 'react';

export default function ModalConfirmacion({
  titulo,
  descripcion,
  textoConfirmar = 'Confirmar',
  peligroso = false,
  cargando = false,
  onConfirmar,
  onCancelar,
}) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && !cargando && onCancelar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [cargando, onCancelar]);

  return (
    <div className="hoja-fondo" onClick={() => !cargando && onCancelar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <h2>{titulo}</h2>
        {descripcion && <p className="texto-suave modal__desc">{descripcion}</p>}
        <div className="modal__acciones">
          <button type="button" className="btn btn--fantasma" disabled={cargando} onClick={onCancelar}>
            Cancelar
          </button>
          <button
            type="button"
            className={`btn ${peligroso ? 'btn--peligro' : 'btn--primario'}`}
            disabled={cargando}
            onClick={onConfirmar}
          >
            {cargando ? 'Procesando…' : textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
