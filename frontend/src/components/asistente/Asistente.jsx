// Pestaña "Caja e IA": arqueo persistente + copiloto IA con cuota diaria y alertas de stock.
import ArqueoCaja, { useArqueo } from './ArqueoCaja.jsx';
import ConsultaAsistente from './ConsultaAsistente.jsx';
import { ESTADOS } from '../../constants/niveles.js';
import { textoAutonomia } from '../../utils/formato.js';

export default function Asistente({
  localId,
  insumos = [],
  arqueos = [],
  online,
  iaModo,
  cuotaIA,
  onActualizarCuota,
  onAbrirTiendaIA,
  onGuardarArqueo,
  onExportarCsv,
  onCopiar,
  onIrAAutonomia,
}) {
  const arqueo = useArqueo();
  const enRiesgo = insumos
    .filter((i) => i.estado === 'critico' || i.estado === 'alerta')
    .sort((a, b) => (a.estado === b.estado ? 0 : a.estado === 'critico' ? -1 : 1));

  return (
    <section className="caja">
      <div className="cierre__barra">
        <div>
          <h1>Caja y Copiloto IA</h1>
          <p className="texto-suave">Registrá el arqueo del turno y pedile recetas, costeo, ayuda o diagnóstico a la IA.</p>
        </div>
      </div>

      <div className="caja__grilla">
        <ArqueoCaja
          arqueo={arqueo}
          historial={arqueos}
          online={online}
          onGuardar={onGuardarArqueo}
          onExportarCsv={onExportarCsv}
        />
        <ConsultaAsistente
          localId={localId}
          datosCaja={arqueo.datosCaja}
          online={online}
          iaModo={iaModo}
          cuotaIA={cuotaIA}
          onActualizarCuota={onActualizarCuota}
          onAbrirTiendaIA={onAbrirTiendaIA}
          onCopiar={onCopiar}
        />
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
