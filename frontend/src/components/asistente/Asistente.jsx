// Pestaña "Caja": arqueo del efectivo + asistente que diagnostica la caja y el stock.
// Está pensada para el ENCARGADO (sí hay que tipear montos), a diferencia del cierre
// de stock, que es todo táctil para el empleado.
import ArqueoCaja, { useArqueo } from './ArqueoCaja.jsx';
import ConsultaAsistente from './ConsultaAsistente.jsx';
import { ESTADOS } from '../../constants/niveles.js';
import { textoAutonomia } from '../../utils/formato.js';

export default function Asistente({ localId, insumos = [], online, iaModo, onIrAAutonomia }) {
  const arqueo = useArqueo();
  const enRiesgo = insumos
    .filter((i) => i.estado === 'critico' || i.estado === 'alerta')
    .sort((a, b) => (a.estado === b.estado ? 0 : a.estado === 'critico' ? -1 : 1));

  return (
    <section className="caja">
      <div className="cierre__barra">
        <div>
          <h1>Caja del turno</h1>
          <p className="texto-suave">Cuadrá el efectivo y pedile ayuda al asistente si algo no cierra.</p>
        </div>
      </div>

      <div className="caja__grilla">
        <ArqueoCaja arqueo={arqueo} />
        <ConsultaAsistente localId={localId} datosCaja={arqueo.datosCaja} online={online} iaModo={iaModo} />
      </div>

      {enRiesgo.length > 0 && (
        <button className="riesgo" onClick={onIrAAutonomia}>
          <span className="riesgo__titulo">
            {enRiesgo.length === 1 ? '1 insumo necesita atención' : `${enRiesgo.length} insumos necesitan atención`}
          </span>
          <span className="riesgo__lista">
            {enRiesgo.map((i) => (
              <span key={i.id} className="chip chip--chico" style={{ '--color-estado': ESTADOS[i.estado].color }}>
                {i.nombre} · {textoAutonomia(i.autonomiaDias)} d
              </span>
            ))}
          </span>
          <span className="riesgo__ir">Ver autonomía →</span>
        </button>
      )}
    </section>
  );
}
