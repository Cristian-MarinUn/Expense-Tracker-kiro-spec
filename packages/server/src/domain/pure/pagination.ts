// Paginación por cursor del listado de gastos.
//
// El cursor identifica la posición de un gasto en el orden total del listado (`date` desc,
// `createdAt` desc, `id` asc), no un número de fila: si entre dos páginas se crean o borran
// gastos, la página siguiente continúa justo después del último gasto visto, sin repetir ni
// saltarse ninguno que ya existiera.

import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '@expense-tracker/shared';
import type { Expense, ExpensePage } from '@expense-tracker/shared';

import { compareExpensesForList, type ListOrderKey } from './applyFilter.js';

/** Posición en el orden del listado. */
type CursorKey = ListOrderKey;

export interface PageRequest {
  limit?: number;
  cursor?: string;
}

export function encodeCursor(expense: Expense): string {
  const key: CursorKey = { date: expense.date, createdAt: expense.createdAt, id: expense.id };
  return Buffer.from(JSON.stringify([key.date, key.createdAt, key.id]), 'utf8').toString('base64url');
}

/** `null` si el texto no es un cursor generado por `encodeCursor`. */
export function decodeCursor(cursor: string): CursorKey | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!Array.isArray(parsed) || parsed.length !== 3 || !parsed.every((v) => typeof v === 'string')) return null;
    const [date, createdAt, id] = parsed as [string, string, string];
    return { date, createdAt, id };
  } catch {
    return null;
  }
}

/** `limit` válido (1..MAX_PAGE_SIZE, por defecto DEFAULT_PAGE_SIZE) o `null`. */
export function resolveLimit(limit: number | undefined): number | null {
  if (limit === undefined) return DEFAULT_PAGE_SIZE;
  return Number.isInteger(limit) && limit >= 1 && limit <= MAX_PAGE_SIZE ? limit : null;
}

/**
 * Corta una lista ya ordenada con `compareExpensesForList`: devuelve hasta `limit` gastos que
 * van después de `after` (o desde el principio) y el cursor de la página siguiente si quedan más.
 */
export function pageOf(sorted: readonly Expense[], limit: number, after?: CursorKey): ExpensePage {
  const start = after
    ? sorted.findIndex((e) => compareExpensesForList(e, after) > 0)
    : 0;
  if (start < 0) return { items: [], nextCursor: null };
  const items = sorted.slice(start, start + limit);
  const last = items[items.length - 1];
  const more = start + limit < sorted.length;
  return { items, nextCursor: more && last ? encodeCursor(last) : null };
}
