// Gráfica de barras continua: un solo área con eje vertical (% del límite de cada presupuesto),
// líneas de referencia y barras pegadas con una separación mínima uniforme. Los nombres van
// rotados bajo el eje. Las barras crecen al aparecer; la que supera su límite sale en rojo.

import { motion, useReducedMotion } from 'motion/react';

export interface Bar {
  /** Identificador estable de la barra (la etiqueta puede repetirse mientras cargan los nombres). */
  key: string;
  label: string;
  /** Valor de la barra (lo gastado). */
  value: number;
  /** Tope de la barra (el presupuesto); la barra mide `value / max`. */
  max: number;
  color: string;
  /** Importe gastado, en texto (se ofrece como ayuda al pasar el ratón). */
  valueLabel: string;
  /** Categoría sin presupuesto: no hay barra que medir, se rotula «Sin presupuesto». */
  noBudget?: boolean;
  /** Texto accesible completo de la barra. */
  description: string;
}

const TICKS = [0, 25, 50, 75, 100] as const;

export function BarChart({ bars, title }: { bars: Bar[]; title: string }) {
  const reduce = useReducedMotion() === true;
  return (
    <div className="min-w-0">
      <p aria-hidden="true" className="m-0 mb-2 text-[11px] text-slate-400">
        % gastado del límite de cada presupuesto
      </p>
      <div className="mt-4 flex gap-2">
        <div aria-hidden="true" className="relative h-44 w-9 shrink-0 text-right text-[10px] tabular-nums text-slate-400">
          {TICKS.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ bottom: `${String(tick)}%` }}>
              {tick} %
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-44 border-b border-l border-slate-500">
            {TICKS.slice(1).map((tick) => (
              <div
                key={tick}
                aria-hidden="true"
                className={`absolute inset-x-0 border-t ${tick === 100 ? 'border-dashed border-slate-500' : 'border-slate-800'}`}
                style={{ bottom: `${String(tick)}%` }}
              />
            ))}
            <ul aria-label={title} className="absolute inset-0 m-0 flex list-none items-end gap-0.5 p-0 px-1">
              {bars.map((bar, i) => {
                const ratio = bar.max <= 0 ? 0 : bar.value / bar.max;
                const over = ratio > 1;
                const percent = Math.floor(ratio * 100 + 1e-9);
                // La altura sigue al eje: el 100 % es la línea discontinua; lo que la supera se corta ahí.
                const height = Math.min(Math.max(ratio * 100, ratio > 0 ? 2 : 0), 100);
                return (
                  <li
                    key={bar.key}
                    className="relative h-full min-w-0 flex-1"
                  >
                    <span className="sr-only">{bar.description}</span>
                    {bar.noBudget === true && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-1 flex justify-center text-[10px] text-slate-500 [writing-mode:vertical-rl]"
                      >
                        <span className="rotate-180">Sin presupuesto</span>
                      </span>
                    )}
                    {bar.noBudget !== true && (
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-0 text-center text-[10px] font-semibold tabular-nums ${over ? 'text-rose-300' : 'text-slate-200'}`}
                      style={{ bottom: `calc(${String(height)}% + 2px)` }}
                    >
                      {over ? '▲ ' : ''}{percent} %
                    </span>
                    )}
                    <motion.div
                      aria-hidden="true"
                      className="absolute bottom-0 left-1/2 w-full max-w-7 -translate-x-1/2 rounded-t-sm"
                      style={{ backgroundColor: over ? '#fb7185' : bar.color }}
                      initial={reduce ? false : { height: '0%' }}
                      animate={{ height: `${String(height)}%` }}
                      transition={{ duration: 0.6, delay: 0.15 + Math.min(i, 5) * 0.08, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
          <div aria-hidden="true" className="flex h-20 items-start gap-0.5 px-1">
            {bars.map((bar) => (
              <div key={bar.key} className="relative h-full min-w-0 flex-1">
                <span className="absolute right-1/2 top-1.5 max-w-24 origin-top-right -rotate-45 truncate whitespace-nowrap pr-1 text-xs text-slate-300">
                  {bar.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
