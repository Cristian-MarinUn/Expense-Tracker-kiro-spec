// Cuentas, sesiones y aislamiento entre usuarios (API HTTP sobre SQLite).
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { SESSION_TTL_MS } from '../../src/auth/auth-service.js';
import { TODAY } from '../helpers/services.js';
import { TEST_EMAIL, TEST_PASSWORD, createTestApp } from '../helpers/app.js';

let t: Awaited<ReturnType<typeof createTestApp>>;
let nowMs: number;
beforeEach(async () => {
  // Cerca de la hora real: el jar de cookies de supertest descarta las ya caducadas.
  nowMs = Date.now();
  t = await createTestApp({ now: () => new Date(nowMs) });
});
afterEach(() => t.close());

const codes = (body: { errors: { code: string }[] }) => body.errors.map((e) => e.code);
const cookieHeader = (res: request.Response): string[] => [res.headers['set-cookie'] ?? []].flat();

describe('registro', () => {
  it('201, devuelve el usuario y deja una cookie HttpOnly SameSite=Lax', async () => {
    const res = await request(t.rawApp).post('/api/auth/register').send({ email: '  Ana@Example.COM ', password: 'una-clave-larga' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), email: 'ana@example.com' });
    const [cookie] = cookieHeader(res);
    expect(cookie).toMatch(/^sid=[\w-]{40,};/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).not.toMatch(/Secure/);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|password/i);
  });

  it('el usuario nuevo recibe su categoría General y nada más', async () => {
    const agent = request.agent(t.rawApp);
    await agent.post('/api/auth/register').send({ email: 'ana@example.com', password: 'una-clave-larga' }).expect(201);
    const cats = (await agent.get('/api/categories').expect(200)).body;
    expect(cats).toEqual([{ id: expect.any(String), name: 'General', isSeed: true }]);
    expect(cats[0].id).not.toBe(t.seedId);
    expect((await agent.get('/api/expenses')).body).toEqual([]);
  });

  it('409 EMAIL_TAKEN sin distinguir mayúsculas', async () => {
    const res = await request(t.rawApp).post('/api/auth/register').send({ email: TEST_EMAIL.toUpperCase(), password: 'una-clave-larga' });
    expect(res.status).toBe(409);
    expect(codes(res.body)).toEqual([ErrorCode.EMAIL_TAKEN]);
  });

  it.each([
    [{ email: 'no-es-correo', password: 'una-clave-larga' }, [ErrorCode.EMAIL_INVALID]],
    [{ email: 'a@b.co', password: 'corta' }, [ErrorCode.PASSWORD_INVALID]],
    [{ email: 'a@b.co', password: 'x'.repeat(129) }, [ErrorCode.PASSWORD_INVALID]],
    [{ email: 'malo', password: 'corta' }, [ErrorCode.EMAIL_INVALID, ErrorCode.PASSWORD_INVALID]],
    [{ email: 5, password: null }, [ErrorCode.CREDENTIALS_NOT_TEXT, ErrorCode.CREDENTIALS_NOT_TEXT]],
    [{}, [ErrorCode.CREDENTIALS_NOT_TEXT, ErrorCode.CREDENTIALS_NOT_TEXT]],
  ])('400 con credenciales inválidas %j', async (body, expected) => {
    const res = await request(t.rawApp).post('/api/auth/register').send(body);
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual(expected);
  });

  it('la contraseña se guarda con scrypt, nunca en claro', () => {
    const row = t.db.prepare('SELECT password_hash FROM users WHERE email = ?').get(TEST_EMAIL) as { password_hash: string };
    expect(row.password_hash).toMatch(/^scrypt\$/);
    expect(row.password_hash).not.toContain(TEST_PASSWORD);
  });

  it('en la BD solo queda el hash del token de sesión', async () => {
    const res = await request(t.rawApp).post('/api/auth/login').send({ email: TEST_EMAIL, password: TEST_PASSWORD });
    const token = /sid=([^;]+)/.exec(cookieHeader(res)[0] ?? '')![1]!;
    const tokens = (t.db.prepare('SELECT token_hash FROM sessions').all() as { token_hash: string }[]).map((r) => r.token_hash);
    expect(tokens).not.toContain(token);
    expect(tokens.length).toBeGreaterThan(0);
  });
});

