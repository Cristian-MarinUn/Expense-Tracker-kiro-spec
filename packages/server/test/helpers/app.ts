// Aplicación Express completa sobre SQLite (en memoria o en archivo), como en producción.
import type { Clock } from '@expense-tracker/shared';
import { BudgetService } from '../../src/domain/budget-service.js';
import { CategoryService } from '../../src/domain/category-service.js';
import { ExpenseService } from '../../src/domain/expense-service.js';
import { SummaryService } from '../../src/domain/summary-service.js';
import type { BudgetRepository, CategoryRepository, ExpenseRepository } from '../../src/domain/ports.js';
import { createApp } from '../../src/http/app.js';
import { bootstrapDatabase } from '../../src/persistence/bootstrap.js';
import {
  SqliteBudgetRepository,
  SqliteCategoryRepository,
  SqliteExpenseRepository,
  SqliteTransactionRunner,
} from '../../src/persistence/sqlite/index.js';
import { fixedClock } from './services.js';

export interface TestAppOptions {
  dbPath?: string;
  budgetsEnabled?: boolean;
  clock?: Clock;
  wrap?: (repos: { expenses: ExpenseRepository; categories: CategoryRepository; budgets: BudgetRepository }) => {
    expenses: ExpenseRepository;
    categories: CategoryRepository;
    budgets: BudgetRepository;
  };
  logError?: (message: string, error: unknown) => void;
}

export function createTestApp(options: TestAppOptions = {}) {
  const { db, dataLoadError, corruptBackupPath } = bootstrapDatabase(options.dbPath ?? ':memory:');
  const base = {
    expenses: new SqliteExpenseRepository(db),
    categories: new SqliteCategoryRepository(db),
    budgets: new SqliteBudgetRepository(db),
  };
  const repos = options.wrap ? options.wrap(base) : base;
  const transactions = new SqliteTransactionRunner(db);
  const clock = options.clock ?? fixedClock;

  const app = createApp(
    {
      expenses: new ExpenseService({ ...repos, transactions, clock }),
      categories: new CategoryService({ ...repos, transactions }),
      summary: new SummaryService({ ...repos, clock }),
      budgets: new BudgetService({ ...repos, transactions }),
      clock,
      ...(dataLoadError ? { dataLoadError } : {}),
    },
    { budgetsEnabled: options.budgetsEnabled ?? true },
    { logError: options.logError ?? (() => {}) },
  );
  const seedId = base.categories.list().find((c) => c.isSeed)?.id ?? '';
  return { app, db, seedId, dataLoadError, corruptBackupPath, close: () => db.close() };
}
