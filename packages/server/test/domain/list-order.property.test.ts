import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyFilter, compareExpensesForList } from '../../src/domain/pure/index.js';
import { expensesArb } from './arbitraries.js';

// Property 11: orden del listado. Validates: Requirements 5.1
describe('Property 11: orden del listado', () => {
  it('date desc, createdAt desc, id asc', () => {
    fc.assert(
      fc.property(expensesArb, (expenses) => {
        const list = applyFilter(expenses, {});
        for (let i = 1; i < list.length; i++) {
          const [a, b] = [list[i - 1]!, list[i]!];
          const okOrder =
            a.date > b.date ||
            (a.date === b.date && (a.createdAt > b.createdAt || (a.createdAt === b.createdAt && a.id < b.id)));
          if (!okOrder) return false;
        }
        return true;
      }),
    );
  });

  it('el orden no depende del orden de entrada y no modifica la entrada', () => {
    fc.assert(
      fc.property(expensesArb.chain((e) => fc.tuple(fc.constant(e), fc.shuffledSubarray(e, { minLength: e.length }))), ([a, b]) => {
        const snapshot = [...a];
        expect(applyFilter(b, {})).toEqual(applyFilter(a, {}));
        expect(a).toEqual(snapshot);
      }),
    );
  });

  it('compareExpensesForList devuelve 0 solo para el mismo gasto', () => {
    const e = { id: 'x', amount: 1, categoryId: 'c', date: '2025-01-01', description: '', createdAt: 't' };
    expect(compareExpensesForList(e, { ...e })).toBe(0);
    expect(compareExpensesForList(e, { ...e, id: 'y' })).toBeLessThan(0);
  });
});
