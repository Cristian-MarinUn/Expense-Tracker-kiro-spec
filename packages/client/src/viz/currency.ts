// Formato de moneda de la interfaz: pesos colombianos con puntos de miles (p. ej. «$ 416.000 cop»).

import type { Money } from '@expense-tracker/shared';

/** Entero con puntos de miles; no depende del ICU del navegador, así que sale igual en todas partes. */
function groupThousands(integer: number): string {
  return String(integer).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Céntimos → «$ 416.000 cop». Si hay céntimos se muestran con coma («$ 1.250,50 cop»).
 * Admite negativos («-$ 50 cop»), útil para un saldo que se pasó del presupuesto.
 */
export function formatCop(cents: Money, options: { suffix?: boolean } = {}): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const pesos = Math.trunc(abs / 100);
  const rest = abs % 100;
  const decimals = rest === 0 ? '' : `,${String(rest).padStart(2, '0')}`;
  const body = `$ ${groupThousands(pesos)}${decimals}${options.suffix === false ? '' : ' cop'}`;
  return negative ? `-${body}` : body;
}
