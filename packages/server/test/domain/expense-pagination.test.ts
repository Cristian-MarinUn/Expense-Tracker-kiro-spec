// Paginación por cursor del listado de gastos (ExpenseService.listPage).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PAGE_SIZE, ErrorCode, MAX_PAGE_SIZE } from '@expense-tracker/shared';
import { decodeCursor, encodeCursor } from '../../src/domain/pure/pagination.js';
import { SEED, createServices } from '../helpers/services.js';

function withExpenses(descriptions: string[], dates?: string[]) {
  const s = createServices();
  const ids: string[] = [];
  descriptions.forEach((description, i) => {
    const r = s.expenses.create({
      amount: String(i + 1),
      categoryId: SEED.id,
      date: dates?.[i] ?? `2025-03-${String((i % 28) + 1).padStart(2, '0')}`,
      description,
    });
    if (!r.ok) throw new Error('alta fallida');
    ids.push(r.value.id);
  });
  return { s, ids };
}

describe('listPage', () => {
  it('por defecto devuelve a lo sumo DEFAULT_PAGE_SIZE y un cursor si hay más', () => {
    const { s } = withExpenses(Array.from({ length: DEFAULT_PAGE_SIZE + 5 }, (_, i) => `gasto ${i}`));
    const r = s.expenses.listPage();
    expect(r.ok && r.value.items).toHaveLength(DEFAULT_PAGE_SIZE);
    expect(r.ok && r.value.nextCursor).not.toBeNull();
    const second = s.expenses.listPage({}, { cursor: r.ok ? r.value.nextCursor! : '' });
    expect(second.ok && second.value.items).toHaveLength(5);
    expect(second.ok && second.value.nextCursor).toBeNull();
  });

  it('sin más páginas no hay cursor', () => {
    const { s } = withExpenses(['a', 'b']);
    const r = s.expenses.listPage({}, { limit: 2 });
    expect(r.ok && r.value.nextCursor).toBeNull();
    expect(r.ok && r.value.items).toHaveLength(2);
  });

  it('la búsqueda se aplica antes del límite: las páginas contienen solo coincidencias', () => {
    const { s } = withExpenses(['Café 1', 'otro', 'CAFETERÍA', 'nada', 'cafe 4', 'más']);
    const p1 = s.expenses.listPage({ search: 'cafe' }, { limit: 2 });
    expect(p1.ok && p1.value.items).toHaveLength(2);
    expect(p1.ok && p1.value.nextCursor).not.toBeNull();
    const p2 = s.expenses.listPage({ search: 'cafe' }, { limit: 2, cursor: p1.ok ? p1.value.nextCursor! : '' });
    expect(p2.ok && p2.value.items).toHaveLength(1);
    expect(p2.ok && p2.value.nextCursor).toBeNull();
  });

  it('un cursor sigue siendo válido si se borra el gasto al que apuntaba', () => {
    const { s } = withExpenses(['a', 'b', 'c', 'd']);
    const p1 = s.expenses.listPage({}, { limit: 2 });
    if (!p1.ok) throw new Error('p1');
    const last = p1.value.items[1]!;
    s.expenses.delete(last.id);
    const rest = s.expenses.listPage({}, { cursor: p1.value.nextCursor! });
    expect(rest.ok && rest.value.items).toHaveLength(2);
    expect(rest.ok && rest.value.items.every((e) => e.id !== last.id)).toBe(true);
  });

  it('un límite o un cursor inválidos dan INVALID_PAGE_REQUEST', () => {
    const { s } = withExpenses(['a']);
    for (const page of [{ limit: 0 }, { limit: -1 }, { limit: 1.5 }, { limit: MAX_PAGE_SIZE + 1 }, { cursor: 'no-es-un-cursor' }, { cursor: '' }]) {
      const r = s.expenses.listPage({}, page);
      expect(!r.ok && r.errors.map((e) => e.code)).toEqual([ErrorCode.INVALID_PAGE_REQUEST]);
    }
    expect(s.expenses.listPage({}, { limit: MAX_PAGE_SIZE }).ok).toBe(true);
  });

  it('valida el filtro igual que list', () => {
    const r = createServices().expenses.listPage({ dateFrom: '2025-02-02', dateTo: '2025-02-01' });
    expect(!r.ok && r.errors.map((e) => e.code)).toEqual([ErrorCode.INVALID_DATE_RANGE]);
  });

  it('propiedad: recorrer todas las páginas reproduce exactamente list(), sin repetir ni omitir', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom('2025-03-01', '2025-03-02', '2025-03-03'), fc.constantFrom('café', 'Cafe', 'taxi', '')), { maxLength: 40 }),
        fc.integer({ min: 1, max: 12 }),
        fc.constantFrom('', 'cafe', 'TAXI'),
        (rows, limit, search) => {
          const { s } = withExpenses(rows.map((r) => r[1]), rows.map((r) => r[0]));
          const filter = search ? { search } : {};
          const full = s.expenses.list(filter);
          if (!full.ok) return false;
          const seen: string[] = [];
          let cursor: string | undefined;
          for (let guard = 0; guard < 100; guard++) {
            const page = s.expenses.listPage(filter, cursor === undefined ? { limit } : { limit, cursor });
            if (!page.ok) return false;
            if (page.value.items.length > limit) return false;
            seen.push(...page.value.items.map((e) => e.id));
            if (page.value.nextCursor === null) break;
            cursor = page.value.nextCursor;
          }
          return JSON.stringify(seen) === JSON.stringify(full.value.map((e) => e.id));
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('cursor', () => {
  it('codifica y decodifica la posición; rechaza basura', () => {
    const e = { id: 'x', date: '2025-01-02', createdAt: '2025-01-02T10:00:00.000Z' } as Parameters<typeof encodeCursor>[0];
    expect(decodeCursor(encodeCursor(e))).toEqual({ date: e.date, createdAt: e.createdAt, id: 'x' });
    expect(decodeCursor('%%%')).toBeNull();
    expect(decodeCursor(Buffer.from('[1,2,3]').toString('base64url'))).toBeNull();
    expect(decodeCursor(Buffer.from('{"a":1}').toString('base64url'))).toBeNull();
  });
});
