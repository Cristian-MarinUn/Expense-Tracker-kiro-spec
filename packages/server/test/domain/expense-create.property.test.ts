import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseAmount } from '@expense-tracker/shared';
import { createServices } from '../helpers/services.js';
import { validExpenseInputArb } from './service-arbitraries.js';

// Property 1: round-trip crear y leer un gasto. Validates: Requirements 1.1, 1.2, 1.9
describe('Property 1: crear y leer un gasto', () => {
  it('get(create(x).id) devuelve los mismos datos, con descripción "" por defecto', () => {
    fc.assert(
      fc.property(validExpenseInputArb, (input) => {
        const s = createServices();
        const created = s.expenses.create(input);
        if (!created.ok) throw new Error(`creación fallida: ${JSON.stringify(created.errors)}`);
        expect(s.expenses.get(created.value.id)).toEqual(created);
        const amount = parseAmount(input.amount);
        expect(created.value).toMatchObject({
          amount: amount.ok ? amount.value : NaN,
          categoryId: input.categoryId,
          date: input.date,
          description: input.description ?? '',
        });
        expect(s.expenses.list()).toEqual({ ok: true, value: [created.value] });
      }),
    );
  });

  it('cada gasto recibe un id distinto', () => {
    fc.assert(
      fc.property(fc.array(validExpenseInputArb, { minLength: 1, maxLength: 15 }), (inputs) => {
        const s = createServices();
        const ids = inputs.map((i) => {
          const r = s.expenses.create(i);
          return r.ok ? r.value.id : null;
        });
        expect(new Set(ids).size).toBe(inputs.length);
        expect(ids).not.toContain(null);
        expect(s.store.expenses.size).toBe(inputs.length);
      }),
    );
  });
});
