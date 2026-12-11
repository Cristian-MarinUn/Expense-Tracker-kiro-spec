import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ErrorCode, formatCents, type BudgetInput } from '@expense-tracker/shared';
import { SEED, createServices, dump } from '../helpers/services.js';
import { pastDateArb, validAmountArb } from './service-arbitraries.js';

const budgetInputArb: fc.Arbitrary<BudgetInput> = fc
  .tuple(validAmountArb, fc.constantFrom('day', 'week', 'month', 'custom' as const), pastDateArb, pastDateArb)
  .filter(([, , a, b]) => a !== b)
  .map(([limit, periodType, a, b]) => ({
    limit,
    categoryId: SEED.id,
    periodType,
    periodStart: a < b ? a : b,
    periodEnd: a < b ? b : a,
  }));

// Property 19: creación de presupuestos y rechazo de duplicados. Validates: Requirements 7.1, 7.6
describe('Property 19: presupuestos', () => {
  it('se crea, se lee igual y un duplicado (categoría + periodo) se rechaza sin cambios', () => {
    fc.assert(
      fc.property(budgetInputArb, validAmountArb, (input, otherLimit) => {
        const s = createServices();
        const r = s.budgets.create(input);
        if (!r.ok) throw new Error(`creación fallida: ${JSON.stringify(r.errors)}`);
        expect(formatCents(r.value.limit)).toBe(input.limit);
        expect(s.budgets.get(r.value.id)).toEqual(r);

        const before = dump(s.store);
        const dup = s.budgets.create({ ...input, limit: otherLimit });
        expect(!dup.ok && dup.errors.map((e) => e.code)).toEqual([ErrorCode.BUDGET_DUPLICATE]);
        expect(dump(s.store)).toEqual(before);
      }),
    );
  });

  it('modificar un presupuesto sin cambiar el periodo no cuenta como duplicado', () => {
    fc.assert(
      fc.property(budgetInputArb, validAmountArb, (input, newLimit) => {
        const s = createServices();
        const r = s.budgets.create(input);
        if (!r.ok) throw new Error('creación fallida');
        expect(s.budgets.update(r.value.id, { ...input, limit: newLimit }).ok).toBe(true);
      }),
    );
  });

  it('límite no positivo, periodo invertido y categoría inexistente se acumulan', () => {
    const r = createServices().budgets.create({
      limit: '0',
      categoryId: 'nope',
      periodType: 'custom',
      periodStart: '2025-02-01',
      periodEnd: '2025-01-01',
    });
    expect(!r.ok && r.errors.map((e) => e.code)).toEqual([
      ErrorCode.BUDGET_LIMIT_NOT_POSITIVE,
      ErrorCode.INVALID_DATE_RANGE,
      ErrorCode.CATEGORY_NOT_FOUND,
    ]);
  });

  it('evaluateAlerts clasifica por el gasto dentro del periodo del presupuesto', () => {
    const s = createServices();
    const b = s.budgets.create({
      limit: '100',
      categoryId: SEED.id,
      periodType: 'month',
      periodStart: '2025-05-01',
      periodEnd: '2025-05-31',
    });
    if (!b.ok) throw new Error('creación fallida');
    s.expenses.create({ amount: '80', categoryId: SEED.id, date: '2025-05-10' });
    s.expenses.create({ amount: '500', categoryId: SEED.id, date: '2025-04-30' }); // fuera del periodo
    const may = { type: 'month' as const, start: '2025-05-01', end: '2025-05-31' };

    expect(s.budgets.evaluateAlerts(may)).toEqual({
      ok: true,
      value: [{ budgetId: b.value.id, categoryId: SEED.id, level: 'warning', percentConsumed: 80 }],
    });
    s.expenses.create({ amount: '20', categoryId: SEED.id, date: '2025-05-31' });
    expect(s.budgets.evaluateAlerts(may)).toMatchObject({ value: [{ level: 'exceeded', amountOver: 0 }] });
    expect(s.budgets.evaluateAlerts({ type: 'month', start: '2025-07-01', end: '2025-07-31' })).toEqual({
      ok: true,
      value: [],
    });
  });
});
