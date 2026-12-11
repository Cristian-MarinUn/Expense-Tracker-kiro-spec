import { describe, expect, it } from 'vitest';
import { ErrorCode, isValidCalendarDate, resolvePeriod } from '../src/index.js';

function period(req: Parameters<typeof resolvePeriod>[0]) {
  const r = resolvePeriod(req);
  if (!r.ok) throw new Error('se esperaba éxito');
  return r.value;
}

describe('isValidCalendarDate', () => {
  it.each(['2024-02-29', '2000-02-29', '2025-12-31', '0001-01-01'])('%s es válida', (d) => {
    expect(isValidCalendarDate(d)).toBe(true);
  });
  it.each(['2023-02-29', '1900-02-29', '2025-13-01', '2025-00-10', '2025-04-31', '2025-1-1', '', 'hoy'])(
    '%j es inválida',
    (d) => {
      expect(isValidCalendarDate(d)).toBe(false);
    },
  );
});

describe('resolvePeriod', () => {
  it('day', () => {
    expect(period({ type: 'day', referenceDate: '2025-03-10' })).toEqual({
      type: 'day',
      start: '2025-03-10',
      end: '2025-03-10',
    });
  });

  it('week cruza el cambio de año (lunes a domingo)', () => {
    for (const ref of ['2024-12-30', '2025-01-01', '2025-01-05']) {
      expect(period({ type: 'week', referenceDate: ref })).toEqual({
        type: 'week',
        start: '2024-12-30',
        end: '2025-01-05',
      });
    }
  });

  it('week: un domingo pertenece a la semana que termina en él', () => {
    expect(period({ type: 'week', referenceDate: '2025-03-09' })).toMatchObject({
      start: '2025-03-03',
      end: '2025-03-09',
    });
  });

  it.each([
    ['2024-02-10', '2024-02-29'],
    ['2023-02-10', '2023-02-28'],
    ['2100-02-10', '2100-02-28'],
    ['2000-02-10', '2000-02-29'],
    ['2025-04-15', '2025-04-30'],
    ['2025-12-15', '2025-12-31'],
  ])('month de %s termina en %s', (ref, end) => {
    expect(period({ type: 'month', referenceDate: ref })).toMatchObject({ start: `${ref.slice(0, 8)}01`, end });
  });

  it('custom con dateFrom == dateTo', () => {
    expect(period({ type: 'custom', dateFrom: '2025-05-05', dateTo: '2025-05-05' })).toEqual({
      type: 'custom',
      start: '2025-05-05',
      end: '2025-05-05',
    });
  });

  it('custom invertido → INVALID_DATE_RANGE', () => {
    const r = resolvePeriod({ type: 'custom', dateFrom: '2025-05-06', dateTo: '2025-05-05' });
    expect(!r.ok && r.errors.map((e) => e.code)).toEqual([ErrorCode.INVALID_DATE_RANGE]);
  });

  it('custom con fechas inválidas acumula ambos errores', () => {
    const r = resolvePeriod({ type: 'custom', dateFrom: 'x', dateTo: '2025-02-30' });
    expect(!r.ok && r.errors.map((e) => e.field)).toEqual(['dateFrom', 'dateTo']);
  });

  it('referencia inválida → INVALID_DATE', () => {
    const r = resolvePeriod({ type: 'week', referenceDate: '2025-02-30' });
    expect(!r.ok && r.errors[0]?.code).toBe(ErrorCode.INVALID_DATE);
  });
});
