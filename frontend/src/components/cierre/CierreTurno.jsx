// Pantalla principal: el cierre de turno en < 1 minuto, sin teclados, con soporte multi-turno.
import { useEffect, useState } from 'react';
import InsumoTile from './InsumoTile.jsx';
import NivelPicker from './NivelPicker.jsx';
import ResultadoCierre from './ResultadoCierre.jsx';

const CLAVE_BORRADOR = 'stocktouch:borrador-cierre';

const TURNOS = [
  { id: 'mañana', etiqueta: 'Mañana', icono: '🌅' },
  { id: 'tarde', etiqueta: 'Tarde', icono: '☀️' },
  { id: 'noche', etiqueta: 'Noche', icono: '🌙' },
];

function turnoSugerido() {
  const h = new Date().getHours();
  if (h < 14) return 'mañana';
  if (h < 20) return 'tarde';
  return 'noche';
}

function leerBorrador() {
  try {
    const guardado = JSON.parse(sessionStorage.getItem(CLAVE_BORRADOR) || '{}');
    return guardado && typeof guardado === 'object' ? guardado : {};
  } catch {
    return {};
  }
}

export default function CierreTurno({ insumos, onCerrarTurno, onVibrar }) {
  const [niveles, setNiveles] = useState(leerBorrador);
  const [turno, setTurno] = useState(turnoSugerido);
  const [responsable, setResponsable] = useState('');
  const [abierto, setAbierto] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(CLAVE_BORRADOR, JSON.stringify(niveles));
    } catch {
      /* almacenamiento bloqueado */
    }
  }, [niveles]);

  const idsValidos = new Set(insumos.map((i) => String(i.id)));
  const nivelesValidos = Object.fromEntries(Object.entries(niveles).filter(([id]) => idsValidos.has(id)));

  const marcados = Object.keys(nivelesValidos).length;
  const total = insumos.length;
  const completo = total > 0 && marcados === total;
  const faltantes = insumos.filter((i) => nivelesValidos[i.id] === undefined);
  const puedeRepetir = faltantes.some((i) => i.ultimoNivel !== null);

  function elegir(insumoId, nivel) {
    onVibrar?.(10);
    const actualizados = { ...nivelesValidos, [insumoId]: nivel };
    setNiveles(actualizados);
    const siguiente = insumos.find((i) => i.id !== insumoId && actualizados[i.id] === undefined);
    setAbierto(siguiente ?? null);
  }

  function igualQueAyer() {
    onVibrar?.(14);
    setNiveles(() => {
      const nuevo = { ...nivelesValidos };
      for (const i of faltantes) if (i.ultimoNivel !== null) nuevo[i.id] = i.ultimoNivel;
      return nuevo;
    });
  }

  async function confirmar() {
    onVibrar?.(20);
    setEnviando(true);
    setError(null);
    try {
      setResultado(await onCerrarTurno(nivelesValidos, { turno, responsable }));
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  function terminar() {
    setResultado(null);
    setNiveles({});
    try {
      sessionStorage.removeItem(CLAVE_BORRADOR);
    } catch {
      /* noop */
    }
  }

  return (
    <section className="cierre">
      <div className="cierre__barra">
        <div>
          <h1>Cierre de turno</h1>
          <p className="texto-suave">Tocá cada insumo y elegí cuánto quedó.</p>
        </div>
        <div className="cierre__meta">
          <div className="turnos" role="radiogroup" aria-label="Turno">
            {TURNOS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`turno-btn ${turno === t.id ? 'turno-btn--activo' : ''}`}
                onClick={() => setTurno(t.id)}
              >
                <span aria-hidden="true">{t.icono}</span> {t.etiqueta}
              </button>
            ))}
          </div>
          <div className="progreso" aria-label={`${marcados} de ${total} marcados`}>
            <div className="progreso__barra">
              <div className="progreso__relleno" style={{ width: `${total ? (marcados / total) * 100 : 0}%` }} />
            </div>
            <span>{marcados}/{total}</span>
          </div>
        </div>
      </div>

      {total === 0 ? (
        <div className="vacio">
          <p>Esta sucursal todavía no tiene insumos cargados.</p>
          <p className="texto-suave">Agregalos desde la pestaña Gestión.</p>
        </div>
      ) : (
        <div className="grilla">
          {insumos.map((insumo) => (
            <InsumoTile key={insumo.id} insumo={insumo} nivel={nivelesValidos[insumo.id]} onTocar={setAbierto} />
          ))}
        </div>
      )}

      <footer className="cierre__acciones">
        <input
          className="campo__input cierre__responsable"
          type="text"
          maxLength={60}
          value={responsable}
          onChange={(e) => setResponsable(e.target.value)}
          placeholder="Responsable del turno (opcional)"
          aria-label="Responsable del turno"
        />
        {!completo && puedeRepetir && (
          <button className="btn btn--secundario btn--grande" onClick={igualQueAyer}>
            ↺ El resto igual que ayer
          </button>
        )}
        <button className="btn btn--primario btn--grande" disabled={!completo || enviando} onClick={confirmar}>
          {enviando ? 'Guardando…' : completo ? `Cerrar turno ${turno} ✓` : `Faltan ${total - marcados}`}
        </button>
      </footer>
      {error && <p className="error" role="alert">{error}</p>}

      {abierto && (
        <NivelPicker insumo={abierto} nivelActual={nivelesValidos[abierto.id]} onElegir={elegir} onCerrar={() => setAbierto(null)} />
      )}
      {resultado && <ResultadoCierre resultado={resultado} onCerrar={terminar} />}
    </section>
  );
}
