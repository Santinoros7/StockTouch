// Consulta al asistente (Gemini si hay API key, motor de reglas local si no).
import { useState } from 'react';
import { api } from '../../api/client.js';

const ATAJOS = [
  {
    icono: '💸',
    texto: 'Auditar la caja',
    pregunta: 'Auditá los números de mi caja y decime qué revisar.',
    necesitaCaja: true,
  },
  {
    icono: '📦',
    texto: 'Analizar stock',
    pregunta: 'Analizá mis insumos en riesgo y decime cuáles son más urgentes para pedir hoy.',
  },
];

export default function ConsultaAsistente({ localId, datosCaja, online, iaModo }) {
  const [pregunta, setPregunta] = useState('');
  const [respuesta, setRespuesta] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);

  async function consultar(texto) {
    setCargando(true);
    setError(null);
    try {
      setRespuesta(await api.ayudaIA({ localId, pregunta: texto, datosCaja }));
    } catch (err) {
      setError(err.message || 'No se pudo consultar al asistente');
    } finally {
      setCargando(false);
    }
  }

  function enviar(e) {
    e.preventDefault();
    if (pregunta.trim()) consultar(pregunta.trim());
  }

  return (
    <div className="tarjeta tarjeta--asistente">
      <div className="tarjeta__cabecera">
        <h2>Asistente</h2>
        {iaModo && (
          <span className={`chip chip--chico ${iaModo === 'gemini' ? 'chip--ok' : ''}`}>
            {iaModo === 'gemini' ? '✨ IA Gemini' : 'Motor local'}
          </span>
        )}
      </div>

      <div className="atajos">
        {ATAJOS.map((a) => (
          <button
            key={a.texto}
            type="button"
            className="btn btn--secundario"
            disabled={cargando || !online || (a.necesitaCaja && !datosCaja)}
            title={a.necesitaCaja && !datosCaja ? 'Primero completá el arqueo' : undefined}
            onClick={() => consultar(a.pregunta)}
          >
            <span aria-hidden="true">{a.icono}</span> {a.texto}
          </button>
        ))}
      </div>

      <form className="pregunta" onSubmit={enviar}>
        <input
          className="campo__input pregunta__input"
          type="text"
          maxLength={500}
          placeholder="O escribí tu duda…"
          value={pregunta}
          onChange={(e) => setPregunta(e.target.value)}
        />
        <button className="btn btn--primario" disabled={cargando || !online || !pregunta.trim()}>
          Preguntar
        </button>
      </form>

      {!online && <p className="texto-suave">El asistente necesita conexión con el servidor.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="respuesta" aria-live="polite">
        {cargando ? (
          <div className="respuesta__cargando">
            <div className="spinner spinner--chico" /> Analizando…
          </div>
        ) : respuesta ? (
          <>
            {respuesta.aviso && <p className="respuesta__aviso">{respuesta.aviso}</p>}
            <p className="respuesta__texto">{respuesta.respuesta}</p>
          </>
        ) : (
          <p className="texto-suave">Elegí un atajo o escribí una pregunta. La respuesta aparece acá.</p>
        )}
      </div>
    </div>
  );
}
