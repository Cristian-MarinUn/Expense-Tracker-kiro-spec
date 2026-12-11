import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Period } from '@expense-tracker/shared';
import { summaryByCategory, totalForPeriod } from '../../src/domain/pure/index.js';
import { categories, dateArb, expensesArb } from './arbitraries.js';

const periodArb: fc.Arbitrary<Period> = fc
  .tuple(dateArb, dateArb)
  .map(([a, b]) => (a <= b ? { type: 'custom', start: a, end: b } : { type: 'custom', start: b, end: a }));

// Property 15: la suma de subtotales = total del periodo. Validates: Requirements 6.1, 6.2, 6.3
describe('Property 15: subtotales y total', () => {
  it('Σ subtotales = total y solo aparecen categorías con gastos', () => {
    fc.assert(
      fc.property(expensesArb, periodArb, (expenses, period) => {
        const summary = summaryByCategory(expenses, categories, period);
        const total = totalForPeriod(expenses, period);
        expect(summary.reduce((s, c) => s + c.subtotal, 0)).toBe(total);
        for (const c of summary) {
          expect(c.subtotal).toBeGreaterThan(0);
          expect(expenses.some((e) => e.categoryId === c.categoryId && e.date >= period.start && e.date <= period.end)).toBe(true);
        }
        expect(new Set(summary.map((c) => c.categoryId)).size).toBe(summary.length);
      }),
    );
  });

  it('orden: subtotal desc y nombre asc en empate', () => {
    fc.assert(
      fc.property(expensesArb, periodArb, (expenses, period) => {
        const s = summaryByCategory(expenses, categories, period);
        for (let i = 1; i < s.length; i++) {
          const [a, b] = [s[i - 1]!, s[i]!];
          expect(a.subtotal > b.subtotal || (a.subtotal === b.subtotal && a.categoryName <= b.categoryName)).toBe(true);
        }
      }),
    );
  });

  it('usa el nombre de la categoría y, si no existe, su id', () => {
    const period: Period = { type: 'day', start: '2025-01-01', end: '2025-01-01' };
    const base = { date: '2025-01-01', description: '', createdAt: 't' };
    const s = summaryByCategory(
      [
        { ...base, id: '1', amount: 5, categoryId: 'cat-b' },
        { ...base, id: '2', amount: 5, categoryId: 'huérfana' },
        { ...base, id: '3', amount: 9, categoryId: 'cat-a' },
      ],
      categories,
      period,
    );
    expect(s.map((c) => c.categoryName)).toEqual(['Transporte', 'Comida', 'huérfana']);
  });
});
