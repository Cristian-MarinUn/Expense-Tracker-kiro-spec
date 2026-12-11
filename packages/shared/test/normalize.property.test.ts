import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { matchesSearch, normalizeForSearch } from '../src/index.js';

// Property 13: búsqueda insensible a mayúsculas y acentos. Validates: Requirements 5.5
describe('normalizeForSearch / matchesSearch', () => {
  it.each([
    ['Café', 'cafe'],
    ['CAFÉ', 'cafe'],
    ['Niño', 'nino'],
    ['ÁÉÍÓÚ', 'aeiou'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeForSearch(input)).toBe(expected);
  });

  it('Property 13: cualquier subcadena, en cualquier capitalización, coincide', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), fc.nat(60), fc.nat(60), (text, a, b) => {
        const [from, to] = a <= b ? [a, b] : [b, a];
        const sub = text.slice(from, to);
        return (
          matchesSearch(text, sub) &&
          matchesSearch(text.toUpperCase(), sub.toLowerCase()) &&
          matchesSearch(text.toLowerCase(), sub.toUpperCase())
        );
      }),
    );
  });

  it('es idempotente y quita acentos descompuestos y compuestos por igual', () => {
    fc.assert(
      fc.property(fc.string(), (s) => normalizeForSearch(normalizeForSearch(s)) === normalizeForSearch(s)),
    );
    expect(normalizeForSearch('é')).toBe(normalizeForSearch('é'));
  });

  it('una búsqueda vacía coincide con todo', () => {
    expect(matchesSearch('lo que sea', '')).toBe(true);
  });
});
