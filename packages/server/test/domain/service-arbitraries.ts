// Generadores de entradas para las pruebas de servicios. Cada generador de campo devuelve el
// valor junto con el error esperado: es un oráculo independiente de los validadores.
import fc from 'fast-check';
import { ErrorCode, MAX_CENTS, daysInMonth, formatCents, type ExpenseInput } from '@expense-tracker/shared';
import { SEED, TODAY } from '../helpers/services.js';

type Field<T> = fc.Arbitrary<[T, ErrorCode | null]>;

function tagged<T>(arb: fc.Arbitrary<T>, code: ErrorCode | null): fc.Arbitrary<[T, ErrorCode | null]> {
  return arb.map((v) => [v, code]);
}

export const validAmountArb = fc.integer({ min: 1, max: MAX_CENTS }).map(formatCents);

export const pastDateArb = fc
  .record({
    y: fc.integer({ min: 2000, max: 2025 }),
    m: fc.integer({ min: 1, max: 12 }),
    d: fc.integer({ min: 1, max: 31 }),
  })
  .map(
    ({ y, m, d }) =>
      `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, daysInMonth(y, m))).padStart(2, '0')}`,
  )
  .filter((d) => d <= TODAY);

export const descriptionArb = fc.string({ maxLength: 500, unit: 'grapheme-ascii' });

export const amountField: Field<string> = fc.oneof(
  { weight: 3, arbitrary: tagged(validAmountArb, null) },
  { weight: 1, arbitrary: tagged(fc.constantFrom('0', '0.00', '-1', '-0.50'), ErrorCode.AMOUNT_NOT_POSITIVE) },
  {
    weight: 1,
    arbitrary: tagged(
      fc.constantFrom('1.234', '1000000000.00', 'abc', '', '1,50', '1e3'),
      ErrorCode.AMOUNT_OUT_OF_RANGE,
    ),
  },
);

export const dateField: Field<string> = fc.oneof(
  { weight: 3, arbitrary: tagged(pastDateArb, null) },
  { weight: 1, arbitrary: tagged(fc.constantFrom('2025-06-16', '2026-01-01', '2099-12-31'), ErrorCode.DATE_IN_FUTURE) },
  { weight: 1, arbitrary: tagged(fc.constantFrom('2025-02-30', '2023-02-29', '15/06/2025', ''), ErrorCode.INVALID_DATE) },
);

export const descriptionField: Field<string | undefined> = fc.oneof(
  { weight: 3, arbitrary: tagged(fc.option(descriptionArb, { nil: undefined }), null) },
  {
    weight: 1,
    arbitrary: tagged(
      fc.integer({ min: 501, max: 600 }).map((n) => 'x'.repeat(n)),
      ErrorCode.DESCRIPTION_TOO_LONG,
    ),
  },
);

export const categoryField: Field<string> = fc.oneof(
  { weight: 3, arbitrary: tagged(fc.constant(SEED.id), null) },
  { weight: 1, arbitrary: tagged(fc.constant('no-existe'), ErrorCode.CATEGORY_NOT_FOUND) },
);

/** Entrada de gasto y lista ordenada de errores esperados (monto, fecha, descripción, categoría). */
export const expenseInputCase = fc
  .tuple(amountField, dateField, descriptionField, categoryField)
  .map(([[amount, ea], [date, ed], [description, eds], [categoryId, ec]]) => {
    const input: ExpenseInput = { amount, categoryId, date };
    if (description !== undefined) input.description = description;
    const expected = [ea, ed, eds, ec].filter((c): c is ErrorCode => c !== null);
    return { input, expected };
  });

export const validExpenseInputArb = fc
  .tuple(validAmountArb, pastDateArb, fc.option(descriptionArb, { nil: undefined }))
  .map(([amount, date, description]) => {
    const input: ExpenseInput = { amount, categoryId: SEED.id, date };
    if (description !== undefined) input.description = description;
    return input;
  });
