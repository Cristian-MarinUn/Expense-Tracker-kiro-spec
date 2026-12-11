import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createServices, dump } from '../helpers/services.js';
import { expenseInputCase, validExpenseInputArb } from './service-arbitraries.js';

// Property 3: una entrada inválida se rechaza con todas sus reglas incumplidas y no modifica el
// estado. Validates: Requirements 1.4, 1.5, 1.6, 1.7, 1.8, 2.4, 2.5
const invalidCase = expenseInputCase.filter((c) => c.expected.length > 0);

describe('Property 3: entradas inválidas', () => {
  it('create devuelve exactamente los errores del oráculo y no guarda nada', () => {
    fc.assert(
      fc.property(invalidCase, ({ input, expected }) => {
        const s = createServices();
        const before = dump(s.store);
        const r = s.expenses.create(input);
        expect(r.ok ? [] : r.errors.map((e) => e.code)).toEqual(expected);
        expect(dump(s.store)).toEqual(before);
      }),
      { numRuns: 300 },
    );
  });

  it('update devuelve los mismos errores y conserva el gasto previo', () => {
    fc.assert(
      fc.property(validExpenseInputArb, invalidCase, (original, { input, expected }) => {
        const s = createServices();
        const created = s.expenses.create(original);
        if (!created.ok) throw new Error('creación fallida');
        const before = dump(s.store);
        const r = s.expenses.update(created.value.id, input);
        expect(r.ok ? [] : r.errors.map((e) => e.code)).toEqual(expected);
        expect(dump(s.store)).toEqual(before);
      }),
      { numRuns: 200 },
    );
  });

  it('cada error indica su campo', () => {
    const fields = ['amount', 'date', 'description', 'categoryId'];
    fc.assert(
      fc.property(invalidCase, ({ input }) => {
        const r = createServices().expenses.create(input);
        return !r.ok && r.errors.every((e) => fields.includes(e.field ?? ''));
      }),
    );
  });
});
