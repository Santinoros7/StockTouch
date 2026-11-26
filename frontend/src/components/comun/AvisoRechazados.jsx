// Aviso cuando el servidor rechazó un cierre que se había guardado sin conexión.
// Antes se descartaba en silencio y se perdía el dato sin que nadie se enterara.
export default function AvisoRechazados({ rechazados, onDescartar }) {
  if (!rechazados?.length) return null;
  return (
    <div className="aviso aviso--critico" role="alert">
      <div className="aviso__texto">
        <strong>
          {rechazados.length === 1
            ? 'Un cierre guardado sin conexión no se pudo enviar'
            : `${rechazados.length} cierres guardados sin conexión no se pudieron enviar`}
        </strong>
        <ul>
          {rechazados.map((r) => (
            <li key={r.guardadoEn}>
              {r.tipo === 'reposicion' ? (
                <>Reposición de {r.insumoNombre ?? `insumo #${r.insumoId}`}</>
              ) : (
                <>
                  Cierre del{' '}
                  {new Date(r.cierre.fecha + 'T12:00:00').toLocaleDateString('es-AR', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'numeric',
                  })}
                </>
              )}
              <span className="texto-suave"> · {r.motivo}</span>
            </li>
          ))}
        </ul>
        <p className="texto-suave">Volvé a hacer el cierre de ese día para que quede registrado.</p>
      </div>
      <button className="btn btn--fantasma" onClick={onDescartar}>
        Entendido
      </button>
    </div>
  );
}
