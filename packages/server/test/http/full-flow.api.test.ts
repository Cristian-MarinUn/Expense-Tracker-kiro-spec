// Flujo completo sobre un archivo SQLite que se reabre (tarea 13.3).
// Requirements: 1.2, 2.2, 3.4, 5.6, 6.2, 7.4, 8.1
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';

let dir: string | undefined;
afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

describe('flujo completo', () => {
  it('categoría → gastos → filtros → resumen → alertas → editar/eliminar → reabrir la BD', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expense-tracker-'));
    const dbPath = path.join(dir, 'expenses.db');

    const first = await createTestApp({ dbPath });
    const api = request(first.app);
    const food = (await api.post('/api/categories').send({ name: 'Comida' }).expect(201)).body.id;
    const add = (amount: string, categoryId: string, date: string, description: string) =>
      api.post('/api/expenses').send({ amount, categoryId, date, description }).expect(201).then((r) => r.body);

    const lunch = await add('12.00', food, '2025-06-02', 'Almuerzo');
    await add('8.50', food, '2025-06-10', 'Cena');
    const bus = await add('2.00', first.seedId, '2025-06-11', 'Autobús');

    const filtered = await api.get('/api/expenses').query({ categoryId: food, dateFrom: '2025-06-05', search: 'CENA' });
    expect(filtered.body.map((e: { description: string }) => e.description)).toEqual(['Cena']);

    const byCategory = await api.get('/api/summary/by-category').query({ periodType: 'month', referenceDate: '2025-06-15' });
    expect(byCategory.body.map((c: { categoryName: string; subtotal: string }) => [c.categoryName, c.subtotal])).toEqual([
      ['Comida', '20.50'],
      ['General', '2.00'],
    ]);

    const budget = (
      await api
        .post('/api/budgets')
        .send({ limit: '20', categoryId: food, periodType: 'month', periodStart: '2025-06-01', periodEnd: '2025-06-30' })
        .expect(201)
    ).body;
    const alerts = await api.get('/api/budgets/alerts').query({ periodType: 'month', referenceDate: '2025-06-15' });
    expect(alerts.body).toEqual([
      { budgetId: budget.id, categoryId: food, level: 'exceeded', percentConsumed: 102, amountOver: '0.50' },
    ]);

    await api.put(`/api/expenses/${lunch.id}`).send({ amount: '10.00', categoryId: food, date: '2025-06-02', description: 'Almuerzo' }).expect(200);
    await api.delete(`/api/expenses/${bus.id}`).expect(204);
    const before = (await api.get('/api/expenses')).body;
    first.close();

    const second = await createTestApp({ dbPath });
    try {
      const again = request(second.app);
      expect(second.dataLoadError).toBeUndefined();
      expect((await again.get('/api/expenses')).body).toEqual(before);
      expect(before.map((e: { amount: string }) => e.amount)).toEqual(['8.50', '10.00']);
      expect((await again.get('/api/budgets')).body).toEqual([budget]);
      expect((await again.get('/api/budgets/alerts').query({ periodType: 'month', referenceDate: '2025-06-15' })).body).toEqual([
        { budgetId: budget.id, categoryId: food, level: 'warning', percentConsumed: 92 },
      ]);
    } finally {
      second.close();
    }
  });
});
