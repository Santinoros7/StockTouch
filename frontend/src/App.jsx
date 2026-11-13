import { useState } from 'react';
import { useStockTouch } from './hooks/useStockTouch.js';
import CierreTurno from './components/cierre/CierreTurno.jsx';
import Panel from './components/panel/Panel.jsx';
import Pedidos from './components/pedidos/Pedidos.jsx';
import Asistente from './components/asistente/Asistente.jsx';
import AvisoRechazados from './components/comun/AvisoRechazados.jsx';

const VISTAS = [
  { id: 'cierre', etiqueta: 'Cierre', icono: '✋' },
  { id: 'panel', etiqueta: 'Autonomía', icono: '📊' },
  { id: 'pedidos', etiqueta: 'Pedidos', icono: '💬' },
  { id: 'asistente', etiqueta: 'Caja', icono: '🧮' },
];

const PROBLEMAS = {
  'sin-conexion': {
    titulo: 'No pudimos conectar con el servidor',
    detalle: '¿Está corriendo el backend? Abrí una terminal y corré  npm run dev',
  },
  'sin-locales': {
    titulo: 'Todavía no hay ningún local cargado',
    detalle: 'Cargá los datos de demo con  npm run seed  y volvé a intentar.',
  },
  error: { titulo: 'El servidor respondió con un error', detalle: null },
};

export default function App() {
  const st = useStockTouch();
  const [vista, setVista] = useState('cierre');
  const criticos = st.insumos.filter((i) => i.estado === 'critico').length;
  const problema = st.problema ? PROBLEMAS[st.problema] : null;

  return (
    <div className="app">
      <header className="cabecera">
        <div className="marca">
          <img src="/icon.svg" alt="" width="40" height="40" />
          <div>
            <strong>StockTouch</strong>
            <span className="texto-suave">{st.local?.nombre ?? '…'}</span>
          </div>
        </div>
        <nav className="tabs" aria-label="Secciones">
          {VISTAS.map((v) => (
            <button
              key={v.id}
              className={`tab ${vista === v.id ? 'tab--activa' : ''}`}
              onClick={() => setVista(v.id)}
              aria-current={vista === v.id ? 'page' : undefined}
            >
              <span aria-hidden="true">{v.icono}</span> {v.etiqueta}
              {v.id === 'panel' && criticos > 0 && (
                <span className="badge" aria-label={`${criticos} críticos`}>{criticos}</span>
              )}
            </button>
          ))}
        </nav>
        <div className={`conexion ${st.online ? '' : 'conexion--off'}`} role="status">
          <span className="conexion__punto" />
          {st.online ? 'En línea' : 'Sin conexión'}
          {st.pendientes > 0 && <span className="conexion__pendientes">{st.pendientes} por enviar</span>}
        </div>
      </header>

      <main className="contenido">
        <AvisoRechazados rechazados={st.rechazados} onDescartar={st.olvidarRechazados} />

        {st.cargando ? (
          <div className="vacio">
            <div className="spinner" aria-hidden="true" />
            <p>Cargando…</p>
          </div>
        ) : problema && st.insumos.length === 0 ? (
          <div className="vacio">
            <div className="vacio__icono" aria-hidden="true">⚠️</div>
            <p>{problema.titulo}</p>
            <p className="texto-suave">{problema.detalle ?? st.detalleProblema}</p>
            <button className="btn btn--primario" onClick={st.refrescar}>Reintentar</button>
          </div>
        ) : vista === 'cierre' ? (
          <CierreTurno insumos={st.insumos} onCerrarTurno={st.cerrarTurno} />
        ) : vista === 'panel' ? (
          <Panel
            insumos={st.insumos}
            online={st.online}
            onReponer={st.reponer}
            onResetDemo={st.servidor.resetDemo ? st.resetDemo : null}
          />
        ) : vista === 'pedidos' ? (
          <Pedidos pedidos={st.pedidos} whatsappModo={st.servidor.whatsapp} />
        ) : (
          <Asistente
            localId={st.local?.id}
            insumos={st.insumos}
            online={st.online}
            iaModo={st.servidor.ia}
            onIrAAutonomia={() => setVista('panel')}
          />
        )}
      </main>
    </div>
  );
}
