// Modal comercial de acceso por Tienda (login por email+contraseña, registro de nueva empresa y cierre de sesión).
import { useEffect, useState } from 'react';

export default function ModalAuthTienda({
  tienda,
  autenticado,
  onLogin,
  onRegistro,
  onLogout,
  onCerrar,
}) {
  const [modo, setModo] = useState('login'); // 'login' | 'registro'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nombreComercial, setNombreComercial] = useState('');
  const [nombreLocal, setNombreLocal] = useState('');
  const [direccion, setDireccion] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && !cargando && onCerrar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [cargando, onCerrar]);

  async function enviar(e) {
    e.preventDefault();
    setCargando(true);
    setError(null);
    try {
      if (modo === 'login') {
        await onLogin({ email, password });
      } else {
        await onRegistro({ nombreComercial, email, password, nombreLocal, direccion });
      }
      onCerrar();
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="hoja-fondo" onClick={() => !cargando && onCerrar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Cuenta de tienda" onClick={(e) => e.stopPropagation()}>
        <header className="hoja__titulo">
          <h2>🏪 Cuenta de tienda</h2>
          <button type="button" className="hoja__cerrar" disabled={cargando} onClick={onCerrar} aria-label="Cerrar">
            ✕
          </button>
        </header>

        {autenticado && tienda && (
          <div className="cuenta-activa">
            <div>
              <strong>{tienda.nombreComercial}</strong>
              <div className="texto-suave">
                {tienda.email} · Plan <b style={{ textTransform: 'uppercase' }}>{tienda.plan}</b>
              </div>
            </div>
            <button
              type="button"
              className="btn btn--fantasma btn--chico btn--texto-peligro"
              disabled={cargando}
              onClick={async () => {
                setCargando(true);
                await onLogout();
                setCargando(false);
                onCerrar();
              }}
            >
              Cerrar sesión
            </button>
          </div>
        )}

        <div className="filtros">
          <button
            type="button"
            className={`filtro ${modo === 'login' ? 'filtro--activo' : ''}`}
            onClick={() => {
              setModo('login');
              setError(null);
            }}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            className={`filtro ${modo === 'registro' ? 'filtro--activo' : ''}`}
            onClick={() => {
              setModo('registro');
              setError(null);
            }}
          >
            Registrar nueva tienda
          </button>
        </div>

        <form className="form-columna" onSubmit={enviar}>
          {modo === 'registro' && (
            <>
              <label className="campo">
                <span className="campo__etiqueta">Nombre de la empresa / marca</span>
                <input
                  className="campo__input pregunta__input"
                  required
                  minLength={2}
                  maxLength={80}
                  value={nombreComercial}
                  onChange={(e) => setNombreComercial(e.target.value)}
                  placeholder="Ej: Cafetería Bonafide Palermo"
                />
              </label>
              <label className="campo">
                <span className="campo__etiqueta">Nombre de la primera sucursal (opcional)</span>
                <input
                  className="campo__input pregunta__input"
                  maxLength={80}
                  value={nombreLocal}
                  onChange={(e) => setNombreLocal(e.target.value)}
                  placeholder="Ej: Sucursal Centro"
                />
              </label>
              <label className="campo">
                <span className="campo__etiqueta">Dirección (opcional)</span>
                <input
                  className="campo__input pregunta__input"
                  maxLength={120}
                  value={direccion}
                  onChange={(e) => setDireccion(e.target.value)}
                  placeholder="Ej: Av. Santa Fe 2450"
                />
              </label>
            </>
          )}

          <label className="campo">
            <span className="campo__etiqueta">Email de la tienda</span>
            <input
              className="campo__input pregunta__input"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="dueño@tutienda.com"
            />
          </label>

          <label className="campo">
            <span className="campo__etiqueta">Contraseña {modo === 'registro' ? '(mínimo 8 caracteres)' : ''}</span>
            <input
              className="campo__input pregunta__input"
              type="password"
              required
              minLength={modo === 'registro' ? 8 : 1}
              autoComplete={modo === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </label>

          {modo === 'login' && (
            <p className="texto-suave">
              Cuenta demo lista para probar: <code>demo@stocktouch.app</code> · clave: <code>stocktouch123</code>
            </p>
          )}

          {error && <p className="error" role="alert">{error}</p>}

          <div className="modal__acciones">
            <button type="button" className="btn btn--fantasma" disabled={cargando} onClick={onCerrar}>
              Cancelar
            </button>
            <button type="submit" className="btn btn--primario" disabled={cargando}>
              {cargando ? 'Ingresando…' : modo === 'login' ? 'Entrar a mi tienda' : 'Crear tienda gratis'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
