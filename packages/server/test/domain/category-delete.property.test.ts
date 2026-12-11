import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { TODAY, createServices, dump } from '../helpers/services.js';

// Property 9: una categoría con gastos o presupuestos no se elimina; una sin ninguno se elimina
// y deja de poder usarse. Validates: Requirements 4.5, 4.6, 4.8
describe('Property 9: eliminación de categorías', () => {
  it('el resultado depende solo de si tiene gastos o presupuestos', () => {
    fc.assert(
      fc.property(fc.nat(3), fc.nat(2), (nExpenses, nBudgets) => {
        const s = createServices();
        const c = s.categories.create('Objetivo');
        if (!c.ok) throw new Error('creación fallida');
        const id = c.value.id;
        for (let i = 0; i < nExpenses; i++) {
          s.expenses.create({ amount: '1', categoryId: id, date: TODAY });
        }
        for (let i = 1; i <= nBudgets; i++) {
          s.budgets.create({
            limit: '1',
            categoryId: id,
            periodType: 'custom',
            periodStart: `2025-0${i}-01`,
            periodEnd: `2025-0${i}-28`,
          });
        }
        const before = dump(s.store);
        const r = s.categories.delete(id);

        if (nExpenses > 0) {
          expect(!r.ok && r.errors.map((e) => e.code)).toEqual([ErrorCode.CATEGORY_HAS_EXPENSES]);
          expect(dump(s.store)).toEqual(before);
        } else if (nBudgets > 0) {
          expect(!r.ok && r.errors.map((e) => e.code)).toEqual([ErrorCode.CATEGORY_HAS_BUDGETS]);
          expect(dump(s.store)).toEqual(before);
        } else {
          expect(r.ok).toBe(true);
          const use = s.expenses.create({ amount: '1', categoryId: id, date: TODAY });
          expect(!use.ok && use.errors.map((e) => e.code)).toEqual([ErrorCode.CATEGORY_NOT_FOUND]);
          const again = s.categories.delete(id);
          expect(!again.ok && again.errors[0]?.code).toBe(ErrorCode.CATEGORY_ID_NOT_FOUND);
        }
      }),
    );
  });
});
