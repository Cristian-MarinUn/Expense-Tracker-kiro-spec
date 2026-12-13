import { describe, expect, it } from 'vitest';
import { ErrorCode, normalizeEmail, validateCredentials, validateEmail, validatePassword } from '../src/index.js';

describe('credenciales', () => {
  it('normaliza el correo (espacios y mayúsculas)', () => {
    expect(normalizeEmail('  Ana@Example.COM ')).toBe('ana@example.com');
    expect(validateEmail(' Ana@Example.COM ')).toEqual({ ok: true, value: 'ana@example.com' });
  });

  it.each(['', 'sin-arroba', 'a@b', 'a b@c.de', '@c.de', `${'x'.repeat(250)}@a.bc`])('rechaza el correo %j', (email) => {
    expect(validateEmail(email)).toMatchObject({ ok: false, errors: [{ code: ErrorCode.EMAIL_INVALID, field: 'email' }] });
  });

  it('la contraseña debe tener entre 8 y 128 caracteres (puntos de código)', () => {
    expect(validatePassword('1234567').ok).toBe(false);
    expect(validatePassword('12345678').ok).toBe(true);
    expect(validatePassword('x'.repeat(128)).ok).toBe(true);
    expect(validatePassword('x'.repeat(129)).ok).toBe(false);
    expect(validatePassword('😀'.repeat(8)).ok).toBe(true);
  });

  it('acumula los errores de correo y contraseña', () => {
    const result = validateCredentials('malo', 'corta');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.map((e) => e.code)).toEqual([ErrorCode.EMAIL_INVALID, ErrorCode.PASSWORD_INVALID]);
  });
});
