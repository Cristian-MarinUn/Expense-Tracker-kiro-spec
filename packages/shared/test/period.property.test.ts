import fc from 'fast-check';
import { describe, it } from 'vitest';
import { addDays, daysInMonth, isoWeekday, isValidCalendarDate, resolvePeriod } from '../src/index.js';

const calendarDate = fc
  .record({ y: fc.integer({ min: 1, max: 9999 }), m: fc.integer({ min: 1, max: 12 }), d: fc.integer({ min: 1, max: 31 }) })
  .map(({ y, m, d }) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(d, daysInMonth(y, m))).padStart(2, '0')}`);

// Property 17: resolución de periodos. Validates: Requirements 6.1
describe('Property 17: resolución de periodos', () => {
  it('el periodo contiene la fecha de referencia y start <= end', () => {
    fc.assert(
      fc.property(calendarDate, fc.constantFrom('day', 'week', 'month' as const), (ref, type) => {
        const r = resolvePeriod({ type, referenceDate: ref });
        return r.ok && r.value.start <= ref && ref <= r.value.end && r.value.start <= r.value.end;
      }),
    );
  });

  it('semana: lunes a domingo, siete días', () => {
    fc.assert(
      fc.property(calendarDate, (ref) => {
        const r = resolvePeriod({ type: 'week', referenceDate: ref });
        return (
          r.ok &&
          isoWeekday(r.value.start) === 1 &&
          isoWeekday(r.value.end) === 7 &&
          addDays(r.value.start, 6) === r.value.end
        );
      }),
    );
  });

  it('mes: del día 1 al último día, ambos válidos', () => {
    fc.assert(
      fc.property(calendarDate, (ref) => {
        const r = resolvePeriod({ type: 'month', referenceDate: ref });
        if (!r.ok) return false;
        const [y, m] = ref.split('-').map(Number) as [number, number];
        return (
          r.value.start.endsWith('-01') &&
          isValidCalendarDate(r.value.end) &&
          Number(r.value.end.slice(8)) === daysInMonth(y, m) &&
          r.value.start.slice(0, 7) === ref.slice(0, 7) &&
          r.value.end.slice(0, 7) === ref.slice(0, 7)
        );
      }),
    );
  });

  it('custom válido si y solo si dateFrom <= dateTo', () => {
    fc.assert(
      fc.property(calendarDate, calendarDate, (a, b) => {
        return resolvePeriod({ type: 'custom', dateFrom: a, dateTo: b }).ok === (a <= b);
      }),
    );
  });
});
