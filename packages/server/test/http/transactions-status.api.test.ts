// Transacciones, estado y tiempos (tarea 10.10). Requirements: 1.3, 3.2, 3.6, 7.2, 8.3, 8.4, 8.5
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { PersistenceError, type ExpenseRepository } from '../../src/domain/ports.js';
import { TODAY } from '../helpers/services.js';
import { createTestApp } from '../helpers/app.js';

const cleanups: (() => void)[] = [];
afterEach(() => {
  // En orden inverso: la BD se cierra antes de borrar su directorio (Windows bloquea el archivo).
  for (const fn of cleanups.splice(0).reverse()) fn();
  vi.restoreAllMocks();
});

async function app(options: Parameters<typeof createTestApp>[0] = {}) {
  const t = await createTestApp(options);
  cleanups.push(t.close);
  return t;
}

const codes = (body: { errors: { code: string }[] }) => body.errors.map((e) => e.code);

/** Repositorio que completa la escritura en SQLite y después falla: obliga a un rollback real. */
function failAfterWrite(repo: ExpenseRepository, method: 'insert' | 'updateById' | 'deleteById'): ExpenseRepository {
  return new Proxy(repo, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver) as unknown;
      if (prop !== method || typeof value !== 'function') return typeof value === 'function' ? value.bind(target) : value;
      return (...args: unknown[]) => {
        (value as (...a: unknown[]) => unknown).apply(target, args);
        throw new PersistenceError('fallo simulado tras escribir');
      };
    },
  });
}

describe('transacciones', () => {
  it('un fallo de SQLite tras la escritura al crear → 500 EXPENSE_SAVE_FAILED y rollback', async () => {
    const t = await app({ wrap: (r) => ({ ...r, expenses: failAfterWrite(r.expenses, 'insert') }) });
    const res = await request(t.app).post('/api/expenses').send({ amount: '1', categoryId: t.seedId, date: TODAY });
    expect(res.status).toBe(500);
    expect(codes(res.body)).toEqual([ErrorCode.EXPENSE_SAVE_FAILED]);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM expenses').get()).toEqual({ n: 0 });
  });

  it('un fallo tras borrar → 500 EXPENSE_DELETE_FAILED y el gasto sigue', async () => {
    const t = await app({ wrap: (r) => ({ ...r, expenses: failAfterWrite(r.expenses, 'deleteById') }) });
    const created = (await request(t.app).post('/api/expenses').send({ amount: '1', categoryId: t.seedId, date: TODAY })).body;
    const res = await request(t.app).delete(`/api/expenses/${created.id}`);
    expect(res.status).toBe(500);
    expect(codes(res.body)).toEqual([ErrorCode.EXPENSE_DELETE_FAILED]);
    expect((await request(t.app).get(`/api/expenses/${created.id}`)).body).toEqual(created);
  });

  it('una excepción no prevista → 500 INTERNAL_ERROR sin detalles internos', async () => {
    const logged: unknown[] = [];
    const t = await app({
      logError: (_m, e) => logged.push(e),
      wrap: (r) => ({
        ...r,
        expenses: new Proxy(r.expenses, {
          get: (target, prop) =>
            prop === 'query'
              ? () => {
                  throw new Error('secreto interno');
                }
              : (Reflect.get(target, prop) as (...a: unknown[]) => unknown).bind(target),
        }),
      }),
    });
    const res = await request(t.app).get('/api/expenses');
    expect(res.status).toBe(500);
    expect(codes(res.body)).toEqual([ErrorCode.INTERNAL_ERROR]);
    expect(JSON.stringify(res.body)).not.toContain('secreto');
    expect(logged).toHaveLength(1);
  });
});

describe('GET /api/status', () => {
  it('sin error al arrancar con una BD nueva', async () => {
    const t = await app();
    expect((await request(t.app).get('/api/status')).body).toEqual({ dataLoadError: null });
  });

  it('DATA_LOAD_FAILED tras arrancar con un archivo corrupto', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expense-tracker-'));
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const dbPath = path.join(dir, 'expenses.db');
    fs.writeFileSync(dbPath, 'esto no es una base de datos SQLite');

    const t = await app({ dbPath });
    const res = await request(t.app).get('/api/status');
    expect(res.body).toEqual({
      dataLoadError: { code: ErrorCode.DATA_LOAD_FAILED, message: expect.stringContaining('no pudieron cargarse') },
    });
    expect(t.corruptBackupPath).toBeDefined();
    expect((await request(t.app).get('/api/categories')).body).toHaveLength(1);
  });
});

describe('tiempos', () => {
  it('guardar y eliminar responden en ≤ 2 s', async () => {
    const t = await app();
    let start = performance.now();
    const created = await request(t.app).post('/api/expenses').send({ amount: '1', categoryId: t.seedId, date: TODAY });
    expect(performance.now() - start).toBeLessThan(2000);
    start = performance.now();
    await request(t.app).delete(`/api/expenses/${created.body.id}`);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
