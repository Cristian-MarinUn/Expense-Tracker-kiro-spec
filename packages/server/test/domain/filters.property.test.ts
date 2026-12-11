import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ExpenseFilter } from '@expense-tracker/shared';
import { applyFilter } from '../../src/domain/pure/index.js';
import { CATEGORY_IDS, dateArb, expensesArb } from './arbitraries.js';

const filterArb: fc.Arbitrary<ExpenseFilter> = fc.record(
  {
    categoryId: fc.constantFrom(...CATEGORY_IDS, 'inexistente'),
    dateFrom: dateArb,
    dateTo: dateArb,
    search: fc.constantFrom('', 'cafe', 'CAFÉ', 'nino', 'xyz', 'a'),
  },
  { requiredKeys: [] },
);

const ids = (list: { id: string }[]) => new Set(list.map((e) => e.id));

// Property 12: filtros combinados = intersección de filtros individuales. Validates: Requirements 5.2, 5.3, 5.6
describe('Property 12: filtros combinados', () => {
  it('equivale a la intersección de cada criterio aplicado por separado', () => {
    fc.assert(
      fc.property(expensesArb, filterArb, (expenses, filter) => {
        const combined = ids(applyFilter(expenses, filter));
        const singles = (Object.keys(filter) as (keyof ExpenseFilter)[]).map((k) =>
          ids(applyFilter(expenses, { [k]: filter[k] })),
        );
        const expected = new Set(expenses.map((e) => e.id).filter((id) => singles.every((s) => s.has(id))));
        expect(combined).toEqual(expected);
      }),
    );
  });

  it('cada criterio individual cumple su definición', () => {
    fc.assert(
      fc.property(expensesArb, filterArb, (expenses, filter) => {
        for (const e of applyFilter(expenses, filter)) {
          if (filter.categoryId !== undefined) expect(e.categoryId).toBe(filter.categoryId);
          if (filter.dateFrom !== undefined) expect(e.date >= filter.dateFrom).toBe(true);
          if (filter.dateTo !== undefined) expect(e.date <= filter.dateTo).toBe(true);
        }
      }),
    );
  });

  it('el rango de fechas es inclusivo en ambos extremos', () => {
    fc.assert(
      fc.property(expensesArb, dateArb, (expenses, day) => {
        const got = ids(applyFilter(expenses, { dateFrom: day, dateTo: day }));
        expect(got).toEqual(new Set(expenses.filter((e) => e.date === day).map((e) => e.id)));
      }),
    );
  });

  it('búsqueda insensible a mayúsculas y acentos', () => {
    const base = { amount: 1, categoryId: 'c', date: '2025-01-01', createdAt: 't' };
    const list = [
      { ...base, id: '1', description: 'Café con leche' },
      { ...base, id: '2', description: 'CAFETERÍA' },
      { ...base, id: '3', description: 'Té' },
    ];
    expect(applyFilter(list, { search: 'cafe' }).map((e) => e.id)).toEqual(['1', '2']);
    expect(applyFilter(list, { search: '' })).toHaveLength(3);
  });
});
