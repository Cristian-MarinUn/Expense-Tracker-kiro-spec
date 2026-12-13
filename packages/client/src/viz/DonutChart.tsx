// Gráfico circular (donut) en SVG propio. Cada tramo se dibuja con una animación; el contenido
// accesible es una lista con los valores, no el dibujo.

import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export interface DonutChartProps {
  segments: DonutSegment[];
  /** Texto accesible del conjunto. */
  title: string;
  /** Contenido del centro (p. ej. un porcentaje). */
  center?: ReactNode;
  size?: number;
}

const RADIUS = 42;
const STROKE = 12;

export function DonutChart({ segments, title, center, size = 168 }: DonutChartProps) {
  const reduce = useReducedMotion() === true;
  const total = segments.reduce((sum, s) => sum + Math.max(s.value, 0), 0);

  let acc = 0;
  const arcs = segments
    .filter((s) => s.value > 0)
    .map((s) => {
      const fraction = total === 0 ? 0 : s.value / total;
      const start = acc;
      acc += fraction;
      return { ...s, fraction, start };
    });

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        role="img"
        aria-label={title}
        className="-rotate-90"
      >
        <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-slate-800" />
        {arcs.map((arc, i) => (
          <motion.circle
            key={arc.label}
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            stroke={arc.color}
            strokeLinecap="butt"
            initial={reduce ? false : { pathLength: 0, pathOffset: arc.start }}
            animate={{ pathLength: Math.max(arc.fraction - (arcs.length > 1 ? 0.008 : 0), 0), pathOffset: arc.start }}
            transition={{ duration: 0.9, delay: 0.1 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
      </svg>
      {center !== undefined && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {center}
        </div>
      )}
    </div>
  );
}
