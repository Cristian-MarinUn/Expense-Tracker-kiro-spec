import { describe, expect, it } from 'vitest';
import { ErrorCode, formatCents, parseAmount } from '../src/index.js';

function codes(raw: string): ErrorCode[] {
  const r = parseAmount(raw);
  return r.ok ? [] : r.errors.map((e) => e.code);
}

describe('parseAmount', () => {
  it.each([
    ['0.01', 1],
    ['1', 100],
    ['1.5', 150],
    ['999999999.99', 99_999_999_999],
    [' 12.30 ', 1230],
    ['007.05', 705],
  ])('acepta %j → %i céntimos', (raw, cents) => {
    expect(parseAmount(raw)).toEqual({ ok: true, value: cents });
  });

  it.each([
    ['1000000000.00', ErrorCode.AMOUNT_OUT_OF_RANGE],
    ['1.234', ErrorCode.AMOUNT_OUT_OF_RANGE],
    ['abc', ErrorCode.AMOUNT_OUT_OF_RANGE],
    ['', ErrorCode.AMOUNT_OUT_OF_RANGE],
    ['1,5', ErrorCode.AMOUNT_OUT_OF_RANGE],
    ['0', ErrorCode.AMOUNT_NOT_POSITIVE],
    ['0.00', ErrorCode.AMOUNT_NOT_POSITIVE],
    ['-5', ErrorCode.AMOUNT_NOT_POSITIVE],
    ['-5.123', ErrorCode.AMOUNT_NOT_POSITIVE],
  ])('rechaza %j con %s', (raw, code) => {
    expect(codes(raw)).toEqual([code]);
  });

  it('asocia el error al campo indicado', () => {
    const r = parseAmount('x', 'limit');
    expect(!r.ok && r.errors[0]?.field).toBe('limit');
  });
});

describe('formatCents', () => {
  it.each([
    [0, '0.00'],
    [5, '0.05'],
    [100, '1.00'],
    [12345, '123.45'],
    [99_999_999_999, '999999999.99'],
  ])('%i → %s', (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });

  it.each([-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])('lanza RangeError con %s', (v) => {
    expect(() => formatCents(v)).toThrow(RangeError);
  });
});
