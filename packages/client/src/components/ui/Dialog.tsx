// Diálogo modal reutilizable: se pinta en un portal sobre `body`, atrapa el foco, se cierra con
// Escape o pulsando fuera, bloquea el desplazamiento del fondo y devuelve el foco a quien lo abrió.
// Entra y sale con una animación breve (sin movimiento si el usuario pide reducirlo).

import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SIZES = { md: 'max-w-2xl', lg: 'max-w-4xl' } as const;

export interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  size?: keyof typeof SIZES;
}

/** Diálogos abiertos a la vez: el fondo solo recupera su desplazamiento cuando se cierra el último. */
let openDialogs = 0;
let savedOverflow = '';

export function Dialog({ title, onClose, children, size = 'lg' }: DialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() === true;

  // Foco inicial dentro del diálogo, bloqueo del fondo y restauración del foco al cerrar.
  useEffect(() => {
    const previous = document.activeElement;
    if (openDialogs === 0) savedOverflow = document.body.style.overflow;
    openDialogs += 1;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    return () => {
      openDialogs -= 1;
      if (openDialogs === 0) document.body.style.overflow = savedOverflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const panel = panelRef.current;
    // Los eventos de un diálogo anidado (en otro portal) los gestiona ese diálogo.
    if (!panel || !(event.target instanceof Node) || !panel.contains(event.target)) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (focusables.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusables[0] as HTMLElement;
    const last = focusables[focusables.length - 1] as HTMLElement;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return createPortal(
    <motion.div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={`flex max-h-[92dvh] w-full ${SIZES[size]} flex-col rounded-t-2xl bg-slate-900 shadow-2xl ring-1 ring-slate-700 outline-none sm:rounded-2xl`}
        initial={reduce ? false : { opacity: 0, y: 28, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.98 }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <h2 id={titleId} className="m-0 text-lg font-semibold text-slate-50">
            {title}
          </h2>
          <button
            type="button"
            aria-label={`Cerrar: ${title}`}
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5 fill-none stroke-current" strokeWidth="1.8" strokeLinecap="round">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
