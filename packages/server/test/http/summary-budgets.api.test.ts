// Resúmenes y presupuestos (tarea 10.9). Requirements: 6.1, 6.2, 6.4, 6.6, 7.1, 7.3, 7.4, 7.5, 7.6
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { createTestApp } from '../helpers/app.js';

let t: Awaited<ReturnType<typeof createTestApp>>;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(() => t.close());

const codes = (body: { errors: { code: string }[] }) => body.errors.map((e) => e.code);
const addExpense = (amount: string, categoryId: string, date: string) =>
  request(t.app).post('/api/expenses').send({ amount, categoryId, date });

describe('/api/summary', () => {
  it('total "0.00" y desglose [] sin gastos', async () => {
    const total = await request(t.app).get('/api/summary/total').query({ periodType: 'month' });
    expect(total.status).toBe(200);
    expect(total.body).toEqual({ total: '0.00' });
    expect((await request(t.app).get('/api/summary/by-category').query({ periodType: 'week' })).body).toEqual([]);
  });

  it('total y desglose por categoría del periodo, ordenado por subtotal', async () => {
    const ocio = (await request(t.app).post('/api/categories').send({ name: 'Ocio' })).body.id;
    await addExpense('10.10', t.seedId, '2025-06-01');
    await addExpense('5.05', t.seedId, '2025-06-15');
    await addExpense('20', ocio, '2025-06-10');
    await addExpense('99', ocio, '2025-05-31'); // fuera del mes

    const q = { periodType: 'month', referenceDate: '2025-06-15' };
    expect((await request(t.app).get('/api/summary/total').query(q)).body).toEqual({ total: '35.15' });
    expect((await request(t.app).get('/api/summary/by-category').query(q)).body).toEqual([
      { categoryId: ocio, categoryName: 'Ocio', subtotal: '20.00' },
      { categoryId: t.seedId, categoryName: 'General', subtotal: '15.15' },
    ]);
  });

  it('periodo personalizado; 400 si está invertido o le faltan fechas', async () => {
    await addExpense('1', t.seedId, '2025-01-01');
    const ok = await request(t.app).get('/api/summary/total').query({ periodType: 'custom', dateFrom: '2025-01-01', dateTo: '2025-01-01' });
    expect(ok.body).toEqual({ total: '1.00' });

    const inverted = await request(t.app).get('/api/summary/total').query({ periodType: 'custom', dateFrom: '2025-02-01', dateTo: '2025-01-01' });
    expect(inverted.status).toBe(400);
    expect(codes(inverted.body)).toEqual([ErrorCode.INVALID_DATE_RANGE]);

    const missing = await request(t.app).get('/api/summary/by-category').query({ periodType: 'custom' });
    expect(codes(missing.body)).toEqual([ErrorCode.DATE_REQUIRED, ErrorCode.DATE_REQUIRED]);

    const badType = await request(t.app).get('/api/summary/total').query({ periodType: 'year' });
    expect(codes(badType.body)).toEqual([ErrorCode.PERIOD_TYPE_INVALID]);
  });
});

describe('/api/budgets', () => {
  const june = () => ({ limit: '100', categoryId: t.seedId, periodType: 'month', periodStart: '2025-06-01', periodEnd: '2025-06-30' });

  it('crea (201), lista, rechaza duplicado (409) y límite no positivo (400)', async () => {
    const created = await request(t.app).post('/api/budgets').send(june());
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(String), ...june(), limit: '100.00' });
    expect((await request(t.app).get('/api/budgets')).body).toEqual([created.body]);

    const dup = await request(t.app).post('/api/budgets').send({ ...june(), limit: '50' });
    expect(dup.status).toBe(409);
    expect(codes(dup.body)).toEqual([ErrorCode.BUDGET_DUPLICATE]);

    const zero = await request(t.app).post('/api/budgets').send({ ...june(), periodStart: '2025-07-01', periodEnd: '2025-07-31', limit: '0' });
    expect(zero.status).toBe(400);
    expect(codes(zero.body)).toEqual([ErrorCode.BUDGET_LIMIT_NOT_POSITIVE]);
  });

  it('PUT y DELETE con 404 para ids inexistentes', async () => {
    const b = (await request(t.app).post('/api/budgets').send(june())).body;
    expect((await request(t.app).put(`/api/budgets/${b.id}`).send({ ...june(), limit: '150' })).body.limit).toBe('150.00');
    expect((await request(t.app).put('/api/budgets/nope').send(june())).status).toBe(404);
    expect((await request(t.app).put('/api/budgets/nope').send({})).status).toBe(404);
    expect((await request(t.app).delete(`/api/budgets/${b.id}`)).status).toBe(204);
    expect((await request(t.app).get(`/api/budgets/${b.id}`)).status).toBe(404);
  });

  it('alertas warning (80 %) y exceeded (≥ 100 %)', async () => {
    const b = (await request(t.app).post('/api/budgets').send(june())).body;
    const alerts = () => request(t.app).get('/api/budgets/alerts').query({ periodType: 'month', referenceDate: '2025-06-15' });

    await addExpense('79.99', t.seedId, '2025-06-02');
    expect((await alerts()).body).toEqual([]);

    await addExpense('0.01', t.seedId, '2025-06-03');
    expect((await alerts()).body).toEqual([{ budgetId: b.id, categoryId: t.seedId, level: 'warning', percentConsumed: 80 }]);

    await addExpense('25', t.seedId, '2025-06-04');
    expect((await alerts()).body).toEqual([
      { budgetId: b.id, categoryId: t.seedId, level: 'exceeded', percentConsumed: 105, amountOver: '5.00' },
    ]);
    // Sin parámetros se usa el mes actual del reloj (2025-06-15).
    expect((await request(t.app).get('/api/budgets/alerts')).body).toHaveLength(1);
  });

  it('budgetsEnabled = false → 404 BUDGETS_DISABLED en todas las rutas', async () => {
    const off = await createTestApp({ budgetsEnabled: false });
    try {
      expect((await request(off.app).get('/api/config')).body).toEqual({ budgetsEnabled: false });
      for (const res of [
        await request(off.app).get('/api/budgets'),
        await request(off.app).get('/api/budgets/alerts'),
        await request(off.app).post('/api/budgets').send({}),
        await request(off.app).delete('/api/budgets/x'),
      ]) {
        expect(res.status).toBe(404);
        expect(codes(res.body)).toEqual([ErrorCode.BUDGETS_DISABLED]);
      }
    } finally {
      off.close();
    }
  });
});
