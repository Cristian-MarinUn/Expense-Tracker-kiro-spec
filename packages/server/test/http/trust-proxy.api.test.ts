// TRUST_PROXY: con él la IP real (X-Forwarded-For) cuenta en el límite de intentos; sin él, no.
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp, TEST_EMAIL } from '../helpers/app.js';

const open: { close: () => void }[] = [];
afterEach(() => {
  for (const t of open.splice(0)) t.close();
});

async function appWith(trustProxy: boolean) {
  const t = await createTestApp({ trustProxy, authRateLimit: { max: 2, windowMs: 60_000 } });
  open.push(t);
  const attempt = (ip: string) =>
    request(t.rawApp)
      .post('/api/auth/login')
      .set('X-Forwarded-For', ip)
      .send({ email: TEST_EMAIL, password: 'incorrecta-1' });
  return attempt;
}

describe('límite de intentos y TRUST_PROXY', () => {
  it('con TRUST_PROXY cada IP real tiene su propio contador', async () => {
    const attempt = await appWith(true);
    expect((await attempt('203.0.113.1')).status).toBe(401);
    expect((await attempt('203.0.113.1')).status).toBe(401);
    expect((await attempt('203.0.113.1')).status).toBe(429);
    // Otra IP real no queda bloqueada por la primera.
    expect((await attempt('203.0.113.2')).status).toBe(401);
  });

  it('sin TRUST_PROXY se ignora X-Forwarded-For y todos comparten contador', async () => {
    const attempt = await appWith(false);
    expect((await attempt('203.0.113.1')).status).toBe(401);
    expect((await attempt('203.0.113.2')).status).toBe(401);
    expect((await attempt('203.0.113.3')).status).toBe(429);
  });
});
