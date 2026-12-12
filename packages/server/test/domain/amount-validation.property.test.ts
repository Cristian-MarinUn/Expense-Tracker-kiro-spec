import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ErrorCode, MAX_CENTS, parseAmount } from '@expense-tracker/shared';
import { SEED, createServices } from '../helpers/services.js';

/** Oráculo independiente, con BigInt, para el primer error esperado de un texto de monto. */
function oracle(text: string): ErrorCode | null {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!m) return ErrorCode.AMOUNT_OUT_OF_RANGE;
  const integer = m[2] ?? '0';
  const decimals = m[3] ?? '';
  const isZero = BigInt(integer) === 0n && /^0*$/.test(decimals);
  if (m[1] === '-' || isZero) return ErrorCode.AMOUNT_NOT_POSITIVE;
  if (decimals.length > 2) return ErrorCode.AMOUNT_OUT_OF_RANGE;
  const cents = BigInt(integer) * 100n + BigInt(decimals.padEnd(2, '0'));
  return cents > BigInt(MAX_CENTS) ? ErrorCode.AMOUNT_OUT_OF_RANGE : null;
}

const decimalText = fc
  .tuple(
    fc.boolean(),
    fc.stringMatching(/^\d{1,13}$/),
    fc.option(fc.stringMatching(/^\d{1,4}$/), { nil: undefined }),
  )
  .map(([neg, int, dec]) => `${neg ? '-' : ''}${int}${dec === undefined ? '' : '.' + dec}`);

const anyText = fc.oneof({ weight: 4, arbitrary: decimalText }, { weight: 1, arbitrary: fc.string({ maxLength: 15 }) });

// Property 4: validación del rango y formato de montos. Validates: Requirements 1.4, 1.5, 7.5
describe('Property 4: validación de montos y límites', () => {
  it('parseAmount coincide con el oráculo', () => {
    fc.assert(
      fc.property(anyText, (text) => {
        const r = parseAmount(text);
        expect(r.ok ? null : r.errors[0]?.code).toBe(oracle(text.trim()));
      }),
      { numRuns: 1000 },
    );
  });

  it('el límite de un presupuesto sigue las mismas reglas, con BUDGET_LIMIT_NOT_POSITIVE', () => {
    fc.assert(
      fc.property(anyText, (limit) => {
        const r = createServices().budgets.create({
          limit,
          categoryId: SEED.id,
          periodType: 'custom',
          periodStart: '2025-01-01',
          periodEnd: '2025-01-31',
        });
        const expected = oracle(limit.trim());
        const mapped = expected === ErrorCode.AMOUNT_NOT_POSITIVE ? ErrorCode.BUDGET_LIMIT_NOT_POSITIVE : expected;
        expect(r.ok ? null : r.errors[0]?.code).toBe(mapped);
      }),
      { numRuns: 300 },
    );
  });
});
