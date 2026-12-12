import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { createServices } from '../helpers/services.js';
import { validExpenseInputArb } from './service-arbitraries.js';

// Property 8: eliminar y luego leer devuelve no encontrado. Validates: Requirements 3.2, 3.4
describe('Property 8: eliminar y leer', () => {
  it('tras delete, get falla y el resto de gastos sigue igual', () => {
    fc.assert(
      fc.property(fc.array(validExpenseInputArb, { minLength: 1, maxLength: 8 }), fc.nat(), (inputs, pick) => {
        const s = createServices();
        const created = inputs.map((i) => {
          const r = s.expenses.create(i);
          if (!r.ok) throw new Error('creación fallida');
          return r.value;
        });
        const victim = created[pick % created.length]!;

        expect(s.expenses.delete(victim.id)).toEqual({ ok: true, value: undefined });
        const read = s.expenses.get(victim.id);
        expect(!read.ok && read.errors[0]?.code).toBe(ErrorCode.EXPENSE_NOT_FOUND);

        const list = s.expenses.list();
        const remaining = created.filter((e) => e.id !== victim.id).map((e) => e.id).sort();
        expect(list.ok && list.value.map((e) => e.id).sort()).toEqual(remaining);

        const again = s.expenses.delete(victim.id);
        expect(!again.ok && again.errors[0]?.code).toBe(ErrorCode.EXPENSE_NOT_FOUND);
      }),
    );
  });
});
