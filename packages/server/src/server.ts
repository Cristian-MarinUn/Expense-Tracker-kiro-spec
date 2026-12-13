// Punto de entrada ejecutable del servidor (design.md, "Persistencia y arranque").
// `startServer()` es reutilizable; `main.ts` lo invoca y gestiona las señales.

import type { Server } from 'node:http';
import type { Clock } from '@expense-tracker/shared';

import { loadConfig, type ServerConfig } from './config.js';
import { AuthService } from './auth/auth-service.js';
import { BudgetService } from './domain/budget-service.js';
import { CategoryService } from './domain/category-service.js';
import { ExpenseService } from './domain/expense-service.js';
import { SummaryService } from './domain/summary-service.js';
import { createApp } from './http/app.js';
import { bootstrapDatabase } from './persistence/bootstrap.js';
import { BACKUP_INTERVAL_MS, startBackupScheduler } from './persistence/backup.js';
import { SqliteBudgetRepository } from './persistence/sqlite/SqliteBudgetRepository.js';
import { SqliteCategoryRepository } from './persistence/sqlite/SqliteCategoryRepository.js';
import { SqliteExpenseRepository } from './persistence/sqlite/SqliteExpenseRepository.js';
import { SqliteTransactionRunner } from './persistence/sqlite/SqliteTransactionRunner.js';

/** Clock del sistema: fecha YYYY-MM-DD en la zona `timeZone` (o la local si es undefined). */
export function createSystemClock(timeZone?: string): Clock {
  // El locale en-CA formatea como YYYY-MM-DD.
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return { today: () => format.format(new Date()) };
}

export interface RunningServer {
  server: Server;
  /** Puerto real en el que escucha (útil con port 0). */
  port: number;
  /** Cierra el servidor HTTP y la conexión a la BD. Idempotente. */
  close: () => Promise<void>;
}

/** Arranca el servidor. `overrides` permite sustituir partes de la configuración del entorno. */
export async function startServer(overrides: Partial<ServerConfig> = {}): Promise<RunningServer> {
  const config: ServerConfig = { ...loadConfig(), ...overrides };

  const { db, dataLoadError } = bootstrapDatabase(config.dbPath);

  const transactions = new SqliteTransactionRunner(db);
  const clock = createSystemClock(config.timeZone);
  const auth = new AuthService({ db, transactions });

  const app = createApp(
    {
      auth,
      forUser: (userId) => {
        const expenses = new SqliteExpenseRepository(db, userId);
        const categories = new SqliteCategoryRepository(db, userId);
        const budgets = new SqliteBudgetRepository(db, userId);
        return {
          expenses: new ExpenseService({ expenses, categories, transactions, clock }),
          categories: new CategoryService({ categories, expenses, budgets, transactions }),
          summary: new SummaryService({ expenses, categories, clock }),
          budgets: new BudgetService({ budgets, categories, expenses, transactions }),
        };
      },
      clock,
      ...(dataLoadError ? { dataLoadError } : {}),
    },
    {
      budgetsEnabled: config.budgetsEnabled,
      cookieSecure: config.cookieSecure,
      trustProxy: config.trustProxy,
    },
    { clientDir: config.clientDir },
  );

  // Copia al arrancar y cada 24 h; las BD en memoria no se copian. Si los datos no pudieron
  // cargarse (la BD actual es nueva y vacía), no se hacen copias: no deben pisar ni desplazar
  // las copias buenas anteriores.
  if (dataLoadError && config.dbPath !== ':memory:') {
    console.error('[backup] Copias desactivadas en este arranque: los datos no pudieron cargarse.');
  }
  const backups =
    config.dbPath === ':memory:' || dataLoadError
      ? undefined
      : startBackupScheduler({ db, dir: config.backupDir, keep: config.backupKeep });

  // Sesiones caducadas que nadie volvió a presentar: se borran al arrancar y cada 24 h. Va aparte
  // del temporizador de copias porque este no corre sin usuarios ni tras un error de carga.
  const purgeSessions = (): void => {
    try {
      auth.purgeExpiredSessions();
    } catch (error) {
      console.error('[sesiones] No se pudieron borrar las sesiones caducadas', error);
    }
  };
  purgeSessions();
  const sessionPurgeTimer = setInterval(purgeSessions, BACKUP_INTERVAL_MS);
  sessionPurgeTimer.unref();

  let server: Server;
  try {
    server = await new Promise<Server>((resolve, reject) => {
      const s = app.listen(config.port, config.host, () => resolve(s));
      s.once('error', reject);
    });
  } catch (err) {
    clearInterval(sessionPurgeTimer);
    await backups?.stop();
    db.close();
    throw err;
  }

  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : config.port;

  let closing: Promise<void> | undefined;
  const close = (): Promise<void> => {
    closing ??= new Promise<void>((resolve, reject) => {
      clearInterval(sessionPurgeTimer);
      server.close((err) => {
        // La BD no se cierra hasta que termine una copia en curso.
        void (backups?.stop() ?? Promise.resolve()).then(() => {
          try {
            db.close();
          } catch (dbErr) {
            reject(dbErr instanceof Error ? dbErr : new Error(String(dbErr)));
            return;
          }
          if (err) reject(err);
          else resolve();
        });
      });
      server.closeAllConnections();
    });
    return closing;
  };

  return { server, port, close };
}
