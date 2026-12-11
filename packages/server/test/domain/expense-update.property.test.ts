import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createServices } from '../helpers/services.js';
import { validExpenseInputArb } from './service-arbitraries.js';

// Property 2: round-trip editar y leer un gasto. Validates: Requirements 2.1, 2.2
describe('Property 2: editar y leer un gasto', () => {
  it('update conserva id y createdAt y get devuelve los nuevos datos', () => {
    fc.assert(
      fc.property(validExpenseInputArb, validExpenseInputArb, (original, change) => {
        const s = createServices();
        const created = s.expenses.create(original);
        if (!created.ok) throw new Error('creación fallida');
        const updated = s.expenses.update(created.value.id, change);
        if (!updated.ok) throw new Error(`edición fallida: ${JSON.stringify(updated.errors)}`);
        expect(updated.value.id).toBe(created.value.id);
        expect(updated.value.createdAt).toBe(created.value.createdAt);
        expect(updated.value.date).toBe(change.date);
        expect(updated.value.description).toBe(change.description ?? '');
        expect(s.expenses.get(created.value.id)).toEqual(updated);
        expect(s.store.expenses.size).toBe(1);
      }),
    );
  });
});
