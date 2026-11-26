// Pestaña "Gestión": ABM de insumos (con costos), proveedores, sucursales, CSV, PIN y auditoría.
import { useState } from 'react';
import InsumoIcon, { ICONOS_DISPONIBLES } from '../../icons/InsumoIcon.jsx';
import ModalConfirmacion from '../comun/ModalConfirmacion.jsx';
import PinPad from '../comun/PinPad.jsx';
import { numero, pesos } from '../../utils/formato.js';

const INSUMO_VACIO = {
  nombre: '',
  icono: 'generico',
  unidad: 'unidades',
  capacidad: '100',
  cantidadPedido: '100',
  costoUnitario: '0',
  margenDias: '1',
  proveedorId: '',
};

const PROV_VACIO = {
  nombre: '',
  whatsapp: '+54911',
  diasEntrega: '1',
};

const LOCAL_VACIO = {
  nombre: '',
  direccion: '',
};

function formatearDia(f) {
  return new Date(f + 'T12:00:00').toLocaleDateString('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export default function Gestion({
  locales = [],
  localActivo,
  insumos,
  proveedores,
  cierres,
  auditoria = [],
  servidor = {},
  online,
  onSeleccionarLocal,
  onGuardarLocal,
  onGuardarInsumo,
  onBorrarInsumo,
  onGuardarProveedor,
  onBorrarProveedor,
  onExportarCsv,
  onDescargarBackup,
  onBloquearCajero,
  onCambiarPin,
}) {
  const [seccion, setSeccion] = useState('insumos');
  const [editInsumo, setEditInsumo] = useState(null);
  const [editProv, setEditProv] = useState(null);
  const [editLocal, setEditLocal] = useState(null);
  const [aBorrar, setABorrar] = useState(null);
  const [cambiandoPin, setCambiandoPin] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorForm, setErrorForm] = useState(null);

  function abrirNuevoInsumo() {
    setErrorForm(null);
    setEditInsumo({ ...INSUMO_VACIO, proveedorId: proveedores[0]?.id ? String(proveedores[0].id) : '' });
  }

  function abrirEditarInsumo(ins) {
    setErrorForm(null);
    setEditInsumo({
      id: ins.id,
      nombre: ins.nombre,
      icono: ins.icono,
      unidad: ins.unidad,
      capacidad: String(ins.capacidad),
      cantidadPedido: String(ins.cantidadPedido),
      costoUnitario: String(ins.costoUnitario ?? 0),
      margenDias: String(ins.margenDias ?? 1),
      proveedorId: ins.proveedor?.id ? String(ins.proveedor.id) : '',
    });
  }

  function abrirNuevoProv() {
    setErrorForm(null);
    setEditProv({ ...PROV_VACIO });
  }

  function abrirEditarProv(prov) {
    setErrorForm(null);
    setEditProv({ id: prov.id, nombre: prov.nombre, whatsapp: prov.whatsapp, diasEntrega: String(prov.dias_entrega) });
  }

  function abrirNuevoLocal() {
    setErrorForm(null);
    setEditLocal({ ...LOCAL_VACIO });
  }

  function abrirEditarLocal(loc) {
    setErrorForm(null);
    setEditLocal({ id: loc.id, nombre: loc.nombre, direccion: loc.direccion ?? '' });
  }

  async function submitInsumo(e) {
    e.preventDefault();
    setGuardando(true);
    setErrorForm(null);
    try {
      await onGuardarInsumo(editInsumo.id ?? null, {
        nombre: editInsumo.nombre,
        icono: editInsumo.icono,
        unidad: editInsumo.unidad,
        capacidad: Number(editInsumo.capacidad),
        cantidadPedido: Number(editInsumo.cantidadPedido),
        costoUnitario: Number(editInsumo.costoUnitario || 0),
        margenDias: Number(editInsumo.margenDias),
        proveedorId: editInsumo.proveedorId ? Number(editInsumo.proveedorId) : null,
      });
      setEditInsumo(null);
    } catch (err) {
      setErrorForm(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function submitProv(e) {
    e.preventDefault();
    setGuardando(true);
    setErrorForm(null);
    try {
      await onGuardarProveedor(editProv.id ?? null, {
        nombre: editProv.nombre,
        whatsapp: editProv.whatsapp,
        diasEntrega: Number(editProv.diasEntrega),
      });
      setEditProv(null);
    } catch (err) {
      setErrorForm(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function submitLocal(e) {
    e.preventDefault();
    setGuardando(true);
    setErrorForm(null);
    try {
      await onGuardarLocal(editLocal.id ?? null, { nombre: editLocal.nombre, direccion: editLocal.direccion });
      setEditLocal(null);
    } catch (err) {
      setErrorForm(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function confirmarBorrado() {
    if (!aBorrar) return;
    setGuardando(true);
    try {
      if (aBorrar.tipo === 'insumo') await onBorrarInsumo(aBorrar.item.id);
      else await onBorrarProveedor(aBorrar.item.id);
      setABorrar(null);
    } catch (err) {
      setErrorForm(err.message);
      setABorrar(null);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="gestion">
      <div className="cierre__barra">
        <div>
          <h1>Gestión empresarial</h1>
          <p className="texto-suave">Catálogo con costos, proveedores, sucursales, exportación y seguridad.</p>
        </div>
        {seccion === 'insumos' && (
          <button type="button" className="btn btn--primario" disabled={!online} onClick={abrirNuevoInsumo}>
            + Nuevo insumo
          </button>
        )}
        {seccion === 'proveedores' && (
          <button type="button" className="btn btn--primario" disabled={!online} onClick={abrirNuevoProv}>
            + Nuevo proveedor
          </button>
        )}
        {seccion === 'sucursales' && (
          <button type="button" className="btn btn--primario" disabled={!online} onClick={abrirNuevoLocal}>
            + Nueva sucursal
          </button>
        )}
      </div>

      {!online && <p className="texto-suave">Para crear o editar datos maestros necesitás conexión.</p>}

      <div className="filtros" role="tablist" aria-label="Secciones de gestión">
        {[
          { id: 'insumos', texto: `📦 Insumos (${insumos.length})` },
          { id: 'proveedores', texto: `🚚 Proveedores (${proveedores.length})` },
          { id: 'sucursales', texto: `🏪 Sucursales (${locales.length})` },
          { id: 'seguridad', texto: `🔒 Seguridad y reportes` },
        ].map((s) => (
          <button
            key={s.id}
            type="button"
            className={`filtro ${seccion === s.id ? 'filtro--activo' : ''}`}
            onClick={() => setSeccion(s.id)}
          >
            {s.texto}
          </button>
        ))}
      </div>

      {seccion === 'insumos' && (
        <div className="gestion__lista">
          {insumos.map((ins) => (
            <article key={ins.id} className="gestion__item">
              <span className="gestion__icono">
                <InsumoIcon nombre={ins.icono} size={40} />
              </span>
              <div className="gestion__info">
                <strong>{ins.nombre}</strong>
                <span className="texto-suave">
                  Lleno: {numero(ins.capacidad)} {ins.unidad} · Pedido: {numero(ins.cantidadPedido)} {ins.unidad}
                  {ins.costoUnitario > 0 ? ` · Costo: ${pesos(ins.costoUnitario)}/u` : ''} · {ins.proveedor?.nombre ?? 'Sin proveedor'}
                </span>
              </div>
              <div className="gestion__acciones">
                <button type="button" className="btn btn--fantasma btn--chico" disabled={!online} onClick={() => abrirEditarInsumo(ins)}>
                  Editar
                </button>
                <button
                  type="button"
                  className="btn btn--fantasma btn--chico btn--texto-peligro"
                  disabled={!online}
                  onClick={() => setABorrar({ tipo: 'insumo', item: ins })}
                >
                  Borrar
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {seccion === 'proveedores' && (
        <div className="gestion__lista">
          {proveedores.map((prov) => (
            <article key={prov.id} className="gestion__item">
              <span className="gestion__icono">🚚</span>
              <div className="gestion__info">
                <strong>{prov.nombre}</strong>
                <span className="texto-suave">
                  {prov.whatsapp} · Entrega en {prov.dias_entrega} {prov.dias_entrega === 1 ? 'día' : 'días'} ·{' '}
                  {prov.cantidad_insumos} {prov.cantidad_insumos === 1 ? 'insumo' : 'insumos'}
                </span>
              </div>
              <div className="gestion__acciones">
                <button type="button" className="btn btn--fantasma btn--chico" disabled={!online} onClick={() => abrirEditarProv(prov)}>
                  Editar
                </button>
                <button
                  type="button"
                  className="btn btn--fantasma btn--chico btn--texto-peligro"
                  disabled={!online}
                  onClick={() => setABorrar({ tipo: 'proveedor', item: prov })}
                >
                  Borrar
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {seccion === 'sucursales' && (
        <div className="gestion__lista">
          {locales.map((loc) => {
            const activa = loc.id === localActivo?.id;
            return (
              <article key={loc.id} className="gestion__item">
                <span className="gestion__icono">🏪</span>
                <div className="gestion__info">
                  <strong>
                    {loc.nombre} {activa && <span className="chip chip--chico chip--ok">Activa</span>}
                  </strong>
                  <span className="texto-suave">{loc.direccion || 'Sin dirección cargada'}</span>
                </div>
                <div className="gestion__acciones">
                  {!activa && (
                    <button type="button" className="btn btn--primario btn--chico" onClick={() => onSeleccionarLocal(loc.id)}>
                      Abrir
                    </button>
                  )}
                  <button type="button" className="btn btn--fantasma btn--chico" disabled={!online} onClick={() => abrirEditarLocal(loc)}>
                    Editar
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {seccion === 'seguridad' && (
        <div className="caja__grilla">
          <div className="tarjeta">
            <h2>🔒 Seguridad y respaldos</h2>
            <div className="seguridad-chips">
              <span className={`chip chip--chico ${servidor.authEstricta ? 'chip--ok' : 'chip--alerta'}`}>
                {servidor.authEstricta ? '🛡️ Auth estricta activa' : '⚠️ Auth estricta: OFF (modo demo)'}
              </span>
              <span className={`chip chip--chico ${servidor.whatsapp === 'twilio' ? 'chip--ok' : ''}`}>
                📲 WhatsApp: {servidor.whatsapp === 'twilio' ? 'Twilio real' : 'Simulado'}
              </span>
              <span className={`chip chip--chico ${servidor.ia === 'gemini' ? 'chip--ok' : ''}`}>
                🤖 IA: {servidor.ia === 'gemini' ? 'Gemini' : 'Motor local'}
              </span>
            </div>
            <p className="texto-suave">
              Bloqueá las secciones de gestión para que en mostrador solo se vea el cierre táctil. El PIN se valida en el
              servidor con hash <code>scrypt</code> y protección contra fuerza bruta (por defecto <b>1234</b>).
            </p>
            <div className="atajos">
              <button type="button" className="btn btn--primario" onClick={onBloquearCajero}>
                🔒 Activar modo cajero
              </button>
              <button type="button" className="btn btn--secundario" disabled={!online} onClick={() => setCambiandoPin(true)}>
                🔑 Cambiar PIN
              </button>
            </div>

            <div className="separador">
              <h3>📥 Reportes Excel (CSV) y respaldo total</h3>
              <div className="atajos" style={{ marginTop: 10 }}>
                <button type="button" className="btn btn--fantasma btn--chico" disabled={!online} onClick={() => onExportarCsv('stock')}>
                  📦 Stock CSV
                </button>
                <button type="button" className="btn btn--fantasma btn--chico" disabled={!online} onClick={() => onExportarCsv('pedidos')}>
                  💬 Pedidos CSV
                </button>
                <button type="button" className="btn btn--fantasma btn--chico" disabled={!online} onClick={() => onExportarCsv('arqueos')}>
                  🧮 Arqueos CSV
                </button>
                {onDescargarBackup && (
                  <button type="button" className="btn btn--secundario btn--chico" disabled={!online} onClick={onDescargarBackup}>
                    💾 Backup JSON
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="tarjeta">
            <h2>🗓️ Últimos cierres</h2>
            {cierres.length === 0 ? (
              <p className="texto-suave">Todavía no hay cierres registrados.</p>
            ) : (
              <ul className="cierres-lista">
                {cierres.slice(0, 6).map((c) => (
                  <li key={c.id} className="cierres-lista__item">
                    <div>
                      <strong>
                        {formatearDia(c.fecha)} · {c.turno}
                      </strong>
                      <div className="texto-suave">
                        {c.total_insumos} insumos{c.responsable ? ` · ${c.responsable}` : ''}
                      </div>
                    </div>
                    {c.bajos > 0 ? (
                      <span className="chip chip--chico chip--alerta">{c.bajos} bajos</span>
                    ) : (
                      <span className="chip chip--chico chip--ok">Todo ok</span>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className="separador">
              <h3>📜 Registro de auditoría</h3>
              {auditoria.length === 0 ? (
                <p className="texto-suave" style={{ marginTop: 8 }}>Sin eventos registrados todavía.</p>
              ) : (
                <ul className="audit-lista">
                  {auditoria.slice(0, 10).map((ev) => (
                    <li key={ev.id} className="audit-item">
                      <span className="audit-accion">{ev.accion}</span>
                      <span className="audit-detalle">{ev.detalle}</span>
                      <span className="texto-suave audit-hora">
                        {new Date(ev.creado_en.replace(' ', 'T') + 'Z').toLocaleTimeString('es-AR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {editInsumo && (
        <div className="hoja-fondo" onClick={() => !guardando && setEditInsumo(null)}>
          <form className="modal modal--ancho" onSubmit={submitInsumo} onClick={(e) => e.stopPropagation()}>
            <header className="hoja__titulo">
              <InsumoIcon nombre={editInsumo.icono} size={40} />
              <h2>{editInsumo.id ? 'Editar insumo' : 'Nuevo insumo'}</h2>
              <button type="button" className="hoja__cerrar" onClick={() => setEditInsumo(null)} aria-label="Cerrar">
                ✕
              </button>
            </header>

            <div className="form-grilla">
              <label className="campo">
                <span className="campo__etiqueta">Nombre</span>
                <input
                  className="campo__input pregunta__input"
                  required
                  maxLength={80}
                  value={editInsumo.nombre}
                  onChange={(e) => setEditInsumo({ ...editInsumo, nombre: e.target.value })}
                  placeholder="Ej: Vasos 12oz"
                />
              </label>

              <label className="campo">
                <span className="campo__etiqueta">Unidad</span>
                <input
                  className="campo__input pregunta__input"
                  required
                  maxLength={30}
                  value={editInsumo.unidad}
                  onChange={(e) => setEditInsumo({ ...editInsumo, unidad: e.target.value })}
                  placeholder="Ej: vasos, litros, kg"
                />
              </label>

              <label className="campo">
                <span className="campo__etiqueta">Capacidad lleno (100%)</span>
                <input
                  className="campo__input pregunta__input"
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={editInsumo.capacidad}
                  onChange={(e) => setEditInsumo({ ...editInsumo, capacidad: e.target.value })}
                />
              </label>

              <label className="campo">
                <span className="campo__etiqueta">Cantidad a pedir</span>
                <input
                  className="campo__input pregunta__input"
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={editInsumo.cantidadPedido}
                  onChange={(e) => setEditInsumo({ ...editInsumo, cantidadPedido: e.target.value })}
                />
              </label>

              <label className="campo">
                <span className="campo__etiqueta">Costo unitario ($)</span>
                <input
                  className="campo__input pregunta__input"
                  type="number"
                  min="0"
                  step="any"
                  value={editInsumo.costoUnitario}
                  onChange={(e) => setEditInsumo({ ...editInsumo, costoUnitario: e.target.value })}
                  placeholder="Ej: 45"
                />
              </label>

              <label className="campo">
                <span className="campo__etiqueta">Margen de seguridad (días)</span>
                <input
                  className="campo__input pregunta__input"
                  type="number"
                  min="0"
                  max="30"
                  required
                  value={editInsumo.margenDias}
                  onChange={(e) => setEditInsumo({ ...editInsumo, margenDias: e.target.value })}
                />
              </label>

              <label className="campo" style={{ gridColumn: '1 / -1' }}>
                <span className="campo__etiqueta">Proveedor</span>
                <select
                  className="campo__input pregunta__input"
                  value={editInsumo.proveedorId}
                  onChange={(e) => setEditInsumo({ ...editInsumo, proveedorId: e.target.value })}
                >
                  <option value="">Sin proveedor</option>
                  {proveedores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} ({p.dias_entrega}d)
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="campo">
              <span className="campo__etiqueta">Ícono</span>
              <div className="icono-picker">
                {ICONOS_DISPONIBLES.map((ic) => (
                  <button
                    key={ic.id}
                    type="button"
                    className={`icono-opcion ${editInsumo.icono === ic.id ? 'icono-opcion--activo' : ''}`}
                    onClick={() => setEditInsumo({ ...editInsumo, icono: ic.id })}
                    title={ic.etiqueta}
                  >
                    <InsumoIcon nombre={ic.id} size={32} />
                    <span>{ic.etiqueta}</span>
                  </button>
                ))}
              </div>
            </div>

            {errorForm && <p className="error" role="alert">{errorForm}</p>}

            <div className="modal__acciones">
              <button type="button" className="btn btn--fantasma" disabled={guardando} onClick={() => setEditInsumo(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn--primario" disabled={guardando}>
                {guardando ? 'Guardando…' : 'Guardar insumo'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editProv && (
        <div className="hoja-fondo" onClick={() => !guardando && setEditProv(null)}>
          <form className="modal" onSubmit={submitProv} onClick={(e) => e.stopPropagation()}>
            <header className="hoja__titulo">
              <h2>{editProv.id ? 'Editar proveedor' : 'Nuevo proveedor'}</h2>
              <button type="button" className="hoja__cerrar" onClick={() => setEditProv(null)} aria-label="Cerrar">
                ✕
              </button>
            </header>

            <div className="form-columna">
              <label className="campo">
                <span className="campo__etiqueta">Nombre</span>
                <input
                  className="campo__input pregunta__input"
                  required
                  maxLength={80}
                  value={editProv.nombre}
                  onChange={(e) => setEditProv({ ...editProv, nombre: e.target.value })}
                  placeholder="Ej: Distribuidora Norte"
                />
              </label>

              <label className="campo">
                <span className="campo__etiqueta">WhatsApp (formato internacional)</span>
                <input
                  className="campo__input pregunta__input"
                  required
                  value={editProv.whatsapp}
                  onChange={(e) => setEditProv({ ...editProv, whatsapp: e.target.value })}
                  placeholder="+5491112345678"
                />
              </label>

              <label className="campo">
                <span className="campo__etiqueta">Días que tarda en entregar</span>
                <input
                  className="campo__input pregunta__input"
                  type="number"
                  min="0"
                  max="30"
                  required
                  value={editProv.diasEntrega}
                  onChange={(e) => setEditProv({ ...editProv, diasEntrega: e.target.value })}
                />
              </label>
            </div>

            {errorForm && <p className="error" role="alert">{errorForm}</p>}

            <div className="modal__acciones">
              <button type="button" className="btn btn--fantasma" disabled={guardando} onClick={() => setEditProv(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn--primario" disabled={guardando}>
                {guardando ? 'Guardando…' : 'Guardar proveedor'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editLocal && (
        <div className="hoja-fondo" onClick={() => !guardando && setEditLocal(null)}>
          <form className="modal" onSubmit={submitLocal} onClick={(e) => e.stopPropagation()}>
            <header className="hoja__titulo">
              <h2>{editLocal.id ? 'Editar sucursal' : 'Nueva sucursal'}</h2>
              <button type="button" className="hoja__cerrar" onClick={() => setEditLocal(null)} aria-label="Cerrar">
                ✕
              </button>
            </header>

            <div className="form-columna">
              <label className="campo">
                <span className="campo__etiqueta">Nombre de la sucursal</span>
                <input
                  className="campo__input pregunta__input"
                  required
                  maxLength={80}
                  value={editLocal.nombre}
                  onChange={(e) => setEditLocal({ ...editLocal, nombre: e.target.value })}
                  placeholder="Ej: Café Al Paso · Palermo"
                />
              </label>
              <label className="campo">
                <span className="campo__etiqueta">Dirección</span>
                <input
                  className="campo__input pregunta__input"
                  maxLength={120}
                  value={editLocal.direccion}
                  onChange={(e) => setEditLocal({ ...editLocal, direccion: e.target.value })}
                  placeholder="Ej: Honduras 4820"
                />
              </label>
            </div>

            {errorForm && <p className="error" role="alert">{errorForm}</p>}

            <div className="modal__acciones">
              <button type="button" className="btn btn--fantasma" disabled={guardando} onClick={() => setEditLocal(null)}>
                Cancelar
              </button>
              <button type="submit" className="btn btn--primario" disabled={guardando}>
                {guardando ? 'Guardando…' : 'Guardar sucursal'}
              </button>
            </div>
          </form>
        </div>
      )}

      {aBorrar && (
        <ModalConfirmacion
          titulo={`¿Borrar ${aBorrar.item.nombre}?`}
          descripcion={
            aBorrar.tipo === 'insumo'
              ? 'Se eliminará el insumo junto con su historial de stock y pedidos.'
              : 'Los insumos asociados a este proveedor quedarán sin proveedor asignado.'
          }
          textoConfirmar="Sí, borrar"
          peligroso
          cargando={guardando}
          onConfirmar={confirmarBorrado}
          onCancelar={() => setABorrar(null)}
        />
      )}

      {cambiandoPin && (
        <PinPad
          titulo="Nuevo PIN de 4 dígitos"
          subtitulo="Elegí 4 números para desbloquear el modo encargado en el servidor."
          onValidar={async (nuevoPin) => {
            await onCambiarPin(nuevoPin);
          }}
          onExito={() => setCambiandoPin(false)}
          onCancelar={() => setCambiandoPin(false)}
        />
      )}
    </section>
  );
}
