// Teclado táctil de 4 dígitos para autenticación en servidor o cambio de PIN.
import { useEffect, useState } from 'react';

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'borrar', '0', 'ok'];

export default function PinPad({ titulo = 'PIN de encargado', subtitulo, onValidar, onExito, onCancelar }) {
  const [valor, setValor] = useState('');
  const [error, setError] = useState(null);
  const [verificando, setVerificando] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if (verificando) return;
      if (e.key === 'Escape') onCancelar();
      else if (e.key === 'Backspace') setValor((v) => v.slice(0, -1));
      else if (/^\d$/.test(e.key)) agregar(e.key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function agregar(digito) {
    if (verificando || valor.length >= 4) return;
    const siguiente = valor + digito;
    setValor(siguiente);
    setError(null);
    if (siguiente.length === 4) {
      if (onValidar) {
        setVerificando(true);
        try {
          await onValidar(siguiente);
          onExito?.(siguiente);
        } catch (err) {
          setError(err.message || 'PIN incorrecto');
          setTimeout(() => setValor(''), 350);
        } finally {
          setVerificando(false);
        }
      } else {
        onExito?.(siguiente);
      }
    }
  }

  return (
    <div className="hoja-fondo" onClick={() => !verificando && onCancelar()}>
      <div className="modal modal--pin" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <header className="hoja__titulo">
          <h2>🔒 {titulo}</h2>
          <button type="button" className="hoja__cerrar" disabled={verificando} onClick={onCancelar} aria-label="Cerrar">
            ✕
          </button>
        </header>
        {subtitulo && <p className="texto-suave">{subtitulo}</p>}

        <div className={`pin-puntos ${error ? 'pin-puntos--error' : ''}`} aria-label={`${valor.length} de 4 dígitos`}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`pin-punto ${i < valor.length ? 'pin-punto--lleno' : ''}`} />
          ))}
        </div>
        {error && <p className="error">{error}</p>}

        <div className="pin-teclado">
          {TECLAS.map((t) =>
            t === 'borrar' ? (
              <button key={t} type="button" className="pin-tecla pin-tecla--aux" disabled={verificando} onClick={() => setValor((v) => v.slice(0, -1))}>
                ⌫
              </button>
            ) : t === 'ok' ? (
              <button key={t} type="button" className="pin-tecla pin-tecla--aux" disabled={verificando} onClick={onCancelar}>
                Salir
              </button>
            ) : (
              <button key={t} type="button" className="pin-tecla" disabled={verificando} onClick={() => agregar(t)}>
                {t}
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
