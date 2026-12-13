// Integración de la persistencia SQLite y de la secuencia de arranque (tarea 4.5).
// Requirements: 4.3, 4.7, 8.1, 8.2, 8.5
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { SqliteAuthRepository } from '../../src/auth/auth-repository.js';
import { PersistenceError } from '../../src/domain/ports.js';
import { bootstrapDatabase } from '../../src/persistence/bootstrap.js';
import type { SqliteDatabase } from '../../src/persistence/connection.js';
import {
  SqliteBudgetRepository,
  SqliteCategoryRepository,
  SqliteExpenseRepository,
  SqliteTransactionRunner,
} from '../../src/persistence/sqlite/index.js';

let dir: string;
let dbPath: string;
const open: SqliteDatabase[] = [];

function boot(file = dbPath) {
  const result = bootstrapDatabase(file);
  open.push(result.db);
  return result;
}

/** Repositorios de un usuario (se crea si aún no existe). */
function repos(db: SqliteDatabase, userId = 'u1') {
  const auth = new SqliteAuthRepository(db);
  if (!auth.findUserById(userId)) {
    auth.insertUser({ id: userId, email: `${userId}@example.com`, passwordHash: 'x', createdAt: 't' });
  }
  return {
    expenses: new SqliteExpenseRepository(db, userId),
    categories: new SqliteCategoryRepository(db, userId),
    budgets: new SqliteBudgetRepository(db, userId),
    tx: new SqliteTransactionRunner(db),
  };
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expense-tracker-'));
  dbPath = path.join(dir, 'sub', 'expenses.db');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  for (const db of open.splice(0)) if (db.open) db.close();
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('arranque', () => {
  it('primer arranque: crea el directorio y deja todo vacío (General se siembra al registrar)', () => {
    const { db, dataLoadError } = boot();
    expect(dataLoadError).toBeUndefined();
    expect(fs.existsSync(dbPath)).toBe(true);
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 0 });
    const r = repos(db);
    expect(r.categories.list()).toEqual([]);
    expect(r.expenses.query({})).toEqual([]);
    expect(r.budgets.list()).toEqual([]);
  });

  it('los datos persisten tras reiniciar', () => {
    const first = boot();
    const r1 = repos(first.db);
    const cat = { id: 'c1', name: 'Ocio', isSeed: false };
    const exp = { id: 'e1', amount: 1234, categoryId: 'c1', date: '2025-01-02', description: 'Cine', createdAt: '2025-01-02T10:00:00.000Z' };
    const bud = { id: 'b1', limit: 5000, categoryId: 'c1', periodType: 'month' as const, periodStart: '2025-01-01', periodEnd: '2025-01-31' };
    r1.tx.run(() => {
      r1.categories.insert(cat);
      r1.expenses.insert(exp);
      r1.budgets.insert(bud);
    });
    first.db.close();

    const second = boot();
    expect(second.dataLoadError).toBeUndefined();
    const r2 = repos(second.db);
    expect(r2.categories.findById('c1')).toEqual(cat);
    expect(r2.expenses.findById('e1')).toEqual(exp);
    expect(r2.budgets.findById('b1')).toEqual(bud);
    expect(r2.categories.list()).toEqual([cat]);
  });

  it.each([
    ['bytes aleatorios', (file: string) => fs.writeFileSync(file, Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 37) % 256)))],
    ['esquema desconocido', (file: string) => {
      const { db } = bootstrapDatabase(file);
      db.exec('DROP TABLE budgets');
      db.close();
    }],
    ['user_version no reconocido', (file: string) => {
      const { db } = bootstrapDatabase(file);
      db.pragma('user_version = 99');
      db.close();
    }],
  ])('%s → archivo renombrado, BD nueva y DATA_LOAD_FAILED', (_name, corrupt) => {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    corrupt(dbPath);

    const { db, dataLoadError, corruptBackupPath } = boot();
    expect(dataLoadError?.code).toBe(ErrorCode.DATA_LOAD_FAILED);
    expect(corruptBackupPath).toMatch(/expenses\.db\.corrupt-/);
    expect(fs.existsSync(corruptBackupPath!)).toBe(true);
    expect(repos(db).categories.list()).toEqual([]);
  });
});

