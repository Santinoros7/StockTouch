import { lazy, Suspense, useState } from 'react';
import { useStockTouch } from './hooks/useStockTouch.js';
import { usePreferencias } from './hooks/usePreferencias.js';
import CierreTurno from './components/cierre/CierreTurno.jsx';
import AvisoRechazados from './components/comun/AvisoRechazados.jsx';
import Toast from './components/comun/Toast.jsx';
import PinPad from './components/comun/PinPad.jsx';
import ModalAuthTienda from './components/comun/ModalAuthTienda.jsx';
import ModalTiendaIA from './components/comun/ModalTiendaIA.jsx';
import ModalAjustes from './components/comun/ModalAjustes.jsx';

// Code splitting: Cierre carga inmediato; las secciones de gestión se cargan bajo demanda
const Panel = lazy(() => import('./components/panel/Panel.jsx'));
const Pedidos = lazy(() => import('./components/pedidos/Pedidos.jsx'));
const Asistente = lazy(() => import('./components/asistente/Asistente.jsx'));
const Gestion = lazy(() => import('./components/gestion/Gestion.jsx'));

const VISTAS = [
  { id: 'cierre', etiqueta: 'Cierre', corta: 'Cierre', icono: '✋' },
  { id: 'panel', etiqueta: 'Autonomía', corta: 'Stock', icono: '📊' },
  { id: 'pedidos', etiqueta: 'Pedidos', corta: 'Pedidos', icono: '💬' },
  { id: 'asistente', etiqueta: 'Caja e IA', corta: 'IA', icono: '✨' },
  { id: 'gestion', etiqueta: 'Gestión', corta: 'Gestión', icono: '🏪' },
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
  const preferencias = usePreferencias();
  const [vista, setVista] = useState('cierre');
  const [pidiendoPin, setPidiendoPin] = useState(false);
  const [abriendoAuth, setAbriendoAuth] = useState(false);
  const [abriendoTiendaIA, setAbriendoTiendaIA] = useState(false);
  const [abriendoAjustes, setAbriendoAjustes] = useState(false);

  const vistaActiva = st.modoCajero ? 'cierre' : vista;
  const criticos = st.insumos.filter((i) => i.estado === 'critico').length;
  const pedidosError = st.pedidos.filter((p) => p.estado === 'error').length;
  const problema = st.problema ? PROBLEMAS[st.problema] : null;

  function irAVista(id) {
    preferencias.vibrar(8);
    setVista(id);
  }

  return (
    <div className="app">
      <header className="cabecera">
        <div className="marca">
          <img src="/icon.svg" alt="" width="38" height="38" className="marca__logo" />
          <div className="marca__texto">
            <strong>StockTouch</strong>
            {st.locales.length > 1 && !st.modoCajero ? (
              <select
                className="sucursal-select"
                value={st.local?.id ?? ''}
                onChange={(e) => st.seleccionarLocal(e.target.value)}
                aria-label="Cambiar sucursal"
              >
                {st.locales.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nombre}
                  </option>
                ))}
              </select>
            ) : (
              <span className="texto-suave marca__local">{st.local?.nombre ?? '…'}</span>
            )}
          </div>
        </div>

        {/* Navegación principal (Web y Tablet) */}
        <nav className="tabs tabs--desktop" aria-label="Secciones">
          {st.modoCajero ? (
            <>
              <button className="tab tab--activa" aria-current="page">
                <span aria-hidden="true">✋</span> Cierre
              </button>
              <button className="tab" onClick={() => setPidiendoPin(true)}>
                <span aria-hidden="true">🔒</span> Encargado
              </button>
            </>
          ) : (
            VISTAS.map((v) => (
              <button
                key={v.id}
                className={`tab ${vistaActiva === v.id ? 'tab--activa' : ''}`}
                onClick={() => irAVista(v.id)}
                aria-current={vistaActiva === v.id ? 'page' : undefined}
              >
                <span aria-hidden="true">{v.icono}</span> {v.etiqueta}
                {v.id === 'panel' && criticos > 0 && (
                  <span className="badge" aria-label={`${criticos} críticos`}>{criticos}</span>
                )}
                {v.id === 'pedidos' && pedidosError > 0 && (
                  <span className="badge" aria-label={`${pedidosError} con error`}>!</span>
                )}
              </button>
            ))
          )}
        </nav>

        <div className="cabecera__der">
          {!st.modoCajero && (
            <>
              <button
                type="button"
                className="btn-pill btn-pill--ia"
                onClick={() => setAbriendoTiendaIA(true)}
                title="Cuota diaria de IA, packs de preguntas y planes"
              >
                ⚡ <span>{st.cuotaIA ? st.cuotaIA.disponiblesTotal : '—'}</span>
              </button>
              <button
                type="button"
                className="btn-pill btn-pill--cuenta"
                onClick={() => setAbriendoAuth(true)}
                title="Acceso de tu tienda o registrar nueva empresa"
              >
                🏪 <span className="solo-web">{st.autenticado ? st.tienda?.nombreComercial?.split(' ')[0] : 'Ingresar'}</span>
              </button>
              <button
                type="button"
                className="btn-pill btn-pill--icono"
                onClick={() => setAbriendoAjustes(true)}
                title="Ajustes, tema claro/oscuro e instalar app"
                aria-label="Ajustes"
              >
                ⚙️
              </button>
            </>
          )}
          <div className={`conexion ${st.online ? '' : 'conexion--off'}`} role="status" title={st.online ? 'Conectado al servidor' : 'Modo sin conexión'}>
            <span className="conexion__punto" />
            <span className="solo-web">{st.online ? 'En línea' : 'Sin conexión'}</span>
            {st.pendientes > 0 && <span className="conexion__pendientes">{st.pendientes}</span>}
          </div>
        </div>
      </header>

      <main className="contenido">
        <AvisoRechazados rechazados={st.rechazados} onDescartar={st.olvidarRechazados} />

        {st.cargando ? (
          <div className="vacio">
            <div className="spinner" aria-hidden="true" />
            <p>Cargando StockTouch…</p>
          </div>
        ) : problema && st.insumos.length === 0 ? (
          <div className="vacio">
            <div className="vacio__icono" aria-hidden="true">⚠️</div>
            <p>{problema.titulo}</p>
            <p className="texto-suave">{problema.detalle ?? st.detalleProblema}</p>
            <button className="btn btn--primario" onClick={() => st.refrescar()}>Reintentar</button>
          </div>
        ) : vistaActiva === 'cierre' ? (
          <CierreTurno insumos={st.insumos} onCerrarTurno={st.cerrarTurno} onVibrar={preferencias.vibrar} />
        ) : (
          <Suspense
            fallback={
              <div className="vacio">
                <div className="spinner" aria-hidden="true" />
                <p>Cargando sección…</p>
              </div>
            }
          >
            {vistaActiva === 'panel' ? (
              <Panel
                insumos={st.insumos}
                resumen={st.resumen}
                online={st.online}
                onReponer={st.reponer}
                onPedirManual={st.pedirManual}
                onExportarCsv={st.exportarCsv}
                onResetDemo={st.servidor.resetDemo ? st.resetDemo : null}
              />
            ) : vistaActiva === 'pedidos' ? (
              <Pedidos
                pedidos={st.pedidos}
                whatsappModo={st.servidor.whatsapp}
                online={st.online}
                onReintentar={st.reintentarPedido}
                onConfirmar={st.confirmarPedido}
                onExportarCsv={st.exportarCsv}
                onCopiar={st.notificar}
              />
            ) : vistaActiva === 'asistente' ? (
              <Asistente
                localId={st.local?.id}
                insumos={st.insumos}
                arqueos={st.arqueos}
                online={st.online}
                iaModo={st.servidor.ia}
                cuotaIA={st.cuotaIA}
                onActualizarCuota={st.setCuotaIA}
                onAbrirTiendaIA={() => setAbriendoTiendaIA(true)}
                onGuardarArqueo={st.guardarArqueo}
                onExportarCsv={st.exportarCsv}
                onCopiar={st.notificar}
                onIrAAutonomia={() => irAVista('panel')}
              />
            ) : (
              <Gestion
                locales={st.locales}
                localActivo={st.local}
                insumos={st.insumos}
                proveedores={st.proveedores}
                cierres={st.cierres}
                auditoria={st.auditoria}
                servidor={st.servidor}
                online={st.online}
                onSeleccionarLocal={st.seleccionarLocal}
                onGuardarLocal={st.guardarLocal}
                onGuardarInsumo={st.guardarInsumo}
                onBorrarInsumo={st.borrarInsumo}
                onGuardarProveedor={st.guardarProveedor}
                onBorrarProveedor={st.borrarProveedor}
                onExportarCsv={st.exportarCsv}
                onDescargarBackup={st.descargarBackup}
                onBloquearCajero={() => {
                  st.bloquearCajero();
                  setVista('cierre');
                }}
                onCambiarPin={st.cambiarPin}
              />
            )}
          </Suspense>
        )}
      </main>

      {/* Barra inferior nativa para celulares Android e iOS (con safe-area) */}
      <nav className="nav-movil" aria-label="Navegación móvil">
        {st.modoCajero ? (
          <>
            <button type="button" className="nav-movil__item nav-movil__item--activo" aria-current="page">
              <span className="nav-movil__icono">✋</span>
              <span>Cierre</span>
            </button>
            <button type="button" className="nav-movil__item" onClick={() => setPidiendoPin(true)}>
              <span className="nav-movil__icono">🔒</span>
              <span>Encargado</span>
            </button>
          </>
        ) : (
          VISTAS.map((v) => (
            <button
              key={v.id}
              type="button"
              className={`nav-movil__item ${vistaActiva === v.id ? 'nav-movil__item--activo' : ''}`}
              onClick={() => irAVista(v.id)}
              aria-current={vistaActiva === v.id ? 'page' : undefined}
            >
              <span className="nav-movil__icono" aria-hidden="true">
                {v.icono}
                {v.id === 'panel' && criticos > 0 && <span className="nav-movil__badge">{criticos}</span>}
                {v.id === 'pedidos' && pedidosError > 0 && <span className="nav-movil__badge">!</span>}
              </span>
              <span>{v.corta}</span>
            </button>
          ))
        )}
      </nav>

      {pidiendoPin && (
        <PinPad
          titulo="Desbloquear encargado"
          subtitulo="Ingresá el PIN de 4 dígitos (validado en el servidor)."
          onValidar={st.validarYDesbloquearPin}
          onExito={() => setPidiendoPin(false)}
          onCancelar={() => setPidiendoPin(false)}
        />
      )}

      {abriendoAuth && (
        <ModalAuthTienda
          tienda={st.tienda}
          autenticado={st.autenticado}
          onLogin={st.iniciarSesionTienda}
          onRegistro={st.registrarTienda}
          onLogout={st.cerrarSesionTienda}
          onCerrar={() => setAbriendoAuth(false)}
        />
      )}

      {abriendoTiendaIA && (
        <ModalTiendaIA
          cuotaIA={st.cuotaIA}
          catalogo={st.catalogoBilling}
          compras={st.compras}
          online={st.online}
          onComprar={st.comprarPackOPlan}
          onCerrar={() => setAbriendoTiendaIA(false)}
        />
      )}

      {abriendoAjustes && (
        <ModalAjustes
          preferencias={preferencias}
          tienda={st.tienda}
          cuotaIA={st.cuotaIA}
          onAbrirAuth={() => setAbriendoAuth(true)}
          onAbrirTiendaIA={() => setAbriendoTiendaIA(true)}
          onBloquearCajero={() => {
            st.bloquearCajero();
            setVista('cierre');
          }}
          onCerrar={() => setAbriendoAjustes(false)}
        />
      )}

      <Toast toast={st.toast} onCerrar={st.cerrarToast} />
    </div>
  );
}
