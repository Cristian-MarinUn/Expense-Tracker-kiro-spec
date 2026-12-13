// Migración del esquema v1 (sin cuentas) a v2: los datos antiguos se descartan y queda una copia previa.
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../src/auth/auth-service.js';
import { bootstrapDatabase } from '../../src/persistence/bootstrap.js';
import { SCHEMA_VERSION } from '../../src/persistence/schema.js';
import {
  SqliteCategoryRepository,
  SqliteExpenseRepository,
  SqliteTransactionRunner,
} from '../../src/persistence/sqlite/index.js';

/** Esquema v1 tal como lo creaba la versión anterior de la aplicación. */
const V1_SQL = `
CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 50),
  name_lower TEXT NOT NULL, is_seed INTEGER NOT NULL DEFAULT 0 CHECK (is_seed IN (0, 1)), UNIQUE (name_lower));
CREATE TABLE expenses (id TEXT PRIMARY KEY, amount_cents INTEGER NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999),
  category_id TEXT NOT NULL REFERENCES categories(id), date TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) BETWEEN 0 AND 500), created_at TEXT NOT NULL);
CREATE INDEX idx_expenses_date ON expenses(date DESC, created_at DESC);
CREATE INDEX idx_expenses_category ON expenses(category_id);
CREATE TABLE budgets (id TEXT PRIMARY KEY, limit_cents INTEGER NOT NULL CHECK (limit_cents BETWEEN 1 AND 99999999999),
  category_id TEXT NOT NULL REFERENCES categories(id),
  period_type TEXT NOT NULL CHECK (period_type IN ('day', 'week', 'month', 'custom')),
  period_start TEXT NOT NULL, period_end TEXT NOT NULL, UNIQUE (category_id, period_start, period_end));
`;

let dir: string;
let file: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expense-tracker-mig-'));
  file = path.join(dir, 'expenses.db');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

function createV1(): void {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec(V1_SQL);
  db.exec(`
    INSERT INTO categories VALUES ('c1', 'General', 'general', 1), ('c2', 'Ocio', 'ocio', 0);
    INSERT INTO expenses VALUES ('e1', 1250, 'c2', '2025-01-02', 'Cine', '2025-01-02T10:00:00.000Z');
    INSERT INTO budgets VALUES ('b1', 5000, 'c2', 'month', '2025-01-01', '2025-01-31');
  `);
  db.pragma('user_version = 1');
  db.close();
}

describe('migración v1 → v2', () => {
  it('descarta los datos antiguos, no crea ningún usuario y guarda una copia previa', () => {
    createV1();
    const { db, dataLoadError } = bootstrapDatabase(file);
    try {
      expect(dataLoadError).toBeUndefined();
      expect(db.pragma('user_version', { simple: true })).toBe(SCHEMA_VERSION);
      for (const table of ['users', 'sessions', 'categories', 'expenses', 'budgets']) {
        expect(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
      }
      expect(db.pragma('foreign_key_check')).toEqual([]);
      expect(fs.existsSync(`${file}.pre-migracion-v1`)).toBe(true);
      expect(fs.readdirSync(dir).some((f) => f.includes('.corrupt-'))).toBe(false);
    } finally {
      db.close();
    }
  });

  it('la copia previa conserva el esquema y los datos v1 intactos', () => {
    createV1();
    bootstrapDatabase(file).db.close();
    const backup = new Database(`${file}.pre-migracion-v1`, { readonly: true });
    expect(backup.pragma('user_version', { simple: true })).toBe(1);
    expect(backup.prepare('SELECT COUNT(*) AS n FROM expenses').get()).toEqual({ n: 1 });
    expect(backup.prepare('SELECT COUNT(*) AS n FROM categories').get()).toEqual({ n: 2 });
    backup.close();
  });

  it('el primer registro tras migrar empieza de cero: solo su categoría General', async () => {
    createV1();
    const { db } = bootstrapDatabase(file);
    try {
      const auth = new AuthService({ db, transactions: new SqliteTransactionRunner(db) });
      const first = await auth.register('dueña@example.com', 'una-clave-larga');
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const mine = first.value.user.id;
      expect(new SqliteCategoryRepository(db, mine).list().map((c) => c.name)).toEqual(['General']);
      expect(new SqliteExpenseRepository(db, mine).query({})).toEqual([]);
      expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 });
      expect(db.prepare("SELECT COUNT(*) AS n FROM users WHERE email LIKE 'legacy%'").get()).toEqual({ n: 0 });
    } finally {
      db.close();
    }
  });

  it('una BD v2 abierta de nuevo no repite la migración ni la copia', () => {
    createV1();
    bootstrapDatabase(file).db.close();
    fs.rmSync(`${file}.pre-migracion-v1`);
    const { db } = bootstrapDatabase(file);
    db.close();
    expect(fs.existsSync(`${file}.pre-migracion-v1`)).toBe(false);
  });
});

describe('restricciones del esquema v2', () => {
  function fresh() {
    const { db } = bootstrapDatabase(':memory:');
    const now = 't';
    db.prepare('INSERT INTO users VALUES (?, ?, ?, ?)').run('u1', 'a@example.com', 'x', now);
    db.prepare('INSERT INTO users VALUES (?, ?, ?, ?)').run('u2', 'b@example.com', 'x', now);
    return db;
  }

  it('el correo es único', () => {
    const db = fresh();
    expect(() => db.prepare('INSERT INTO users VALUES (?, ?, ?, ?)').run('u3', 'a@example.com', 'x', 't')).toThrow();
  });

  it('CHECK de formato de fecha en gastos y presupuestos', () => {
    const db = fresh();
    db.prepare("INSERT INTO categories VALUES ('c1', 'u1', 'Ocio', 'ocio', 0)").run();
    const insertExpense = (date: string) =>
      db.prepare("INSERT INTO expenses VALUES ('e' || ?, 'u1', 100, 'c1', ?, '', 't')").run(date, date);
    expect(() => insertExpense('2025-01-02')).not.toThrow();
    for (const bad of ['02/01/2025', '2025-1-2', 'ayer', '']) expect(() => insertExpense(bad)).toThrow();
    expect(() => db.prepare("INSERT INTO budgets VALUES ('b1', 'u1', 100, 'c1', 'month', '2025-01-01', 'fin')").run()).toThrow();
  });

  it('la FK de user_id impide filas huérfanas y borrar un usuario con datos', () => {
    const db = fresh();
    expect(() => db.prepare("INSERT INTO categories VALUES ('c1', 'nadie', 'Ocio', 'ocio', 0)").run()).toThrow();
    db.prepare("INSERT INTO categories VALUES ('c1', 'u1', 'Ocio', 'ocio', 0)").run();
    expect(() => db.prepare("DELETE FROM users WHERE id = 'u1'").run()).toThrow();
  });

  it('las sesiones se borran en cascada con su usuario', () => {
    const db = fresh();
    db.prepare("INSERT INTO sessions VALUES ('h', 'u2', 't', 't')").run();
    db.prepare("DELETE FROM users WHERE id = 'u2'").run();
    expect(db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });
  });
});
