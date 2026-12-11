import { describe, expect, it } from 'vitest';
import {
  ErrorCode,
  validateBudgetInput,
  validateCategoryName,
  validateExpenseFilter,
  validateExpenseInput,
  type Clock,
  type Result,
} from '../src/index.js';

const clock: Clock = { today: () => '2025-06-15' };
const codes = (r: Result<unknown>): ErrorCode[] => (r.ok ? [] : r.errors.map((e) => e.code));

describe('validateExpenseInput', () => {
  const valid = { amount: '12.50', categoryId: 'c1', date: '2025-06-15' };

  it('normaliza monto a céntimos y descripción por defecto ""', () => {
    expect(validateExpenseInput(valid, clock)).toEqual({
      ok: true,
      value: { amount: 1250, categoryId: 'c1', date: '2025-06-15', description: '' },
    });
  });

  it('acumula todos los errores', () => {
    const r = validateExpenseInput(
      { amount: '-3', categoryId: 'c1', date: '2025-06-16', description: 'x'.repeat(501) },
      clock,
    );
    expect(codes(r)).toEqual([ErrorCode.AMOUNT_NOT_POSITIVE, ErrorCode.DATE_IN_FUTURE, ErrorCode.DESCRIPTION_TOO_LONG]);
  });

  it('un monto negativo se reporta junto con una fecha inválida', () => {
    expect(codes(validateExpenseInput({ ...valid, amount: '-1', date: '2025-02-30' }, clock))).toEqual([
      ErrorCode.AMOUNT_NOT_POSITIVE,
      ErrorCode.INVALID_DATE,
    ]);
  });

  it('la descripción cuenta puntos de código, no unidades UTF-16', () => {
    expect(validateExpenseInput({ ...valid, description: '😀'.repeat(500) }, clock).ok).toBe(true);
    expect(codes(validateExpenseInput({ ...valid, description: '😀'.repeat(501) }, clock))).toEqual([
      ErrorCode.DESCRIPTION_TOO_LONG,
    ]);
  });

  it('hoy es válido y mañana no', () => {
    expect(validateExpenseInput(valid, clock).ok).toBe(true);
    expect(codes(validateExpenseInput({ ...valid, date: '2025-06-16' }, clock))).toEqual([ErrorCode.DATE_IN_FUTURE]);
  });
});

describe('validateCategoryName', () => {
  it('recorta espacios', () => {
    expect(validateCategoryName('  Comida ')).toEqual({ ok: true, value: 'Comida' });
  });
  it.each(['', '   ', 'x'.repeat(51)])('rechaza %j', (n) => {
    expect(codes(validateCategoryName(n))).toEqual([ErrorCode.CATEGORY_NAME_INVALID]);
  });
  it('acepta 1 y 50 caracteres', () => {
    expect(validateCategoryName('a').ok).toBe(true);
    expect(validateCategoryName('😀'.repeat(50)).ok).toBe(true);
  });
});

describe('validateBudgetInput', () => {
  const valid = {
    limit: '100',
    categoryId: 'c1',
    periodType: 'month' as const,
    periodStart: '2025-06-01',
    periodEnd: '2025-06-30',
  };

  it('normaliza el límite a céntimos', () => {
    expect(validateBudgetInput(valid)).toEqual({ ok: true, value: { ...valid, limit: 10000 } });
  });
  it.each(['0', '-1'])('límite %s → BUDGET_LIMIT_NOT_POSITIVE', (limit) => {
    expect(codes(validateBudgetInput({ ...valid, limit }))).toEqual([ErrorCode.BUDGET_LIMIT_NOT_POSITIVE]);
  });
  it('start < end estricto', () => {
    expect(codes(validateBudgetInput({ ...valid, periodEnd: valid.periodStart }))).toEqual([ErrorCode.INVALID_DATE_RANGE]);
  });
  it('fechas inválidas', () => {
    expect(codes(validateBudgetInput({ ...valid, periodStart: 'x', periodEnd: 'y' }))).toEqual([
      ErrorCode.INVALID_DATE,
      ErrorCode.INVALID_DATE,
    ]);
  });
});

describe('validateExpenseFilter', () => {
  it('omite criterios vacíos', () => {
    expect(validateExpenseFilter({ search: '' })).toEqual({ ok: true, value: {} });
  });
  it('rango invertido', () => {
    expect(codes(validateExpenseFilter({ dateFrom: '2025-02-02', dateTo: '2025-02-01' }))).toEqual([
      ErrorCode.INVALID_DATE_RANGE,
    ]);
  });
  it('rango de un día es válido', () => {
    expect(validateExpenseFilter({ dateFrom: '2025-02-01', dateTo: '2025-02-01' }).ok).toBe(true);
  });
  it('búsqueda de más de 100 caracteres', () => {
    expect(validateExpenseFilter({ search: 'a'.repeat(100) }).ok).toBe(true);
    expect(codes(validateExpenseFilter({ search: 'a'.repeat(101) }))).toEqual([ErrorCode.SEARCH_TEXT_INVALID]);
  });
});