describe('login y /api/me', () => {
  it('200 con credenciales correctas y /api/me devuelve el usuario', async () => {
    const agent = request.agent(t.rawApp);
    const res = await agent.post('/api/auth/login').send({ email: TEST_EMAIL.toUpperCase(), password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: t.userId, email: TEST_EMAIL });
    expect((await agent.get('/api/me')).body).toEqual({ id: t.userId, email: TEST_EMAIL });
  });

  it.each([
    ['contraseña incorrecta', TEST_EMAIL, 'otra-clave-distinta'],
    ['correo inexistente', 'nadie@example.com', TEST_PASSWORD],
  ])('401 INVALID_CREDENTIALS con %s (mismo mensaje en ambos casos)', async (_n, email, password) => {
    const res = await request(t.rawApp).post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(401);
    expect(codes(res.body)).toEqual([ErrorCode.INVALID_CREDENTIALS]);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('400 si faltan campos', async () => {
    const res = await request(t.rawApp).post('/api/auth/login').send({ email: TEST_EMAIL });
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual([ErrorCode.CREDENTIALS_NOT_TEXT]);
  });
});

describe('puerta de sesión', () => {
  it.each([
    ['get', '/api/me'],
    ['get', '/api/config'],
    ['get', '/api/expenses'],
    ['post', '/api/expenses'],
    ['get', '/api/categories'],
    ['get', '/api/summary/total'],
    ['get', '/api/budgets'],
    ['get', '/api/ruta-que-no-existe'],
  ] as const)('%s %s sin sesión → 401 UNAUTHENTICATED', async (method, url) => {
    const res = await request(t.rawApp)[method](url);
    expect(res.status).toBe(401);
    expect(codes(res.body)).toEqual([ErrorCode.UNAUTHENTICATED]);
  });

  it('/api/status es público', async () => {
    expect((await request(t.rawApp).get('/api/status')).status).toBe(200);
  });

  it('un token inventado → 401 y se borra la cookie', async () => {
    const res = await request(t.rawApp).get('/api/expenses').set('Cookie', 'sid=inventado');
    expect(res.status).toBe(401);
    expect(cookieHeader(res)[0]).toMatch(/^sid=;/);
  });

  it('una sesión caducada → 401 y se elimina de la BD', async () => {
    expect((await request(t.rawApp).get('/api/me').set('Cookie', t.cookie)).status).toBe(200);
    nowMs += SESSION_TTL_MS + 1000;
    const res = await request(t.rawApp).get('/api/me').set('Cookie', t.cookie);
    expect(res.status).toBe(401);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });
  });

  it('antes de caducar la sesión sigue vigente', async () => {
    nowMs += SESSION_TTL_MS - 1000;
    expect((await request(t.rawApp).get('/api/me').set('Cookie', t.cookie)).status).toBe(200);
  });

  it('logout invalida la sesión y es idempotente', async () => {
    const agent = request.agent(t.rawApp);
    await agent.post('/api/auth/login').send({ email: TEST_EMAIL, password: TEST_PASSWORD }).expect(200);
    expect((await agent.get('/api/expenses')).status).toBe(200);
    await agent.post('/api/auth/logout').expect(204);
    expect((await agent.get('/api/expenses')).status).toBe(401);
    await request(t.rawApp).post('/api/auth/logout').expect(204);
  });

  it('logout cierra solo esa sesión (la de prueba sigue válida)', async () => {
    const agent = request.agent(t.rawApp);
    await agent.post('/api/auth/login').send({ email: TEST_EMAIL, password: TEST_PASSWORD });
    await agent.post('/api/auth/logout');
    expect((await request(t.rawApp).get('/api/me').set('Cookie', t.cookie)).status).toBe(200);
  });

  it('JSON malformado en login → 400 INVALID_JSON', async () => {
    const res = await request(t.rawApp).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual([ErrorCode.INVALID_JSON]);
  });
});

