// Pequeños componentes de presentación reutilizables (solo estilos de Tailwind).

import type {
  ComponentProps,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'dangerGhost';
type ButtonSize = 'md' | 'sm';

const BUTTON_BASE =
  'inline-flex items-center justify-center gap-1 rounded-md font-medium transition duration-150 enabled:active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 disabled:opacity-60';
const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-500 hover:shadow-md hover:shadow-indigo-500/25 disabled:hover:bg-indigo-600 disabled:hover:shadow-none',
  secondary:
    'border border-slate-500 bg-slate-800 text-slate-100 shadow-sm hover:bg-slate-700 disabled:hover:bg-slate-800',
  danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700 disabled:hover:bg-red-600',
  ghost: 'text-indigo-300 hover:bg-indigo-950 disabled:hover:bg-transparent',
  dangerGhost: 'text-red-300 hover:bg-red-950 disabled:hover:bg-transparent',
};
const BUTTON_SIZES: Record<ButtonSize, string> = {
  md: 'px-4 py-2 text-sm',
  sm: 'px-2.5 py-1 text-sm',
};

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md'): string {
  return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]}`;
}

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({ variant, size, className = '', type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={`${buttonClass(variant, size)} ${className}`} {...rest} />;
}

export const LABEL_CLASS = 'mb-1 block text-sm font-medium text-slate-200';
const CONTROL_CLASS =
  'block w-full rounded-md border border-slate-500 bg-slate-950 px-3 py-2 text-sm text-slate-100 shadow-sm placeholder:text-slate-400 focus:border-indigo-400 focus:outline-2 focus:outline-indigo-400 aria-invalid:border-red-400 aria-invalid:focus:outline-red-400 disabled:bg-slate-800 disabled:text-slate-400';

export function Input({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${CONTROL_CLASS} ${className}`} {...rest} />;
}

export function Select({ className = '', ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${CONTROL_CLASS} ${className}`} {...rest} />;
}

export function Textarea({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} className={`${CONTROL_CLASS} ${className}`} {...rest} />;
}

/** Contenedor de un campo de formulario (el <label> lo aporta cada componente). */
export function Field({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={className}>{children}</div>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-slate-700 bg-slate-800/60 p-4 shadow-sm ${className}`}>
      {children}
    </div>
  );
}

/** Mensaje de error de campo (rojo, bajo el control). Úselo dentro de un contenedor role="alert". */
export const FIELD_ERROR_CLASS = 'mt-1 text-sm text-red-300';
/** Contenedor de lista de mensajes de error. */
export const ERROR_BOX_CLASS = 'mt-1 space-y-0.5 text-sm text-red-300 [&>p]:m-0';

/** Tarjeta de la pantalla principal de Gastos (fondo, borde y sombra comunes). */
export const CARD_CLASS = 'rounded-2xl border border-slate-700/70 bg-slate-900/70 p-5 shadow-lg shadow-black/20 ring-1 ring-white/5';
/** Título de tarjeta de la pantalla principal de Gastos. */
export const CARD_TITLE_CLASS = 'm-0 text-base font-semibold text-slate-100';

export const PAGE_TITLE_CLASS = 'mb-4 text-xl font-semibold tracking-tight text-slate-50';
export const SECTION_TITLE_CLASS = 'mb-2 text-base font-semibold text-slate-100';
export const EMPTY_CLASS = 'rounded-md border border-dashed border-slate-600 bg-slate-800/30 px-4 py-8 text-center text-sm text-slate-400';

export { Dialog, type DialogProps } from './Dialog.js';
