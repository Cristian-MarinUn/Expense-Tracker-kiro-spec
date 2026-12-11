import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { createServices, dump } from '../helpers/services.js';

const nameArb = fc
  .string({ minLength: 1, maxLength: 50, unit: 'grapheme' })
  .filter((s) => s.trim().length > 0 && [...s.trim()].length <= 50);

// Property 10: creación de categorías: longitud válida y unicidad sin distinguir mayúsculas.
// Validates: Requirements 4.1, 4.2, 4.4
describe('Property 10: creación de categorías', () => {
  it('un nombre válido se crea recortado y aparece en el listado', () => {
    fc.assert(
      fc.property(nameArb, fc.constantFrom('', ' ', '  '), (name, pad) => {
        const s = createServices();
        const r = s.categories.create(pad + name + pad);
        if (name.trim().toLowerCase() === 'general') {
          expect(!r.ok && r.errors[0]?.code).toBe(ErrorCode.CATEGORY_DUPLICATE);
          return;
        }
        if (!r.ok) throw new Error(`creación fallida: ${JSON.stringify(r.errors)}`);
        expect(r.value).toMatchObject({ name: name.trim(), isSeed: false });
        const list = s.categories.list();
        expect(list.ok && list.value.some((c) => c.id === r.value.id)).toBe(true);
      }),
    );
  });

  it('un duplicado sin distinguir mayúsculas se rechaza sin cambios', () => {
    fc.assert(
      fc.property(nameArb, fc.boolean(), (name, upper) => {
        const s = createServices();
        const first = s.categories.create(name);
        fc.pre(first.ok);
        const variant = upper ? name.toUpperCase() : name.toLowerCase();
        // Algunas letras cambian de longitud o no vuelven a la misma minúscula (p. ej. "ß").
        fc.pre(variant.trim().toLowerCase() === name.trim().toLowerCase());
        const before = dump(s.store);
        const r = s.categories.create(` ${variant} `);
        expect(!r.ok && r.errors.map((e) => e.code)).toEqual([ErrorCode.CATEGORY_DUPLICATE]);
        expect(dump(s.store)).toEqual(before);
      }),
    );
  });

  it('nombres vacíos o de más de 50 caracteres se rechazan', () => {
    const tooLong = fc
      .string({ minLength: 51, maxLength: 80, unit: 'grapheme-ascii' })
      .filter((s) => [...s.trim()].length > 50);
    fc.assert(
      fc.property(fc.oneof(fc.constantFrom('', '   ', '\t'), tooLong), (name) => {
        const s = createServices();
        const r = s.categories.create(name);
        expect(!r.ok && r.errors.map((e) => e.code)).toEqual([ErrorCode.CATEGORY_NAME_INVALID]);
        expect(s.store.categories.size).toBe(1);
      }),
    );
  });

  it('renombrar: misma categoría con otra capitalización sí; nombre de otra no; id inexistente → 404', () => {
    const s = createServices();
    const c = s.categories.create('Ocio');
    if (!c.ok) throw new Error('creación fallida');
    expect(s.categories.rename(c.value.id, 'OCIO')).toMatchObject({ ok: true, value: { name: 'OCIO' } });
    const dup = s.categories.rename(c.value.id, 'general');
    expect(!dup.ok && dup.errors[0]?.code).toBe(ErrorCode.CATEGORY_DUPLICATE);
    const missing = s.categories.rename('nope', '');
    expect(!missing.ok && missing.errors[0]?.code).toBe(ErrorCode.CATEGORY_ID_NOT_FOUND);
  });
});
