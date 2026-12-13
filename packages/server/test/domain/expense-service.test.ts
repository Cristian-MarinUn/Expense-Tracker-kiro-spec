import { describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { SEED, TODAY, createServices } from '../helpers/services.js';

describe('ExpenseService', () => {
  it('crea sin descripción → ""', () => {
    const r = createServices().expenses.create({ amount: '10', categoryId: SEED.id, date: TODAY });
    expect(r).toMatchObject({ ok: true, value: { description: '', amount: 1000 } });
  });

  it('una edición con varios errores devuelve todos los códigos', () => {
    const s = createServices();
    const c = s.expenses.create({ amount: '10', categoryId: SEED.id, date: TODAY });
    if (!c.ok) throw new Error('creación fallida');
    const r = s.expenses.update(c.value.id, {
      amount: '0',
      categoryId: 'nope',
      date: '2099-01-01',
      description: 'x'.repeat(501),
    });
    expect(!r.ok && r.errors.map((e) => e.code)).toEqual([
      ErrorCode.AMOUNT_NOT_POSITIVE,
      ErrorCode.DATE_IN_FUTURE,
      ErrorCode.DESCRIPTION_TOO_LONG,
      ErrorCode.CATEGORY_NOT_FOUND,
    ]);
  });

  it('list valida el filtro antes de consultar', () => {
    const r = createServices().expenses.list({
      dateFrom: '2025-02-02',
      dateTo: '2025-02-01',
      search: 'x'.repeat(101),
    });
    expect(!r.ok && r.errors.map((e) => e.code)).toEqual([
      ErrorCode.INVALID_DATE_RANGE,
      ErrorCode.SEARCH_TEXT_INVALID,
    ]);
  });

  it('list filtra por búsqueda sin acentos y ordena por fecha desc', () => {
    const s = createServices();
    s.expenses.create({ amount: '1', categoryId: SEED.id, date: '2025-01-01', description: 'Café' });
    s.expenses.create({ amount: '2', categoryId: SEED.id, date: '2025-03-01', description: 'cafetería' });
    s.expenses.create({ amount: '3', categoryId: SEED.id, date: '2025-02-01', description: 'té' });
    const r = s.expenses.list({ search: 'CAFE' });
    expect(r.ok && r.value.map((e) => e.date)).toEqual(['2025-03-01', '2025-01-01']);
  });
});

describe('validateDraft', () => {
  const codes = (draft: Parameters<ReturnType<typeof createServices>['expenses']['validateDraft']>[0]) =>
    createServices().expenses.validateDraft(draft).map((e) => e.code);

  it('solo reporta errores de los campos presentes', () => {
    expect(codes({})).toEqual([]);
    expect(codes({ amount: '-1' })).toEqual([ErrorCode.AMOUNT_NOT_POSITIVE]);
    expect(codes({ date: '2099-01-01' })).toEqual([ErrorCode.DATE_IN_FUTURE]);
    expect(codes({ categoryId: 'nope' })).toEqual([ErrorCode.CATEGORY_NOT_FOUND]);
    expect(codes({ description: 'x'.repeat(501) })).toEqual([ErrorCode.DESCRIPTION_TOO_LONG]);
    expect(codes({ amount: '5', date: TODAY, categoryId: SEED.id })).toEqual([]);
  });
});