describe('restricciones del esquema', () => {
  function seeded() {
    const r = repos(boot(':memory:').db);
    r.categories.insert({ id: 'c1', name: 'Ocio', isSeed: false });
    return r;
  }
  const expense = { id: 'e1', amount: 100, categoryId: 'c1', date: '2025-01-01', description: '', createdAt: 't' };
  const budget = { id: 'b1', limit: 100, categoryId: 'c1', periodType: 'month' as const, periodStart: '2025-01-01', periodEnd: '2025-01-31' };

  it('CHECK de montos y longitud de descripción', () => {
    const r = seeded();
    for (const bad of [{ amount: 0 }, { amount: 100_000_000_000 }, { description: 'x'.repeat(501) }]) {
      expect(() => r.expenses.insert({ ...expense, ...bad })).toThrow(PersistenceError);
    }
    expect(() => r.budgets.insert({ ...budget, limit: 0 })).toThrow(PersistenceError);
  });

  it('UNIQUE (user_id, name_lower) de categorías', () => {
    const r = seeded();
    expect(() => r.categories.insert({ id: 'c2', name: 'OCIO', isSeed: false })).toThrow(PersistenceError);
  });

  it('UNIQUE (category_id, period_start, period_end) de presupuestos', () => {
    const r = seeded();
    r.budgets.insert(budget);
    expect(() => r.budgets.insert({ ...budget, id: 'b2' })).toThrow(PersistenceError);
  });

  it('claves foráneas: no se referencia ni se borra una categoría en uso', () => {
    const r = seeded();
    expect(() => r.expenses.insert({ ...expense, categoryId: 'nope' })).toThrow(PersistenceError);
    r.expenses.insert(expense);
    expect(() => r.categories.deleteById('c1')).toThrow(PersistenceError);
  });

  it('una transacción que lanza se revierte por completo', () => {
    const r = seeded();
    expect(() =>
      r.tx.run(() => {
        r.expenses.insert(expense);
        r.expenses.insert({ ...expense, id: 'e2', categoryId: 'nope' });
      }),
    ).toThrow(PersistenceError);
    expect(r.expenses.findById('e1')).toBeNull();
  });

  it('sumByCategoryInPeriod y countByCategory', () => {
    const r = seeded();
    r.expenses.insert(expense);
    r.expenses.insert({ ...expense, id: 'e2', amount: 50, date: '2025-01-31' });
    r.expenses.insert({ ...expense, id: 'e3', amount: 7, date: '2025-02-01' });
    expect(r.expenses.sumByCategoryInPeriod({ type: 'month', start: '2025-01-01', end: '2025-01-31' })).toEqual(new Map([['c1', 150]]));
    expect(r.expenses.countByCategory('c1')).toBe(3);
  });
});

describe('rendimiento', () => {
  it('carga 10.000 gastos, 100 categorías y 100 presupuestos en ≤ 3 s', () => {
    const first = boot();
    const r = repos(first.db);
    r.tx.run(() => {
      for (let c = 0; c < 100; c++) {
        r.categories.insert({ id: `c${c}`, name: `Categoría ${c}`, isSeed: false });
        r.budgets.insert({ id: `b${c}`, limit: 10_000, categoryId: `c${c}`, periodType: 'month', periodStart: '2025-01-01', periodEnd: '2025-01-31' });
      }
      for (let i = 0; i < 10_000; i++) {
        const day = String((i % 28) + 1).padStart(2, '0');
        r.expenses.insert({ id: `e${i}`, amount: (i % 1000) + 1, categoryId: `c${i % 100}`, date: `2025-01-${day}`, description: `gasto ${i}`, createdAt: new Date(i).toISOString() });
      }
    });
    first.db.close();

    const start = performance.now();
    const second = boot();
    const r2 = repos(second.db);
    const expenses = r2.expenses.query({});
    const categories = r2.categories.list();
    const budgets = r2.budgets.list();
    const elapsed = performance.now() - start;

    expect(expenses).toHaveLength(10_000);
    expect(categories).toHaveLength(100);
    expect(budgets).toHaveLength(100);
    expect(elapsed).toBeLessThan(3000);
  });
});