describe('aislamiento entre usuarios', () => {
  async function otherUser() {
    const agent = request.agent(t.rawApp);
    await agent.post('/api/auth/register').send({ email: 'otra@example.com', password: 'otra-clave-larga' }).expect(201);
    return agent;
  }

  it('cada usuario ve solo lo suyo en gastos, categorías, presupuestos y resúmenes', async () => {
    const mine = await request(t.app).post('/api/categories').send({ name: 'Mía' }).expect(201);
    await request(t.app).post('/api/expenses').send({ amount: '10', categoryId: mine.body.id, date: TODAY }).expect(201);
    await request(t.app)
      .post('/api/budgets')
      .send({ limit: '50', categoryId: mine.body.id, periodType: 'month', periodStart: '2025-06-01', periodEnd: '2025-06-30' })
      .expect(201);

    const other = await otherUser();
    expect((await other.get('/api/expenses')).body).toEqual([]);
    expect((await other.get('/api/budgets')).body).toEqual([]);
    expect((await other.get('/api/categories')).body.map((c: { name: string }) => c.name)).toEqual(['General']);
    expect((await other.get('/api/summary/total').query({ periodType: 'month', referenceDate: TODAY })).body).toEqual({ total: '0.00' });
    expect((await other.get('/api/summary/by-category').query({ periodType: 'month', referenceDate: TODAY })).body).toEqual([]);
    expect((await other.get('/api/budgets/alerts')).body).toEqual([]);
  });

  it('leer, editar o borrar datos ajenos → 404 y los datos quedan intactos', async () => {
    const cat = (await request(t.app).post('/api/categories').send({ name: 'Mía' })).body;
    const exp = (await request(t.app).post('/api/expenses').send({ amount: '10', categoryId: cat.id, date: TODAY })).body;
    const bud = (
      await request(t.app)
        .post('/api/budgets')
        .send({ limit: '50', categoryId: cat.id, periodType: 'month', periodStart: '2025-06-01', periodEnd: '2025-06-30' })
    ).body;

    const other = await otherUser();
    const body = { amount: '1', categoryId: t.seedId, date: TODAY };
    const results = [
      [await other.get(`/api/expenses/${exp.id}`), ErrorCode.EXPENSE_NOT_FOUND],
      [await other.put(`/api/expenses/${exp.id}`).send(body), ErrorCode.EXPENSE_NOT_FOUND],
      [await other.delete(`/api/expenses/${exp.id}`), ErrorCode.EXPENSE_NOT_FOUND],
      [await other.put(`/api/categories/${cat.id}`).send({ name: 'Robada' }), ErrorCode.CATEGORY_ID_NOT_FOUND],
      [await other.delete(`/api/categories/${cat.id}`), ErrorCode.CATEGORY_ID_NOT_FOUND],
      [await other.get(`/api/budgets/${bud.id}`), ErrorCode.BUDGET_NOT_FOUND],
      [await other.delete(`/api/budgets/${bud.id}`), ErrorCode.BUDGET_NOT_FOUND],
    ] as const;
    for (const [res, code] of results) {
      expect(res.status).toBe(404);
      expect(codes(res.body)).toEqual([code]);
    }
    expect((await request(t.app).get(`/api/expenses/${exp.id}`)).body).toEqual(exp);
    expect((await request(t.app).get('/api/categories')).body.map((c: { name: string }) => c.name)).toContain('Mía');
    expect((await request(t.app).get(`/api/budgets/${bud.id}`)).body).toEqual(bud);
  });

  it('no se puede crear un gasto o presupuesto con la categoría de otro usuario', async () => {
    const other = await otherUser();
    const exp = await other.post('/api/expenses').send({ amount: '1', categoryId: t.seedId, date: TODAY });
    expect(exp.status).toBe(400);
    expect(codes(exp.body)).toEqual([ErrorCode.CATEGORY_NOT_FOUND]);
    const bud = await other
      .post('/api/budgets')
      .send({ limit: '5', categoryId: t.seedId, periodType: 'month', periodStart: '2025-06-01', periodEnd: '2025-06-30' });
    expect(bud.status).toBeGreaterThanOrEqual(400);
    expect(bud.status).toBeLessThan(500);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM expenses').get()).toEqual({ n: 0 });
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM budgets').get()).toEqual({ n: 0 });
  });

  it('dos usuarios pueden tener una categoría con el mismo nombre', async () => {
    await request(t.app).post('/api/categories').send({ name: 'Comida' }).expect(201);
    const other = await otherUser();
    await other.post('/api/categories').send({ name: 'Comida' }).expect(201);
    await request(t.app).post('/api/categories').send({ name: 'comida' }).expect(409);
  });
});

describe('límite de peticiones en login y registro', () => {
  it('429 TOO_MANY_REQUESTS tras superar el máximo, con Retry-After', async () => {
    const limited = await createTestApp({ authRateLimit: { max: 3, windowMs: 60_000 } });
    try {
      const attempt = () => request(limited.rawApp).post('/api/auth/login').send({ email: TEST_EMAIL, password: 'incorrecta-1' });
      // El alta del usuario de prueba no pasa por HTTP, así que el contador empieza en 0.
      for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(401);
      const blocked = await attempt();
      expect(blocked.status).toBe(429);
      expect(codes(blocked.body)).toEqual([ErrorCode.TOO_MANY_REQUESTS]);
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      // También bloquea el login correcto de esa IP, pero el registro tiene su propio contador.
      expect((await request(limited.rawApp).post('/api/auth/login').send({ email: TEST_EMAIL, password: TEST_PASSWORD })).status).toBe(429);
      expect((await request(limited.rawApp).post('/api/auth/register').send({ email: 'x@example.com', password: 'una-clave-larga' })).status).toBe(201);
      // Las rutas de datos no se ven afectadas.
      expect((await request(limited.app).get('/api/expenses')).status).toBe(200);
    } finally {
      limited.close();
    }
  });
});
