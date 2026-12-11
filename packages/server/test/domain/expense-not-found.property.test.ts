import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { createServices, dump } from '../helpers/services.js';
import { validExpenseInputArb } from './service-arbitraries.js';

// Property 7: las operaciones sobre ids inexistentes no modifican el estado. Validates: Requirements 2.3, 3.5
describe('Property 7: identificadores inexistentes', () => {
  it('get, update y delete devuelven EXPENSE_NOT_FOUND sin cambios', () => {
    fc.assert(
      fc.property(
        fc.array(validExpenseInputArb, { maxLength: 5 }),
        fc.string({ minLength: 1 }).filter((id) => !id.startsWith('id-')),
        validExpenseInputArb,
        (existing, missingId, change) => {
          const s = createServices();
          existing.forEach((e) => s.expenses.create(e));
          const before = dump(s.store);
          const results = [
            s.expenses.get(missingId),
            s.expenses.update(missingId, change),
            s.expenses.delete(missingId),
          ];
          for (const r of results) {
            expect(r.ok ? null : r.errors.map((e) => e.code)).toEqual([ErrorCode.EXPENSE_NOT_FOUND]);
          }
          expect(dump(s.store)).toEqual(before);
        },
      ),
    );
  });

  it('un id inexistente tiene prioridad sobre los errores de validación', () => {
    const r = createServices().expenses.update('nope', { amount: '-1', categoryId: 'x', date: 'x' });
    expect(!r.ok && r.errors.map((e) => e.code)).toEqual([ErrorCode.EXPENSE_NOT_FOUND]);
  });
});
