import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { classifyBudget } from '../../src/domain/pure/index.js';

const limitArb = fc.integer({ min: 1, max: 99_999_999_999 });

// Property 18: clasificación de alertas exactamente en 80 % y 100 %. Validates: Requirements 7.3, 7.4
describe('Property 18: clasificación de alertas', () => {
  // Gasto generado alrededor de las fronteras (80 % y 100 %) además de valores arbitrarios.
  const caseArb = limitArb.chain((limit) =>
    fc.tuple(
      fc.constant(limit),
      fc.oneof(
        fc.integer({ min: 0, max: limit * 2 }),
        fc.constantFrom(limit, limit - 1, limit + 1, Math.ceil((limit * 80) / 100), Math.ceil((limit * 80) / 100) - 1).filter((s) => s >= 0),
      ),
    ),
  );

  it('coincide con el modelo en BigInt', () => {
    fc.assert(
      fc.property(caseArb, ([limit, spent]) => {
        const r = classifyBudget(spent, limit);
        const s = BigInt(spent);
        const l = BigInt(limit);
        if (s >= l) {
          expect(r).toEqual({ level: 'exceeded', percentConsumed: Number((s * 100n) / l), amountOver: spent - limit });
        } else if (s * 100n >= l * 80n) {
          expect(r).toEqual({ level: 'warning', percentConsumed: Number((s * 100n) / l) });
          expect(r!.percentConsumed).toBeGreaterThanOrEqual(80);
          expect(r!.percentConsumed).toBeLessThan(100);
        } else {
          expect(r).toBeNull();
        }
      }),
      { numRuns: 500 },
    );
  });
});

describe('classifyBudget (casos exactos)', () => {
  it.each([
    [8000, 10000, 'warning', 80],
    [7999, 10000, null, null],
    [10000, 10000, 'exceeded', 100],
    [9999, 10000, 'warning', 99],
    [15000, 10000, 'exceeded', 150],
    [0, 10000, null, null],
  ])('spent=%i limit=%i → %s', (spent, limit, level, pct) => {
    const r = classifyBudget(spent, limit);
    if (level === null) expect(r).toBeNull();
    else expect(r).toMatchObject({ level, percentConsumed: pct });
  });

  it('amountOver = 0 cuando spent == limit', () => {
    expect(classifyBudget(10000, 10000)?.amountOver).toBe(0);
  });

  it('no pierde precisión con montos máximos', () => {
    expect(classifyBudget(99_999_999_999 * 2, 99_999_999_999)).toEqual({
      level: 'exceeded',
      percentConsumed: 200,
      amountOver: 99_999_999_999,
    });
  });

  it('rechaza entradas fuera de dominio', () => {
    expect(() => classifyBudget(-1, 10)).toThrow(RangeError);
    expect(() => classifyBudget(1, 0)).toThrow(RangeError);
  });
});
