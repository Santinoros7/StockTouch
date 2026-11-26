// Chat conversacional con el Copiloto IA: recetas, ayuda de la app, finanzas, cuota diaria y packs.
import { useEffect, useRef, useState } from 'react';
import { api, ErrorDelServidor } from '../../api/client.js';
import TextoRico from '../comun/TextoRico.jsx';

const ATAJOS = [
  {
    icono: '💸',
    texto: 'Auditar caja',
    pregunta: 'Auditá mi caja actual y chequeá si hay patrones en los últimos arqueos.',
    necesitaCaja: true,
  },
  {
    icono: '📦',
    texto: 'Prioridad compras',
    pregunta: 'Analizá mis insumos en riesgo y decime qué conviene pedir primero hoy.',
  },
  {
    icono: '💰',
    texto: 'Presupuesto hoy',
    pregunta: '¿Cuánto presupuesto necesito hoy para reponer urgencias por proveedor?',
  },
  {
    icono: '🥐',
    texto: 'Recetas y costeo',
    pregunta: 'Proponeme 2 recetas o combos rentables con los insumos que tengo en stock, con costo estimado y precio de venta sugerido.',
  },
  {
    icono: '📋',
    texto: 'Parte dueño',
    pregunta: 'Armame un resumen ejecutivo breve del día para mandarle al dueño por WhatsApp.',
  },
  {
    icono: '❓',
    texto: 'Ayuda de la app',
    pregunta: 'Explicame brevemente cómo aprovechar todas las funciones de StockTouch.',
  },
];

