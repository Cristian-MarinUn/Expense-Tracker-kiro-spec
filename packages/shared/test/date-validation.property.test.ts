import fc from 'fast-check';
import { describe, it } from 'vitest';
import { isValidCalendarDate } from '../src/index.js';

// Property 6: validación de fechas de calendario. Validates: Requirements 1.6, 2.1
describe('Property 6: validación de fechas de calendario', () => {
  it('coincide con Date.UTC para cualquier año/mes/día con formato YYYY-MM-DD', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1000, max: 9999 }),
        fc.integer({ min: 0, max: 14 }),
        fc.integer({ min: 0, max: 34 }),
        (y, m, d) => {
          const text = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const dt = new Date(Date.UTC(y, m - 1, d));
          const real = m >= 1 && m <= 12 && d >= 1 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
          return isValidCalendarDate(text) === real;
        },
      ),
      { numRuns: 1000 },
    );
  });

  it('rechaza cualquier texto que no tenga el formato YYYY-MM-DD', () => {
    fc.assert(
      fc.property(
        fc.string().filter((s) => !/^\d{4}-\d{2}-\d{2}$/.test(s)),
        (s) => !isValidCalendarDate(s),
      ),
    );
  });
});
