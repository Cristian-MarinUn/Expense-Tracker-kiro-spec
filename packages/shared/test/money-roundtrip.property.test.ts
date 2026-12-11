import fc from 'fast-check';
import { describe, it } from 'vitest';
import { MAX_CENTS, formatCents, parseAmount } from '../src/index.js';

// Property 5: round-trip céntimos ↔ string decimal. Validates: Requirements 6.5, 1.1
describe('Property 5: round-trip céntimos ↔ string', () => {
  it('parseAmount(formatCents(c)) === c para todo c válido', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_CENTS }), (cents) => {
        const r = parseAmount(formatCents(cents));
        return r.ok && r.value === cents;
      }),
    );
  });

  it('formatCents(parseAmount(s)) normaliza a dos decimales sin cambiar el valor', () => {
    const amountText = fc
      .tuple(fc.integer({ min: 0, max: 999_999_999 }), fc.integer({ min: 0, max: 99 }))
      .filter(([i, d]) => i > 0 || d > 0)
      .map(([i, d]) => `${i}.${String(d).padStart(2, '0')}`);
    fc.assert(
      fc.property(amountText, (s) => {
        const r = parseAmount(s);
        return r.ok && formatCents(r.value) === s;
      }),
    );
  });
});
