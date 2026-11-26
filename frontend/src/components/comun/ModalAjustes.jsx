// Panel de Ajustes de la aplicación: apariencia (oscuro/claro/auto), tamaño táctil,
// animaciones, vibración, instalación como App Android/iOS/Web y accesos de cuenta.
import { useEffect } from 'react';

const TEMAS = [
  { id: 'oscuro', icono: '🌙', titulo: 'Oscuro', desc: 'Ideal cierre nocturno' },
  { id: 'claro', icono: '☀️', titulo: 'Claro', desc: 'Ideal sol / día' },
  { id: 'auto', icono: '🖥️', titulo: 'Automático', desc: 'Sigue al dispositivo' },
];

const ESCALAS = [
  { id: 'compacto', titulo: 'Compacto', desc: 'Más info en pantalla (Web)' },
  { id: 'normal', titulo: 'Equilibrado', desc: 'Recomendado' },
  { id: 'grande', titulo: 'Mostrador', desc: 'Botones extra grandes' },
];

export default function ModalAjustes({
  preferencias,
  tienda,
  cuotaIA,
  onAbrirAuth,
  onAbrirTiendaIA,
  onBloquearCajero,
  onCerrar,
}) {
  const { prefs, actualizar, puedeInstalar, instalarApp, esIOS, esStandalone } = preferencias;

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onCerrar]);

  return (
    <div className="hoja-fondo" onClick={onCerrar}>
      <div className="modal modal--ancho" role="dialog" aria-modal="true" aria-label="Ajustes de StockTouch" onClick={(e) => e.stopPropagation()}>
        <header className="hoja__titulo">
          <h2>🎛️ Ajustes y apariencia</h2>
          <button type="button" className="hoja__cerrar" onClick={onCerrar} aria-label="Cerrar">
            ✕
          </button>
        </header>

        <div className="ajustes-bloque">
          <span className="ajustes-bloque__titulo">Tema visual</span>
          <div className="ajustes-opciones ajustes-opciones--tres">
            {TEMAS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`ajuste-card ${prefs.tema === t.id ? 'ajuste-card--activo' : ''}`}
                onClick={() => actualizar({ tema: t.id })}
              >
                <span className="ajuste-card__icono">{t.icono}</span>
                <strong>{t.titulo}</strong>
                <span className="texto-suave">{t.desc}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="ajustes-bloque">
          <span className="ajustes-bloque__titulo">Tamaño de interfaz</span>
          <div className="ajustes-opciones ajustes-opciones--tres">
            {ESCALAS.map((e) => (
              <button
                key={e.id}
                type="button"
                className={`ajuste-card ${prefs.escala === e.id ? 'ajuste-card--activo' : ''}`}
                onClick={() => actualizar({ escala: e.id })}
              >
                <strong>{e.titulo}</strong>
                <span className="texto-suave">{e.desc}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="ajustes-bloque">
          <span className="ajustes-bloque__titulo">Experiencia táctil y rendimiento</span>
          <div className="ajustes-switches">
            <label className="switch-fila">
              <div>
                <strong>Animaciones fluidas</strong>
                <div className="texto-suave">Transiciones suaves entre pantallas y tarjetas</div>
              </div>
              <input
                type="checkbox"
                className="switch-input"
                checked={prefs.animaciones}
                onChange={(e) => actualizar({ animaciones: e.target.checked })}
              />
            </label>
            <label className="switch-fila">
              <div>
                <strong>Respuesta háptica (vibración)</strong>
                <div className="texto-suave">Pulso táctil sutil al marcar insumos en celular o tablet Android</div>
              </div>
              <input
                type="checkbox"
                className="switch-input"
                checked={prefs.haptica}
                onChange={(e) => actualizar({ haptica: e.target.checked })}
              />
            </label>
          </div>
        </div>

        <div className="ajustes-bloque">
          <span className="ajustes-bloque__titulo">Instalar como App (Android · iOS · Escritorio)</span>
          <div className="ajustes-install">
            {esStandalone ? (
              <p className="texto-suave">✓ Ya estás usando StockTouch instalado como aplicación.</p>
            ) : puedeInstalar ? (
              <div className="ajustes-install__fila">
                <p className="texto-suave">Instalala en tu pantalla principal para abrirla a pantalla completa y sin conexión.</p>
                <button type="button" className="btn btn--primario btn--chico" onClick={instalarApp}>
                  📲 Instalar App
                </button>
              </div>
            ) : esIOS ? (
              <p className="texto-suave">
                En <b>iPhone / iPad (Safari)</b>: tocá el botón <b>Compartir</b> (cuadrado con flecha arriba) y elegí{' '}
                <b>“Agregar a inicio”</b> para usarla como app nativa.
              </p>
            ) : (
              <p className="texto-suave">
                En <b>Android / Chrome / Edge</b>: abrí el menú del navegador (⋮) y tocá <b>“Instalar aplicación”</b> o{' '}
                <b>“Agregar a pantalla principal”</b>.
              </p>
            )}
          </div>
        </div>

        <div className="ajustes-bloque separador">
          <span className="ajustes-bloque__titulo">Accesos rápidos de tienda</span>
          <div className="atajos">
            <button
              type="button"
              className="btn btn--secundario btn--chico"
              onClick={() => {
                onCerrar();
                onAbrirAuth();
              }}
            >
              🏪 {tienda ? tienda.nombreComercial : 'Cuenta de tienda'}
            </button>
            <button
              type="button"
              className="btn btn--secundario btn--chico"
              onClick={() => {
                onCerrar();
                onAbrirTiendaIA();
              }}
            >
              ⚡ Plan y Créditos IA ({cuotaIA?.disponiblesTotal ?? 0})
            </button>
            <button
              type="button"
              className="btn btn--fantasma btn--chico"
              onClick={() => {
                onCerrar();
                onBloquearCajero();
              }}
            >
              🔒 Activar Modo Cajero
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
