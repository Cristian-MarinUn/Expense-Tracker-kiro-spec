// Aplicación Express completa sobre SQLite (en memoria o en archivo), como en producción.
import type { RequestListener } from 'node:http';
import type { Clock } from '@expense-tracker/shared';
import { BudgetService } from '../../src/domain/budget-service.js';
import { CategoryService } from '../../src/domain/category-service.js';
import { ExpenseService } from '../../src/domain/expense-service.js';
import { SummaryService } from '../../src/domain/summary-service.js';
import type { BudgetRepository, CategoryRepository, ExpenseRepository } from '../../src/domain/ports.js';
import { AuthService } from '../../src/auth/auth-service.js';
import { createApp, type UserServices } from '../../src/http/app.js';
import { bootstrapDatabase } from '../../src/persistence/bootstrap.js';
import {
  SqliteBudgetRepository,
  SqliteCategoryRepository,
  SqliteExpenseRepository,
  SqliteTransactionRunner,
} from '../../src/persistence/sqlite/index.js';
import { fixedClock } from './services.js';

export const TEST_EMAIL = 'prueba@example.com';
export const TEST_PASSWORD = 'contraseña-de-prueba';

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
  authRateLimit?: { max: number; windowMs: number; now?: () => number };
  emailRateLimit?: { max: number; windowMs: number; now?: () => number };
  now?: () => Date;
  clientDir?: string;
  trustProxy?: boolean;
}

/**
 * `app` ya tiene la sesión del usuario de prueba (inyecta su cookie si la petición no trae
 * ninguna), de modo que las pruebas de dominio no repiten el login. `rawApp` es la aplicación
 * real, sin cookie, para probar la autenticación.
 */
export async function createTestApp(options: TestAppOptions = {}) {
  const { db, dataLoadError, corruptBackupPath } = bootstrapDatabase(options.dbPath ?? ':memory:');
  const transactions = new SqliteTransactionRunner(db);
  const clock = options.clock ?? fixedClock;
  const auth = new AuthService({ db, transactions, ...(options.now ? { now: options.now } : {}) });

  const forUser = (userId: string): UserServices => {
    const base = {
      expenses: new SqliteExpenseRepository(db, userId),
      categories: new SqliteCategoryRepository(db, userId),
      budgets: new SqliteBudgetRepository(db, userId),
    };
    const repos = options.wrap ? options.wrap(base) : base;
    return {
      expenses: new ExpenseService({ ...repos, transactions, clock }),
      categories: new CategoryService({ ...repos, transactions }),
      summary: new SummaryService({ ...repos, clock }),
      budgets: new BudgetService({ ...repos, transactions }),
    };
  };

  const rawApp = createApp(
    { auth, forUser, clock, ...(dataLoadError ? { dataLoadError } : {}) },
    { budgetsEnabled: options.budgetsEnabled ?? true, trustProxy: options.trustProxy ?? false },
    {
      logError: options.logError ?? (() => {}),
      ...(options.clientDir ? { clientDir: options.clientDir } : {}),
      ...(options.authRateLimit ? { authRateLimit: options.authRateLimit } : {}),
      ...(options.emailRateLimit ? { emailRateLimit: options.emailRateLimit } : {}),
    },
  );

  // Usuario de prueba: se registra o, si la BD ya lo tiene (reapertura), inicia sesión.
  let result = await auth.register(TEST_EMAIL, TEST_PASSWORD);
  if (!result.ok) result = await auth.login(TEST_EMAIL, TEST_PASSWORD);
  if (!result.ok) throw new Error('No se pudo crear la sesión de prueba');
  const { user, session } = result.value;
  const cookie = `sid=${session.token}`;
  const app: RequestListener = (req, res) => {
    if (!req.headers.cookie) req.headers.cookie = cookie;
    rawApp(req, res);
  };

  const seedId = new SqliteCategoryRepository(db, user.id).list().find((c) => c.isSeed)?.id ?? '';
  return {
    app,
    rawApp,
    auth,
    db,
    userId: user.id,
    cookie,
    forUser,
    seedId,
    dataLoadError,
    corruptBackupPath,
    close: () => db.close(),
  };
}
