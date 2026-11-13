// Los 4 niveles visuales del cierre. El usuario NUNCA tipea números:
// toca uno de estos y listo. Los valores salen de /shared/niveles.js,
// el mismo archivo que usa el backend para validar.
import { VALORES_NIVEL, ETIQUETAS_NIVEL, NIVELES as N } from '../../../shared/niveles.js';

const COLOR_NIVEL = {
  [N.LLENO]: 'var(--ok)',
  [N.MITAD]: 'var(--mitad)',
  [N.POCO]: 'var(--alerta)',
  [N.VACIO]: 'var(--critico)',
};

export const NIVELES = VALORES_NIVEL.map((valor) => ({
  valor,
  etiqueta: ETIQUETAS_NIVEL[valor],
  color: COLOR_NIVEL[valor],
}));

export const nivelInfo = (valor) => NIVELES.find((n) => n.valor === valor) ?? null;

export const ESTADOS = {
  ok: { etiqueta: 'Tranqui', color: 'var(--ok)' },
  alerta: { etiqueta: 'Atención', color: 'var(--alerta)' },
  critico: { etiqueta: 'Crítico', color: 'var(--critico)' },
  sin_datos: { etiqueta: 'Sin datos', color: 'var(--texto-suave)' },
};
