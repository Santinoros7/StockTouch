// Historial de pedidos WhatsApp: filtros, copiar, reintentar, confirmación de proveedor y CSV.
import { useState } from 'react';
import InsumoIcon from '../../icons/InsumoIcon.jsx';
import { pesos } from '../../utils/formato.js';

const ESTADO_PEDIDO = {
  pendiente: { texto: 'Enviando…', tilde: '◷' },
  enviado: { texto: 'Enviado (esperando confirmación)', tilde: '✓✓' },
  confirmado: { texto: 'Confirmado por proveedor', tilde: '✓✓' },
  recibido: { texto: 'Mercadería recibida', tilde: '✓✓' },
  error: { texto: 'No se pudo enviar', tilde: '!' },
};

function hora(creadoEn) {
  const d = new Date(creadoEn.replace(' ', 'T') + 'Z');
  return d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function formatear(texto) {
  return texto.split('\n').map((linea, i) => (
    <span key={i}>
      {linea.split(/(\*[^*]+\*)/g).map((parte, j) =>
        parte.startsWith('*') && parte.endsWith('*') ? <b key={j}>{parte.slice(1, -1)}</b> : parte
      )}
      <br />
    </span>
  ));
}

export default function Pedidos({ pedidos, whatsappModo, online, onReintentar, onConfirmar, onExportarCsv, onCopiar }) {
  const [filtro, setFiltro] = useState('todos');
  const [ocupadoId, setOcupadoId] = useState(null);

  const conteo = (estado) => pedidos.filter((p) => p.estado === estado).length;
  const filtrados = filtro === 'todos' ? pedidos : pedidos.filter((p) => p.estado === filtro);

  async function reintentar(id) {
    setOcupadoId(id);
    try {
      await onReintentar(id);
    } finally {
      setOcupadoId(null);
    }
  }

  async function confirmar(id) {
    setOcupadoId(id);
    try {
      await onConfirmar(id, '¡Perfecto! Sale mañana a primera hora 👍');
    } finally {
      setOcupadoId(null);
    }
  }

  async function copiarMensaje(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      onCopiar?.('📋 Mensaje copiado para pegar en WhatsApp');
    } catch {
      onCopiar?.('No se pudo copiar automáticamente', 'aviso');
    }
  }

  return (
    <section className="pedidos">
      <div className="cierre__barra">
        <div>
          <h1>Pedidos y Proveedores</h1>
          <p className="texto-suave">
            Pedidos automáticos y manuales por WhatsApp con seguimiento de confirmación.
          </p>
        </div>
        <div className="resumen-estados">
          {whatsappModo && (
            <div className={`chip ${whatsappModo === 'twilio' ? 'chip--ok' : ''}`}>
              WhatsApp: {whatsappModo === 'twilio' ? 'real (Twilio)' : 'simulado'}
            </div>
          )}
          {onExportarCsv && pedidos.length > 0 && (
            <button type="button" className="btn btn--fantasma btn--chico" disabled={!online} onClick={() => onExportarCsv('pedidos')}>
              📥 CSV
            </button>
          )}
        </div>
      </div>

      {pedidos.length > 0 && (
        <div className="filtros" role="tablist" aria-label="Filtrar pedidos">
          {[
            { id: 'todos', texto: `Todos (${pedidos.length})` },
            { id: 'enviado', texto: `Enviados (${conteo('enviado')})` },
            { id: 'confirmado', texto: `Confirmados (${conteo('confirmado')})` },
            { id: 'recibido', texto: `Recibidos (${conteo('recibido')})` },
            { id: 'error', texto: `Con error (${conteo('error')})` },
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
      )}

      {pedidos.length === 0 ? (
        <div className="vacio">
          <p>Todavía no se mandó ningún pedido.</p>
          <p className="texto-suave">Hacé un cierre marcando algo como “Casi vacío” o tocá “📲 Pedir” en Autonomía.</p>
        </div>
      ) : filtrados.length === 0 ? (
        <div className="vacio">
          <p>No hay pedidos con ese estado.</p>
        </div>
      ) : (
        <div className="chat">
          {filtrados.map((p) => {
            const est = ESTADO_PEDIDO[p.estado] ?? ESTADO_PEDIDO.enviado;
            return (
              <div key={p.id} className="chat__item">
                <div className="chat__para">
                  <InsumoIcon nombre={p.icono} size={28} /> Para: <b>{p.proveedor_nombre ?? 'Proveedor eliminado'}</b>
                  {p.whatsapp && <span className="texto-suave"> {p.whatsapp}</span>}
                  {p.costo_estimado > 0 && <span className="chip chip--chico">{pesos(p.costo_estimado)}</span>}
                </div>
                <div className={`burbuja ${p.estado === 'error' ? 'burbuja--error' : ''}`}>
                  {formatear(p.mensaje)}
                  {p.estado === 'error' && p.detalle && (
                    <p className="burbuja__error-detalle">Motivo: {p.detalle}</p>
                  )}
                  <div className="burbuja__pie">
                    <div className="burbuja__acciones">
                      <button type="button" className="burbuja__btn" onClick={() => copiarMensaje(p.mensaje)}>
                        📋 Copiar
                      </button>
                      {p.estado === 'enviado' && onConfirmar && (
                        <button
                          type="button"
                          className="burbuja__btn"
                          disabled={!online || ocupadoId === p.id}
                          onClick={() => confirmar(p.id)}
                          title="Registrar confirmación del proveedor"
                        >
                          {ocupadoId === p.id ? 'Guardando…' : '✅ Confirmar entrega'}
                        </button>
                      )}
                      {p.estado === 'error' && onReintentar && (
                        <button
                          type="button"
                          className="burbuja__btn burbuja__btn--reintentar"
                          disabled={!online || ocupadoId === p.id}
                          onClick={() => reintentar(p.id)}
                        >
                          {ocupadoId === p.id ? 'Reintentando…' : '↻ Reintentar'}
                        </button>
                      )}
                    </div>
                    <span className="burbuja__meta-inline">
                      {hora(p.creado_en)} · {est.texto}{' '}
                      <span className={p.estado === 'recibido' || p.estado === 'confirmado' ? 'tilde--azul' : ''}>{est.tilde}</span>
                    </span>
                  </div>
                </div>
                {p.respuesta_proveedor && (
                  <div className="burbuja-respuesta">
                    <strong>{p.proveedor_nombre ?? 'Proveedor'}:</strong> {p.respuesta_proveedor}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
