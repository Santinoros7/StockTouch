// Panel del encargado: días de autonomía de cada insumo (motor predictivo).
import { useState } from 'react';
import InsumoIcon from '../../icons/InsumoIcon.jsx';
import { ESTADOS } from '../../constants/niveles.js';
import { numero, textoAutonomia } from '../../utils/formato.js';

const PRIORIDAD = { critico: 0, alerta: 1, sin_datos: 2, ok: 3 };
const MAX_DIAS_BARRA = 10;

function formatearFecha(f) {
  if (!f) return '';
  const d = new Date(f + 'T12:00:00');
  return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' });
}

export default function Panel({ insumos, online, onReponer, onResetDemo }) {
  const [reponiendo, setReponiendo] = useState(null);
  const [error, setError] = useState(null);
  const ordenados = [...insumos].sort((a, b) => PRIORIDAD[a.estado] - PRIORIDAD[b.estado]);
  const conteo = (estado) => insumos.filter((i) => i.estado === estado).length;
  const criticos = conteo('critico');
  const alertas = conteo('alerta');

  async function reponer(id) {
    setReponiendo(id);
    setError(null);
    try {
      await onReponer(id);
    } catch (err) {
      setError(`No se pudo registrar: ${err.message}`);
    } finally {
      setReponiendo(null);
    }
  }

  async function reiniciar() {
    if (!window.confirm('¿Volver a los datos de demo? Se borra todo lo cargado.')) return;
    setError(null);
    try {
      await onResetDemo();
    } catch (err) {
      setError(`No se pudo reiniciar: ${err.message}`);
    }
  }

  return (
    <section className="panel">
      <div className="cierre__barra">
        <div>
          <h1>Autonomía</h1>
          <p className="texto-suave">Cuántos días te dura cada insumo, según el consumo de los últimos 3 días.</p>
        </div>
        <div className="resumen-estados">
          {criticos > 0 && <span className="chip chip--critico">{criticos} crítico{criticos > 1 ? 's' : ''}</span>}
          {alertas > 0 && <span className="chip chip--alerta">{alertas} en atención</span>}
          {criticos === 0 && alertas === 0 && <span className="chip chip--ok">✓ Todo tranqui</span>}
        </div>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="lista-autonomia">
        {ordenados.map((i) => {
          const est = ESTADOS[i.estado];
          const dias = typeof i.autonomiaDias === 'number' ? i.autonomiaDias : i.autonomiaDias === 'infinita' ? MAX_DIAS_BARRA : 0;
          return (
            <article key={i.id} className="fila" style={{ '--color-estado': est.color }}>
              <span className="fila__icono"><InsumoIcon nombre={i.icono} size={48} /></span>
              <div className="fila__info">
                <h3>{i.nombre}</h3>
                <div className="barra-dias">
                  <div className="barra-dias__relleno" style={{ width: `${Math.min(100, (dias / MAX_DIAS_BARRA) * 100)}%` }} />
                </div>
                <p className="texto-suave">
                  {i.burnRate === 0 && <>Sin consumo en los últimos días · </>}
                  {i.burnRate > 0 && <>Gasta {numero(i.burnRate)} {i.unidad}/día · </>}
                  Quedan {numero(i.stockActual)} {i.unidad}
                  {i.fechaQuiebre && i.estado !== 'ok' && <> · Se acaba aprox. el <b>{formatearFecha(i.fechaQuiebre)}</b></>}
                </p>
              </div>
              <div className="fila__dias">
                <strong>{textoAutonomia(i.autonomiaDias)}</strong>
                <span>días</span>
              </div>
              <div className="fila__accion">
                <span className="chip" style={{ borderColor: est.color, color: est.color }}>{est.etiqueta}</span>
                {i.pedidoPendiente ? (
                  <button className="btn btn--secundario" disabled={!online || reponiendo === i.id} onClick={() => reponer(i.id)}>
                    {reponiendo === i.id ? 'Guardando…' : '📦 Llegó el pedido'}
                  </button>
                ) : (
                  <span className="texto-suave fila__prov">{i.proveedor?.nombre ?? 'Sin proveedor'}</span>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {onResetDemo && (
        <footer className="panel__demo">
          <button
            className="btn btn--fantasma"
            disabled={!online}
            onClick={reiniciar}
          >
            ⟲ Reiniciar demo
          </button>
        </footer>
      )}
    </section>
  );
}
