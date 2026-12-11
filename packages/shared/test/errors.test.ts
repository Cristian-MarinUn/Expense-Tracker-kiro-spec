import { describe, expect, it } from 'vitest';
import {
  ERROR_CATALOG,
  ErrorCode,
  domainError,
  fail,
  httpStatusFor,
  httpStatusForErrors,
  ok,
} from '../src/index.js';

describe('catálogo de errores', () => {
  it('define mensaje y estado HTTP para cada código', () => {
    for (const code of Object.values(ErrorCode)) {
      expect(ERROR_CATALOG[code].message.length).toBeGreaterThan(0);
    }
  });

  it('mensajes en español (instantánea)', () => {
    expect(Object.fromEntries(Object.entries(ERROR_CATALOG).map(([k, v]) => [k, v.message]))).toMatchSnapshot();
  });

  it('estados HTTP (instantánea)', () => {
    expect(Object.fromEntries(Object.entries(ERROR_CATALOG).map(([k, v]) => [k, v.httpStatus]))).toMatchSnapshot();
  });
});

describe('httpStatusForErrors', () => {
  const e = (code: ErrorCode) => domainError(code);

  it('prioriza 500 > 404 > 409 > 400', () => {
    expect(httpStatusForErrors([e(ErrorCode.INVALID_DATE), e(ErrorCode.CATEGORY_DUPLICATE)])).toBe(409);
    expect(httpStatusForErrors([e(ErrorCode.CATEGORY_DUPLICATE), e(ErrorCode.EXPENSE_NOT_FOUND)])).toBe(404);
    expect(httpStatusForErrors([e(ErrorCode.EXPENSE_NOT_FOUND), e(ErrorCode.PERSISTENCE_FAILED)])).toBe(500);
    expect(httpStatusForErrors([e(ErrorCode.INVALID_DATE), e(ErrorCode.AMOUNT_NOT_POSITIVE)])).toBe(400);
  });

  it('devuelve 500 para lista vacía', () => {
    expect(httpStatusForErrors([])).toBe(500);
  });
});

describe('helpers', () => {
  it('domainError incluye field solo si se indica', () => {
    expect(domainError(ErrorCode.INVALID_DATE)).not.toHaveProperty('field');
    expect(domainError(ErrorCode.INVALID_DATE, 'date').field).toBe('date');
  });

  it('ok/fail construyen Result', () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(fail(domainError(ErrorCode.INVALID_DATE))).toMatchObject({ ok: false });
    expect(httpStatusFor(ErrorCode.DATA_LOAD_FAILED)).toBe(200);
  });
});
