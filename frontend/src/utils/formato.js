// Formateo de números para mostrar (estilo argentino: 1.250,5)
const numeroFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const pesosFmt = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });

/** 83.3333 → "83,3" · 1250 → "1.250" */
export const numero = (n) => (Number.isFinite(n) ? numeroFmt.format(n) : '—');

/** 41500 → "$ 41.500" */
export const pesos = (n) => (Number.isFinite(n) ? pesosFmt.format(n) : '—');

/** Días de autonomía para mostrar grande: null → "—", infinita → "+30", 0.4 → "<1" */
export function textoAutonomia(a) {
  if (a === null || a === undefined) return '—';
  if (a === 'infinita') return '+30';
  return a < 1 ? '<1' : String(Math.floor(a));
}
