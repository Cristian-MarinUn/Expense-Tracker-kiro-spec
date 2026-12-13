// Límite de inicios de sesión fallidos por correo, independiente de la IP y sin revelar cuentas.
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { createTestApp, TEST_EMAIL, TEST_PASSWORD } from '../helpers/app.js';

const open: { close: () => void }[] = [];
afterEach(() => {
  for (const t of open.splice(0)) t.close();
});

async function appWith(opts: { max: number; windowMs?: number; now?: () => number } = { max: 3 }) {
  const t = await createTestApp({
    trustProxy: true,
    authRateLimit: { max: 1000, windowMs: 60_000 },
    emailRateLimit: { max: opts.max, windowMs: opts.windowMs ?? 60_000, ...(opts.now ? { now: opts.now } : {}) },
  });
  open.push(t);
  const login = (email: string, password: string, ip = '203.0.113.1') =>
    request(t.rawApp).post('/api/auth/login').set('X-Forwarded-For', ip).send({ email, password });
  return { t, login };
}

describe('límite de fallos de login por correo', () => {
  it('bloquea el correo tras N fallos aunque cambie la IP, incluso con la contraseña correcta', async () => {
    const { login } = await appWith({ max: 3 });
    for (let i = 0; i < 3; i++) expect((await login(TEST_EMAIL, 'incorrecta-1', `198.51.100.${i}`)).status).toBe(401);
    const blocked = await login(TEST_EMAIL, TEST_PASSWORD, '198.51.100.99');
    expect(blocked.status).toBe(429);
    expect(blocked.body.errors?.map((e: { code: string }) => e.code) ?? blocked.body.map((e: { code: string }) => e.code)).toContain(
      ErrorCode.TOO_MANY_REQUESTS,
    );
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('un correo inexistente se bloquea igual: no revela si la cuenta existe', async () => {
    const { login } = await appWith({ max: 3 });
    const unknown = 'nadie@example.com';
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await login(unknown, 'incorrecta-1')).status);
    const existing: number[] = [];
    for (let i = 0; i < 5; i++) existing.push((await login(TEST_EMAIL, 'incorrecta-1')).status);
    expect(statuses).toEqual([401, 401, 401, 429, 429]);
    expect(existing).toEqual(statuses);
  });

  it('un inicio de sesión correcto reinicia el contador', async () => {
    const { login } = await appWith({ max: 3 });
    await login(TEST_EMAIL, 'incorrecta-1');
    await login(TEST_EMAIL, 'incorrecta-1');
    expect((await login(TEST_EMAIL, TEST_PASSWORD)).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await login(TEST_EMAIL, 'incorrecta-1')).status).toBe(401);
    expect((await login(TEST_EMAIL, 'incorrecta-1')).status).toBe(429);
  });

  it('el correo se normaliza (mayúsculas y espacios cuentan como el mismo)', async () => {
    const { login } = await appWith({ max: 2 });
    await login(TEST_EMAIL.toUpperCase(), 'incorrecta-1');
    await login(`  ${TEST_EMAIL} `, 'incorrecta-1');
    expect((await login(TEST_EMAIL, TEST_PASSWORD)).status).toBe(429);
  });

  it('otro correo no se ve afectado y el bloqueo caduca con la ventana', async () => {
    let now = 1_000;
    const { t, login } = await appWith({ max: 2, windowMs: 1000, now: () => now });
    await t.auth.register('otra@example.com', 'clave-de-otra-1');
    await login(TEST_EMAIL, 'incorrecta-1');
    await login(TEST_EMAIL, 'incorrecta-1');
    expect((await login(TEST_EMAIL, TEST_PASSWORD)).status).toBe(429);
    expect((await login('otra@example.com', 'clave-de-otra-1')).status).toBe(200);
    now += 1001;
    expect((await login(TEST_EMAIL, TEST_PASSWORD)).status).toBe(200);
  });

  it('un cuerpo con tipos incorrectos (400) no cuenta como fallo', async () => {
    const { t, login } = await appWith({ max: 2 });
    for (let i = 0; i < 5; i++) {
      const bad = await request(t.rawApp).post('/api/auth/login').send({ email: 5, password: 6 });
      expect(bad.status).toBe(400);
    }
    expect((await login(TEST_EMAIL, TEST_PASSWORD)).status).toBe(200);
  });
});
