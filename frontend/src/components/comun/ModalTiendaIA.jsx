// Tienda comercial integrada: packs de preguntas IA extra + planes SaaS mensuales + historial de compras.
import { useEffect, useState } from 'react';
import { pesos } from '../../utils/formato.js';

export default function ModalTiendaIA({
  cuotaIA,
  catalogo,
  compras = [],
  online,
  onComprar,
  onCerrar,
}) {
  const [tab, setTab] = useState('packs'); // 'packs' | 'planes' | 'compras'
  const [comprandoId, setComprandoId] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && !comprandoId && onCerrar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [comprandoId, onCerrar]);

  const packs = catalogo?.packs ?? [];
  const planes = catalogo?.planes ?? [];

  async function comprar(payload, id) {
    setComprandoId(id);
    setError(null);
    try {
      await onComprar(payload);
    } catch (err) {
      setError(err.message);
    } finally {
      setComprandoId(null);
    }
  }

  return (
    <div className="hoja-fondo" onClick={() => !comprandoId && onCerrar()}>
      <div className="modal modal--ancho" role="dialog" aria-modal="true" aria-label="Créditos IA y Planes" onClick={(e) => e.stopPropagation()}>
        <header className="hoja__titulo">
          <h2>⚡ Créditos IA y Planes StockTouch</h2>
          <button type="button" className="hoja__cerrar" disabled={Boolean(comprandoId)} onClick={onCerrar} aria-label="Cerrar">
            ✕
          </button>
        </header>

        {cuotaIA && (
          <div className="cuota-resumen-modal">
            <div>
              <span className="texto-suave">Plan actual</span>
              <strong style={{ textTransform: 'uppercase' }}>{cuotaIA.plan}</strong>
            </div>
            <div>
              <span className="texto-suave">Cuota de hoy</span>
              <strong>
                {cuotaIA.restantesHoy}/{cuotaIA.limiteDiario} disponibles
              </strong>
            </div>
            <div>
              <span className="texto-suave">Créditos extra</span>
              <strong style={{ color: 'var(--acento)' }}>{cuotaIA.creditosExtra} sin vencimiento</strong>
            </div>
          </div>
        )}

        <div className="filtros">
          <button type="button" className={`filtro ${tab === 'packs' ? 'filtro--activo' : ''}`} onClick={() => setTab('packs')}>
            ⚡ Packs de preguntas
          </button>
          <button type="button" className={`filtro ${tab === 'planes' ? 'filtro--activo' : ''}`} onClick={() => setTab('planes')}>
            🚀 Planes mensuales
          </button>
          <button type="button" className={`filtro ${tab === 'compras' ? 'filtro--activo' : ''}`} onClick={() => setTab('compras')}>
            🧾 Historial ({compras.length})
          </button>
        </div>

        {error && <p className="error" role="alert">{error}</p>}

        {tab === 'packs' && (
          <div className="pricing-grilla">
            {packs.map((p) => (
              <article key={p.id} className={`pricing-card ${p.destacado ? 'pricing-card--destacado' : ''}`}>
                <div className="pricing-card__top">
                  <h3>{p.nombre}</h3>
                  {p.ahorro && <span className="chip chip--chico chip--ok">{p.ahorro}</span>}
                </div>
                <strong className="pricing-card__precio">{pesos(p.precioArs)}</strong>
                <p className="texto-suave">{p.descripcion}</p>
                <button
                  type="button"
                  className={`btn ${p.destacado ? 'btn--primario' : 'btn--secundario'} btn--chico`}
                  disabled={!online || Boolean(comprandoId)}
                  onClick={() => comprar({ packId: p.id }, p.id)}
                >
                  {comprandoId === p.id ? 'Acreditando…' : `Comprar (+${p.creditos} ${p.creditos === 1 ? 'pregunta' : 'preguntas'})`}
                </button>
              </article>
            ))}
          </div>
        )}

        {tab === 'planes' && (
          <div className="pricing-grilla pricing-grilla--tres">
            {planes.map((pl) => {
              const esActual = cuotaIA?.plan === pl.id;
              return (
                <article key={pl.id} className={`pricing-card ${pl.destacado ? 'pricing-card--destacado' : ''}`}>
                  <div className="pricing-card__top">
                    <h3>{pl.nombre}</h3>
                    {esActual && <span className="chip chip--chico chip--ok">Actual</span>}
                  </div>
                  <strong className="pricing-card__precio">
                    {pl.precioMensualArs === 0 ? 'Gratis' : `${pesos(pl.precioMensualArs)}/mes`}
                  </strong>
                  <ul className="pricing-lista">
                    {pl.beneficios.map((b) => (
                      <li key={b}>✓ {b}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className={`btn ${pl.destacado ? 'btn--primario' : 'btn--secundario'} btn--chico`}
                    disabled={esActual || !online || Boolean(comprandoId)}
                    onClick={() => comprar({ planId: pl.id }, pl.id)}
                  >
                    {esActual ? 'Plan activo' : comprandoId === pl.id ? 'Activando…' : `Elegir ${pl.nombre}`}
                  </button>
                </article>
              );
            })}
          </div>
        )}

        {tab === 'compras' && (
          compras.length === 0 ? (
            <p className="texto-suave">Todavía no registraste compras de créditos ni upgrades.</p>
          ) : (
            <ul className="cierres-lista">
              {compras.map((c) => (
                <li key={c.id} className="cierres-lista__item">
                  <div>
                    <strong>{c.descripcion}</strong>
                    <div className="texto-suave">
                      {new Date(c.creado_en.replace(' ', 'T') + 'Z').toLocaleString('es-AR', {
                        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                      })}{' '}
                      · {c.estado}
                    </div>
                  </div>
                  <strong>{pesos(c.monto_ars)}</strong>
                </li>
              ))}
            </ul>
          )
        )}

        <p className="texto-suave" style={{ textAlign: 'center', fontSize: 13 }}>
          💳 Checkout en modo demo instantáneo · Arquitectura lista para conectar webhook de Mercado Pago / Stripe.
        </p>
      </div>
    </div>
  );
}
