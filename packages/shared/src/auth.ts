// Validación de credenciales compartida por cliente y servidor.

import { ErrorCode, domainError, fail, ok, type DomainError, type Result } from './errors.js';

export const MIN_PASSWORD_LENGTH = 8;
/** Tope para no permitir contraseñas enormes (el hash es costoso). */
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_EMAIL_LENGTH = 254;

// Comprobación deliberadamente simple: algo@dominio.tld sin espacios.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Correo normalizado: sin espacios en los extremos y en minúsculas. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateEmail(raw: string): Result<string> {
  const email = normalizeEmail(raw);
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    return fail(domainError(ErrorCode.EMAIL_INVALID, 'email'));
  }
  return ok(email);
}

export function validatePassword(password: string): Result<string> {
  const length = [...password].length;
  if (length < MIN_PASSWORD_LENGTH || length > MAX_PASSWORD_LENGTH) {
    return fail(domainError(ErrorCode.PASSWORD_INVALID, 'password'));
  }
  return ok(password);
}

/** Valida correo y contraseña acumulando los errores de ambos campos. */
export function validateCredentials(
  email: string,
  password: string,
): Result<{ email: string; password: string }> {
  const e = validateEmail(email);
  const p = validatePassword(password);
  const errors: DomainError[] = [...(e.ok ? [] : e.errors), ...(p.ok ? [] : p.errors)];
  if (errors.length > 0 || !e.ok || !p.ok) return fail(...errors);
  return ok({ email: e.value, password: p.value });
}
