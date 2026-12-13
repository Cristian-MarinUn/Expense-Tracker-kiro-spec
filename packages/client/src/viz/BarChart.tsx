// Barras verticales: una por categoría, con el gasto sobre el límite. Las alturas crecen al aparecer.

import { motion, useReducedMotion } from 'motion/react';

export interface Bar {
  /** Identificador estable de la barra (la etiqueta puede repetirse mientras cargan los nombres). */
  key: string;
  label: string;
  /** Valor de la barra (lo gastado). */
  value: number;
  /** Tope de la columna (el presupuesto). */
  max: number;
  color: string;
  /** Texto que se muestra sobre la barra. */
  valueLabel: string;
  /** Texto accesible completo de la barra. */
  description: string;
}

export function BarChart({ bars, title }: { bars: Bar[]; title: string }) {
  const reduce = useReducedMotion() === true;
  return (
    <ul aria-label={title} className="m-0 flex list-none items-end justify-around gap-3 p-0 sm:gap-6">
      {bars.map((bar, i) => {
        const ratio = bar.max <= 0 ? 0 : Math.min(bar.value / bar.max, 1);
        const over = bar.max > 0 && bar.value > bar.max;
        return (
          <li key={bar.key} className="flex min-w-0 flex-1 flex-col items-center gap-2">
            <span className="sr-only">{bar.description}</span>
            <span aria-hidden="true" className={`text-xs font-semibold tabular-nums ${over ? 'text-rose-300' : 'text-slate-200'}`}>
              {bar.valueLabel}
            </span>
            <div
              aria-hidden="true"
              className="relative flex h-36 w-full max-w-14 items-end overflow-hidden rounded-t-lg bg-slate-800 ring-1 ring-slate-700"
            >
              <motion.div
                className="w-full rounded-t-lg"
                style={{ backgroundColor: over ? '#fb7185' : bar.color, originY: 1 }}
                initial={reduce ? false : { height: '0%' }}
                animate={{ height: `${String(Math.max(ratio * 100, ratio > 0 ? 3 : 0))}%` }}
                transition={{ duration: 0.6, delay: 0.15 + Math.min(i, 5) * 0.08, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
            <span aria-hidden="true" className="w-full truncate text-center text-xs text-slate-300">
              {bar.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
