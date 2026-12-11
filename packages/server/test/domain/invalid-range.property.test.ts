import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ErrorCode, type Result } from '@expense-tracker/shared';
import { SEED, createServices } from '../helpers/services.js';
import { pastDateArb } from './service-arbitraries.js';

/** Pares [posterior, anterior] de fechas distintas. */
const invertedArb = fc
  .tuple(pastDateArb, pastDateArb)
  .filter(([a, b]) => a !== b)
  .map(([a, b]) => (a > b ? [a, b] : [b, a]) as [string, string]);

const codes = (r: Result<unknown>) => (r.ok ? [] : r.errors.map((e) => e.code));

// Property 14: los rangos de fechas invertidos se rechazan. Validates: Requirements 5.4, 6.6
describe('Property 14: rangos invertidos', () => {
  it('ExpenseService.list y SummaryService devuelven INVALID_DATE_RANGE', () => {
    fc.assert(
      fc.property(invertedArb, ([from, to]) => {
        const s = createServices();
        s.expenses.create({ amount: '5', categoryId: SEED.id, date: to });
        expect(codes(s.expenses.list({ dateFrom: from, dateTo: to }))).toEqual([ErrorCode.INVALID_DATE_RANGE]);
        const req = { type: 'custom' as const, dateFrom: from, dateTo: to };
        expect(codes(s.summary.totalForPeriod(req))).toEqual([ErrorCode.INVALID_DATE_RANGE]);
        expect(codes(s.summary.summaryByCategory(req))).toEqual([ErrorCode.INVALID_DATE_RANGE]);
      }),
    );
  });

  it('el mismo rango en orden correcto sí se calcula', () => {
    fc.assert(
      fc.property(invertedArb, ([later, earlier]) => {
        const s = createServices();
        s.expenses.create({ amount: '5', categoryId: SEED.id, date: earlier });
        expect(s.summary.totalForPeriod({ type: 'custom', dateFrom: earlier, dateTo: later })).toEqual({
          ok: true,
          value: 500,
        });
      }),
    );
  });
});
