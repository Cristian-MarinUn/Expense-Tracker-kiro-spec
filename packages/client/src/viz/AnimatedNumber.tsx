// Cifra que «cuenta» hasta su valor. Los lectores de pantalla reciben solo el valor final.

import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

export interface AnimatedNumberProps {
  value: number;
  format: (value: number) => string;
  className?: string;
  /** Duración de la cuenta, en segundos. */
  duration?: number;
}

export function AnimatedNumber({ value, format, className, duration = 0.9 }: AnimatedNumberProps) {
  const reduce = useReducedMotion() === true;
  const [shown, setShown] = useState(reduce ? value : 0);
  const from = useRef(reduce ? value : 0);

  useEffect(() => {
    if (reduce) {
      from.current = value;
      setShown(value);
      return undefined;
    }
    const controls = animate(from.current, value, {
      duration,
      ease: 'easeOut',
      onUpdate: (latest) => {
        from.current = latest;
        setShown(latest);
      },
    });
    return () => {
      controls.stop();
    };
  }, [value, reduce, duration]);

  return (
    <span className={className}>
      <span className="sr-only">{format(value)}</span>
      <span aria-hidden="true">{format(Math.round(shown))}</span>
    </span>
  );
}
