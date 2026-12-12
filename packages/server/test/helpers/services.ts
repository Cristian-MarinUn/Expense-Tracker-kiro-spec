// Servicios de dominio sobre el Data_Store en memoria, con reloj e identificadores deterministas.
import type { Category, Clock } from '@expense-tracker/shared';
import { BudgetService } from '../../src/domain/budget-service.js';
import { CategoryService } from '../../src/domain/category-service.js';
import { ExpenseService } from '../../src/domain/expense-service.js';
import type { BudgetRepository, CategoryRepository, ExpenseRepository } from '../../src/domain/ports.js';
import { SummaryService } from '../../src/domain/summary-service.js';
import { MemoryStore, MemoryTransactionRunner, createMemoryDataStore } from '../../src/persistence/memory/index.js';

export const TODAY = '2025-06-15';
export const fixedClock: Clock = { today: () => TODAY };
export const SEED: Category = { id: 'cat-general', name: 'General', isSeed: true };

export interface Repos {
  expenses: ExpenseRepository;
  categories: CategoryRepository;
  budgets: BudgetRepository;
}

/**
 * Crea los cuatro servicios sobre un MemoryStore con la categoría semilla.
 * `wrap` permite envolver los repositorios (p. ej. con FailingRepository).
 */
export function createServices(options: { wrap?: (repos: Repos) => Repos; clock?: Clock } = {}) {
  const ds = createMemoryDataStore(new MemoryStore());
  ds.categories.insert(SEED);
  const repos = options.wrap ? options.wrap(ds) : ds;
  const transactions = new MemoryTransactionRunner(ds.store);
  const clock = options.clock ?? fixedClock;

  let seq = 0;
  const generateId = () => `id-${String(++seq).padStart(4, '0')}`;
  let tick = 0;
  const now = () => new Date(Date.UTC(2025, 0, 1) + ++tick * 1000).toISOString();

  return {
    store: ds.store,
    expenses: new ExpenseService({ ...repos, transactions, clock, generateId, now }),
    categories: new CategoryService({ ...repos, transactions, generateId }),
    budgets: new BudgetService({ ...repos, transactions, generateId }),
    summary: new SummaryService({ ...repos, clock }),
  };
}

/** Instantánea comparable del almacén (para comprobar que una operación no cambió nada). */
export function dump(store: MemoryStore) {
  const s = store.snapshot();
  return {
    categories: [...s.categories.values()].map((r) => r.category),
    expenses: [...s.expenses.values()],
    budgets: [...s.budgets.values()],
  };
}
