import fc from 'fast-check';
import type { Category, Expense } from '@expense-tracker/shared';

// Generadores compartidos por las pruebas de propiedades del dominio.
// Se usa un universo pequeño de valores para provocar colisiones (mismas fechas, categorías...).

export const CATEGORY_IDS = ['cat-a', 'cat-b', 'cat-c', 'cat-d'] as const;

export const dateArb = fc
  .record({ m: fc.integer({ min: 1, max: 3 }), d: fc.integer({ min: 1, max: 28 }) })
  .map(({ m, d }) => `2025-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);

const instantArb = fc
  .integer({ min: Date.UTC(2025, 0, 1), max: Date.UTC(2025, 0, 1) + 1000 })
  .map((ms) => new Date(ms).toISOString());

const descriptionArb = fc.constantFrom('', 'Café', 'cafe con leche', 'TAXI', 'Niño', 'almuerzo', 'súper');

export const expenseArb = (id: string) =>
  fc.record({
    id: fc.constant(id),
    amount: fc.integer({ min: 1, max: 99_999_999_999 }),
    categoryId: fc.constantFrom(...CATEGORY_IDS),
    date: dateArb,
    description: descriptionArb,
    createdAt: instantArb,
  });

/** Lista de gastos con ids únicos. */
export const expensesArb = fc
  .array(fc.constant(null), { maxLength: 40 })
  .chain((slots) => (slots.length === 0 ? fc.constant([] as Expense[]) : fc.tuple(...slots.map((_, i) => expenseArb(`e-${String(i).padStart(3, '0')}`)))))
  .map((list) => [...list] as Expense[]);

export const categories: Category[] = CATEGORY_IDS.map((id, i) => ({
  id,
  name: ['Transporte', 'Comida', 'Ocio', 'Comida rápida'][i] ?? id,
  isSeed: i === 0,
}));
