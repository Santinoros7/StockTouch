// Panel ejecutivo del encargado: KPIs financieros, días de autonomía, tendencia, entregas parciales y CSV.
import { useState } from 'react';
import InsumoIcon from '../../icons/InsumoIcon.jsx';
import ModalConfirmacion from '../comun/ModalConfirmacion.jsx';
import ModalReposicion from '../comun/ModalReposicion.jsx';
import { ESTADOS, nivelInfo } from '../../constants/niveles.js';
import { numero, pesos, textoAutonomia } from '../../utils/formato.js';

const PRIORIDAD = { critico: 0, alerta: 1, sin_datos: 2, ok: 3 };
const MAX_DIAS_BARRA = 10;

function formatearFecha(f) {
  if (!f) return '';
  const d = new Date(f + 'T12:00:00');
  return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' });
}

export default function Panel({ insumos, resumen, online, onReponer, onPedirManual, onExportarCsv, onResetDemo }) {
  const [filtro, setFiltro] = useState('todos');
  const [busqueda, setBusqueda] = useState('');
  const [insumoReponer, setInsumoReponer] = useState(null);
  const [insumoPedir, setInsumoPedir] = useState(null);
  const [confirmarReset, setConfirmarReset] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState(null);

  const ordenados = [...insumos].sort((a, b) => PRIORIDAD[a.estado] - PRIORIDAD[b.estado]);
  const conteo = (fn) => insumos.filter(fn).length;
  const criticos = conteo((i) => i.estado === 'critico');
  const alertas = conteo((i) => i.estado === 'alerta');
  const enCamino = conteo((i) => i.pedidoPendiente);
  const riesgoFinde = insumos.filter(
    (i) => i.esFindeProximo && typeof i.autonomiaDias === 'number' && i.autonomiaDias <= 3.5 && !i.pedidoPendiente
  );

  const q = busqueda.trim().toLowerCase();
  const filtrados = ordenados.filter((i) => {
    if (filtro === 'critico' && i.estado !== 'critico') return false;
    if (filtro === 'alerta' && i.estado !== 'alerta') return false;
    if (filtro === 'pendiente' && !i.pedidoPendiente) return false;
    if (q) {
      const enNombre = i.nombre.toLowerCase().includes(q);
      const enProv = (i.proveedor?.nombre ?? '').toLowerCase().includes(q);
      if (!enNombre && !enProv) return false;
    }
    return true;
  });

  async function confirmarReposicion(cantidad) {
    if (!insumoReponer) return;
    setProcesando(true);
    setError(null);
    try {
      await onReponer(insumoReponer.id, cantidad);
      setInsumoReponer(null);
    } catch (err) {
      setError(`No se pudo registrar: ${err.message}`);
    } finally {
      setProcesando(false);
    }
  }

  async function confirmarPedidoManual() {
    if (!insumoPedir) return;
    setProcesando(true);
    setError(null);
    try {
      await onPedirManual(insumoPedir.id);
      setInsumoPedir(null);
    } catch (err) {
      setError(`No se pudo enviar el pedido: ${err.message}`);
    } finally {
      setProcesando(false);
    }
  }

  async function ejecutarReset() {
    setProcesando(true);
    setError(null);
    try {
      await onResetDemo();
      setConfirmarReset(false);
    } catch (err) {
      setError(`No se pudo reiniciar: ${err.message}`);
    } finally {
      setProcesando(false);
    }
  }

  return (
    <section className="panel">
      <div className="cierre__barra">
        <div>
          <h1>Autonomía e Inventario</h1>
          <p className="texto-suave">Proyección de stock, valuación en pesos y control de reposición.</p>
        </div>
        <div className="resumen-estados">
          {onExportarCsv && (
            <button type="button" className="btn btn--fantasma btn--chico" disabled={!online} onClick={() => onExportarCsv('stock')}>
              📥 Exportar Excel (CSV)
            </button>
          )}
        </div>
      </div>

      {resumen && (
        <div className="kpis">
          <div className="kpi">
            <span className="kpi__label">Capital en stock</span>
            <strong className="kpi__valor">{pesos(resumen.valorTotalStock)}</strong>
            <span className="texto-suave">Consumo ~{pesos(resumen.costoDiarioTotal)}/día</span>
          </div>
          <div className={`kpi ${resumen.costoReposicionUrgente > 0 ? 'kpi--alerta' : ''}`}>
            <span className="kpi__label">Reposición urgente</span>
            <strong className="kpi__valor">{pesos(resumen.costoReposicionUrgente)}</strong>
            <span className="texto-suave">
              {criticos} crítico{criticos === 1 ? '' : 's'} · {alertas} alerta{alertas === 1 ? '' : 's'}
            </span>
          </div>
          <div className={`kpi ${resumen.saludPorcentaje >= 75 ? 'kpi--ok' : 'kpi--critico'}`}>
            <span className="kpi__label">Salud del stock</span>
            <strong className="kpi__valor">{resumen.saludPorcentaje}%</strong>
            <span className="texto-suave">{resumen.ok} de {resumen.totalInsumos} insumos OK</span>
          </div>
          <div className="kpi">
            <span className="kpi__label">Pedidos en curso</span>
            <strong className="kpi__valor">{resumen.pedidosActivos}</strong>
            <span className="texto-suave">
              {resumen.pedidosConfirmados} confirmado{resumen.pedidosConfirmados === 1 ? '' : 's'} por proveedor
            </span>
          </div>
        </div>
      )}

      {riesgoFinde.length > 0 && (
        <div className="banner-finde" role="status">
          <span>⚡</span>
          <div>
            <strong>Alerta de fin de semana:</strong>{' '}
            {riesgoFinde.map((i) => i.nombre).join(', ')}{' '}
            {riesgoFinde.length === 1 ? 'tiene' : 'tienen'} ≤ 3,5 días de autonomía sin pedido enviado.
          </div>
        </div>
      )}

      <div className="barra-filtros">
        <div className="filtros" role="tablist" aria-label="Filtrar insumos">
          {[
            { id: 'todos', texto: `Todos (${insumos.length})` },
            { id: 'critico', texto: `Críticos (${criticos})` },
            { id: 'alerta', texto: `Atención (${alertas})` },
            { id: 'pendiente', texto: `En camino (${enCamino})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`filtro ${filtro === f.id ? 'filtro--activo' : ''}`}
              onClick={() => setFiltro(f.id)}
            >
              {f.texto}
            </button>
          ))}
        </div>
        <input
          className="buscador"
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="🔍 Buscar insumo o proveedor…"
          aria-label="Buscar insumo o proveedor"
        />
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {filtrados.length === 0 ? (
        <div className="vacio">
          <p>No hay insumos en esta categoría.</p>
          <button type="button" className="btn btn--fantasma" onClick={() => setFiltro('todos')}>
            Ver todos
          </button>
        </div>
      ) : (
        <div className="lista-autonomia">
          {filtrados.map((i) => {
            const est = ESTADOS[i.estado];
            const dias = typeof i.autonomiaDias === 'number' ? i.autonomiaDias : i.autonomiaDias === 'infinita' ? MAX_DIAS_BARRA : 0;
            const historial = i.historialNiveles ?? [];
            return (
              <article key={i.id} className="fila" style={{ '--color-estado': est.color }}>
                <span className="fila__icono"><InsumoIcon nombre={i.icono} size={48} /></span>
                <div className="fila__info">
                  <div className="fila__titulo">
                    <div className="fila__titulo-izq">
                      <h3>{i.nombre}</h3>
                      {i.tendencia === 'subiendo' && <span className="chip chip--chico chip--alerta">↗ En alza</span>}
                      {i.tendencia === 'bajando' && <span className="chip chip--chico chip--ok">↘ Bajando</span>}
                      {i.pedidoEstado === 'confirmado' && <span className="chip chip--chico chip--ok">✅ Confirmado</span>}
                    </div>
                    {historial.length > 1 && (
                      <div className="sparkline" title="Últimos cierres (del más viejo al más reciente)">
                        {historial.map((h, idx) => {
                          const info = nivelInfo(h.nivel);
                          return (
                            <span
                              key={`${h.fecha}-${idx}`}
                              className="sparkline__barra"
                              title={`${h.fecha}: ${info?.etiqueta ?? h.nivel + '%'}`}
                              style={{
                                height: `${Math.max(18, h.nivel)}%`,
                                background: info?.color ?? 'var(--borde)',
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div className="barra-dias">
                    <div className="barra-dias__relleno" style={{ width: `${Math.min(100, (dias / MAX_DIAS_BARRA) * 100)}%` }} />
                  </div>
                  <p className="texto-suave">
                    {i.burnRate === 0 && <>Sin consumo reciente · </>}
                    {i.burnRate > 0 && <>Gasta {numero(i.burnRate)} {i.unidad}/día · </>}
                    Quedan {numero(i.stockActual)} {i.unidad}
                    {i.valorStock > 0 && <> ({pesos(i.valorStock)})</>}
                    {i.fechaQuiebre && i.estado !== 'ok' && <> · Quiebre aprox. <b>{formatearFecha(i.fechaQuiebre)}</b></>}
                  </p>
                </div>
                <div className="fila__dias">
                  <strong>{textoAutonomia(i.autonomiaDias)}</strong>
                  <span>días</span>
                </div>
                <div className="fila__accion">
                  <span className="chip" style={{ borderColor: est.color, color: est.color }}>{est.etiqueta}</span>
                  {i.pedidoPendiente ? (
                    <button type="button" className="btn btn--secundario btn--chico" onClick={() => setInsumoReponer(i)}>
                      📦 Llegó el pedido
                    </button>
                  ) : i.proveedor ? (
                    <div className="fila__acciones-secundarias">
                      <span className="texto-suave fila__prov">{i.proveedor.nombre}</span>
                      <button
                        type="button"
                        className="btn btn--fantasma btn--chico"
                        disabled={!online}
                        title={online ? `Enviar WhatsApp a ${i.proveedor.nombre}` : 'Necesitás conexión para pedir'}
                        onClick={() => setInsumoPedir(i)}
                      >
                        📲 Pedir{i.costoPedido > 0 ? ` (${pesos(i.costoPedido)})` : ''}
                      </button>
                    </div>
                  ) : (
                    <span className="texto-suave fila__prov">Sin proveedor</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {onResetDemo && (
        <footer className="panel__demo">
          <button type="button" className="btn btn--fantasma" disabled={!online} onClick={() => setConfirmarReset(true)}>
            ⟲ Reiniciar demo
          </button>
        </footer>
      )}

      {insumoReponer && (
        <ModalReposicion
          insumo={insumoReponer}
          cargando={procesando}
          onConfirmar={confirmarReposicion}
          onCancelar={() => setInsumoReponer(null)}
        />
      )}

      {insumoPedir && (
        <ModalConfirmacion
          titulo={`¿Pedir ${insumoPedir.nombre}?`}
          descripcion={`Se enviará un WhatsApp a ${insumoPedir.proveedor.nombre} pidiendo ${numero(insumoPedir.cantidadPedido)} ${insumoPedir.unidad}${insumoPedir.costoPedido > 0 ? ` (costo estimado: ${pesos(insumoPedir.costoPedido)})` : ''}.`}
          textoConfirmar="📲 Enviar pedido"
          cargando={procesando}
          onConfirmar={confirmarPedidoManual}
          onCancelar={() => setInsumoPedir(null)}
        />
      )}

      {confirmarReset && (
        <ModalConfirmacion
          titulo="¿Reiniciar datos de demo?"
          descripcion="Se borrarán todas las sucursales, cierres, arqueos, pedidos, insumos y proveedores actuales y volverán los datos de ejemplo."
          textoConfirmar="Sí, reiniciar"
          peligroso
          cargando={procesando}
          onConfirmar={ejecutarReset}
          onCancelar={() => setConfirmarReset(false)}
        />
      )}
    </section>
  );
}
