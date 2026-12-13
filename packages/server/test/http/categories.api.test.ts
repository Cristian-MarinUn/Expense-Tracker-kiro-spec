// Endpoints de categorías (tarea 10.8). Requirements: 4.1, 4.2, 4.4, 4.5, 4.6, 4.7
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { TODAY } from '../helpers/services.js';
import { createTestApp } from '../helpers/app.js';

let t: Awaited<ReturnType<typeof createTestApp>>;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(() => t.close());

const codes = (body: { errors: { code: string }[] }) => body.errors.map((e) => e.code);

describe('/api/categories', () => {
  it('GET incluye la categoría sembrada', async () => {
    const res = await request(t.app).get('/api/categories');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: t.seedId, name: 'General', isSeed: true }]);
  });

  it('POST crea (201) con el nombre recortado', async () => {
    const res = await request(t.app).post('/api/categories').send({ name: '  Ocio  ' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), name: 'Ocio', isSeed: false });
    expect((await request(t.app).get('/api/categories')).body).toHaveLength(2);
  });

  it('409 por duplicado sin distinguir mayúsculas', async () => {
    const res = await request(t.app).post('/api/categories').send({ name: 'GENERAL' });
    expect(res.status).toBe(409);
    expect(codes(res.body)).toEqual([ErrorCode.CATEGORY_DUPLICATE]);
  });

  it.each([[''], ['   '], ['x'.repeat(51)]])('400 por nombre inválido %j', async (name) => {
    const res = await request(t.app).post('/api/categories').send({ name });
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual([ErrorCode.CATEGORY_NAME_INVALID]);
  });

  it('400 si el nombre no es texto', async () => {
    const res = await request(t.app).post('/api/categories').send({ name: 3 });
    expect(codes(res.body)).toEqual([ErrorCode.CATEGORY_NAME_NOT_TEXT]);
  });

  it('PUT renombra; 404 si no existe; 409 si choca con otra', async () => {
    const ocio = (await request(t.app).post('/api/categories').send({ name: 'Ocio' })).body;
    expect((await request(t.app).put(`/api/categories/${ocio.id}`).send({ name: 'Cine' })).body.name).toBe('Cine');
    expect((await request(t.app).put('/api/categories/nope').send({ name: 'X' })).status).toBe(404);
    expect((await request(t.app).put(`/api/categories/${ocio.id}`).send({ name: 'general' })).status).toBe(409);
  });

  it('DELETE: 409 con gastos, 409 con presupuestos, 204 vacía, 404 después', async () => {
    const withExpense = (await request(t.app).post('/api/categories').send({ name: 'A' })).body.id;
    await request(t.app).post('/api/expenses').send({ amount: '1', categoryId: withExpense, date: TODAY });
    const r1 = await request(t.app).delete(`/api/categories/${withExpense}`);
    expect(r1.status).toBe(409);
    expect(codes(r1.body)).toEqual([ErrorCode.CATEGORY_HAS_EXPENSES]);

    const withBudget = (await request(t.app).post('/api/categories').send({ name: 'B' })).body.id;
    await request(t.app)
      .post('/api/budgets')
      .send({ limit: '10', categoryId: withBudget, periodType: 'month', periodStart: '2025-06-01', periodEnd: '2025-06-30' });
    const r2 = await request(t.app).delete(`/api/categories/${withBudget}`);
    expect(r2.status).toBe(409);
    expect(codes(r2.body)).toEqual([ErrorCode.CATEGORY_HAS_BUDGETS]);

    const empty = (await request(t.app).post('/api/categories').send({ name: 'C' })).body.id;
    expect((await request(t.app).delete(`/api/categories/${empty}`)).status).toBe(204);
    expect((await request(t.app).delete(`/api/categories/${empty}`)).status).toBe(404);
  });
});