export default function ConsultaAsistente({
  localId,
  datosCaja,
  online,
  iaModo,
  cuotaIA,
  onActualizarCuota,
  onAbrirTiendaIA,
  onCopiar,
}) {
  const [pregunta, setPregunta] = useState('');
  const [mensajes, setMensajes] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);
  const finRef = useRef(null);

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [mensajes, cargando]);

  const sinSaldo = cuotaIA && cuotaIA.disponiblesTotal <= 0;

  async function consultar(texto) {
    const limpio = texto.trim();
    if (!limpio) return;
    if (sinSaldo) {
      onAbrirTiendaIA?.();
      return;
    }
    const historialPrevio = mensajes.slice(-8).map((m) => ({ rol: m.rol, texto: m.texto }));
    setMensajes((prev) => [...prev, { id: Date.now(), rol: 'usuario', texto: limpio }]);
    setPregunta('');
    setCargando(true);
    setError(null);
    try {
      const res = await api.ayudaIA({ localId, pregunta: limpio, datosCaja, historial: historialPrevio });
      if (res.cuotaIA) onActualizarCuota?.(res.cuotaIA);
      setMensajes((prev) => [
        ...prev,
        { id: Date.now() + 1, rol: 'asistente', texto: res.respuesta, aviso: res.aviso, modo: res.modo, modelo: res.modelo },
      ]);
    } catch (err) {
      if (err instanceof ErrorDelServidor && err.status === 402) {
        if (err.data?.cuotaIA) onActualizarCuota?.(err.data.cuotaIA);
        setError(err.message);
        onAbrirTiendaIA?.();
      } else {
        setError(err.message || 'No se pudo consultar al asistente');
      }
    } finally {
      setCargando(false);
    }
  }

  async function copiarTexto(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      onCopiar?.('📋 Respuesta copiada');
    } catch {
      onCopiar?.('No se pudo copiar', 'aviso');
    }
  }

  function enviar(e) {
    e.preventDefault();
    if (pregunta.trim()) consultar(pregunta);
  }

  const pctDiario = cuotaIA?.limiteDiario
    ? Math.min(100, Math.round((cuotaIA.restantesHoy / cuotaIA.limiteDiario) * 100))
    : 100;

  return (
    <div className="tarjeta tarjeta--asistente">
      <div className="tarjeta__cabecera">
        <h2>Copiloto IA gastronómico</h2>
        <div className="tarjeta__cabecera-der">
          {mensajes.length > 0 && (
            <button type="button" className="btn btn--fantasma btn--chico" onClick={() => setMensajes([])}>
              Limpiar
            </button>
          )}
          {iaModo && (
            <span className={`chip chip--chico ${iaModo === 'gemini' ? 'chip--ok' : ''}`}>
              {iaModo === 'gemini' ? '✨ IA Gemini' : '🧠 Motor local'}
            </span>
          )}
        </div>
      </div>

      {cuotaIA && (
        <div className={`cuota-barra ${sinSaldo ? 'cuota-barra--agotada' : ''}`}>
          <div className="cuota-barra__info">
            <span>
              Preguntas hoy: <b>{cuotaIA.restantesHoy}/{cuotaIA.limiteDiario}</b>
              {cuotaIA.creditosExtra > 0 && (
                <>
                  {' '}· Extra: <b style={{ color: 'var(--acento)' }}>+{cuotaIA.creditosExtra}</b>
                </>
              )}
            </span>
            <div className="cuota-barra__pista">
              <div className="cuota-barra__relleno" style={{ width: `${pctDiario}%` }} />
            </div>
          </div>
          <button type="button" className="btn btn--primario btn--chico" onClick={onAbrirTiendaIA}>
            ⚡ {sinSaldo ? 'Comprar preguntas' : 'Más preguntas'}
          </button>
        </div>
      )}

      <div className="atajos atajos--seis">
        {ATAJOS.map((a) => (
          <button
            key={a.texto}
            type="button"
            className="btn btn--secundario btn--chico"
            disabled={cargando || !online || (a.necesitaCaja && !datosCaja)}
            title={a.necesitaCaja && !datosCaja ? 'Primero completá el arqueo' : undefined}
            onClick={() => consultar(a.pregunta)}
          >
            <span aria-hidden="true">{a.icono}</span> {a.texto}
          </button>
        ))}
      </div>

      <div className="ia-chat" aria-live="polite">
        {mensajes.length === 0 && !cargando ? (
          <div className="ia-vacio texto-suave">
            Preguntame lo que necesites: <em>recetas con tu stock</em>, <em>costeo y precios</em>, <em>cómo usar la app</em>, <em>auditoría de caja</em> o <em>presupuesto de compras</em>.
          </div>
        ) : (
          mensajes.map((m) => (
            <div key={m.id} className={`ia-msg ia-msg--${m.rol}`}>
              {m.aviso && <p className="respuesta__aviso">{m.aviso}</p>}
              {m.rol === 'asistente' ? (
                <TextoRico texto={m.texto} />
              ) : (
                <p className="respuesta__texto">{m.texto}</p>
              )}
              {m.rol === 'asistente' && (
                <div className="ia-msg__pie">
                  <button type="button" className="ia-copiar" onClick={() => copiarTexto(m.texto)} title="Copiar respuesta">
                    📋 Copiar
                  </button>
                  <span className="texto-suave ia-origen">
                    {m.modo === 'gemini' ? '✨ Copiloto IA' : '🧠 Análisis local'}
                  </span>
                </div>
              )}
            </div>
          ))
        )}
        {cargando && (
          <div className="respuesta__cargando">
            <div className="spinner spinner--chico" /> Pensando con los datos de tu negocio…
          </div>
        )}
        <div ref={finRef} />
      </div>

      <form className="pregunta" onSubmit={enviar}>
        <input
          className="campo__input pregunta__input"
          type="text"
          maxLength={500}
          placeholder={sinSaldo ? 'Límite diario alcanzado — comprá un pack para seguir…' : 'Preguntá por recetas, caja, stock o ayuda…'}
          value={pregunta}
          onChange={(e) => setPregunta(e.target.value)}
        />
        <button className="btn btn--primario" disabled={cargando || !online || (!sinSaldo && !pregunta.trim())}>
          {sinSaldo ? '⚡ Recargar' : 'Enviar'}
        </button>
      </form>

      {!online && <p className="texto-suave">El asistente necesita conexión con el servidor.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
