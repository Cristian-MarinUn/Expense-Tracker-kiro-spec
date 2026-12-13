// Entrada suave de una tarjeta (aparece y sube unos píxeles). Con «reducir movimiento» solo aparece.

import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';

export interface RevealProps {
  children: ReactNode;
  /** Retraso en segundos, para escalonar varias tarjetas. */
  delay?: number;
  className?: string;
}

export function Reveal({ children, delay = 0, className }: RevealProps) {
  const reduce = useReducedMotion() === true;
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
