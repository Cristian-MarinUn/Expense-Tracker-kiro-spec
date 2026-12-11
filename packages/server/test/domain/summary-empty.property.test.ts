import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Period } from '@expense-tracker/shared';
import { summaryByCategory, totalForPeriod } from '../../src/domain/pure/index.js';
import { categories, expensesArb } from './arbitraries.js';

// Property 16: el total de un periodo sin gastos es cero. Validates: Requirements 6.4
describe('Property 16: periodo sin gastos', () => {
  const emptyPeriod: Period = { type: 'month', start: '2030-01-01', end: '2030-01-31' };

  it('total 0 y resumen vacío cuando ningún gasto cae en el periodo', () => {
    fc.assert(
      fc.property(expensesArb, (expenses) => {
        expect(totalForPeriod(expenses, emptyPeriod)).toBe(0);
        expect(summaryByCategory(expenses, categories, emptyPeriod)).toEqual([]);
      }),
    );
  });

  it('total 0 sin gastos', () => {
    expect(totalForPeriod([], emptyPeriod)).toBe(0);
  });
});
