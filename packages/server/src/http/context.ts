// Contexto compartido por la aplicación Express y sus routers de dominio.
//
// Vive aparte de `app.ts` para que los routers no importen de `app.ts` (que a su vez importa a los
// routers): así no hay ciclo de importación. Solo contiene tipos y `userServices`.

import type { Clock, DomainError } from '@expense-tracker/shared';
import type { Response, Router } from 'express';

import type { AuthService } from '../auth/auth-service.js';
import type { BudgetService } from '../domain/budget-service.js';
import type { CategoryService } from '../domain/category-service.js';
import type { ExpenseService } from '../domain/expense-service.js';
import type { SummaryService } from '../domain/summary-service.js';

/** Servicios de dominio ligados a un usuario: solo leen y escriben sus propios datos. */
export interface UserServices {
  expenses: ExpenseService;
  categories: CategoryService;
  summary: SummaryService;
  budgets: BudgetService;
}

/** Dependencias compartidas por todos los routers. */
export interface AppDeps {
  /** Cuentas y sesiones. */
  auth: AuthService;
  /** Crea los servicios de dominio de un usuario (barato: se llama en cada petición). */
  forUser: (userId: string) => UserServices;
  /** Fecha actual, p. ej. para el periodo por defecto de las alertas. */
  clock: Clock;
  /** Presente si el arranque no pudo cargar los datos existentes (Req 8.5). */
  dataLoadError?: DomainError;
}

/**
 * Parte de la configuración que afecta a la API (subconjunto de `ServerConfig`; se declara aquí
 * para que `http/` no dependa de `config.ts`).
 */
export interface AppConfig {
  budgetsEnabled: boolean;
  cookieSecure?: boolean;
  trustProxy?: boolean;
}

/**
 * Router de dominio a montar bajo `path` (p. ej. `/api/expenses`). `create` recibe las
 * dependencias y la configuración y devuelve un `express.Router`.
 */
export interface RouterRegistration {
  path: string;
  create: (deps: AppDeps, config: AppConfig) => Router;
}

/** Servicios del usuario autenticado de esta petición (los deja la puerta de sesión). */
export function userServices(res: Response): UserServices {
  return res.locals.services as UserServices;
}
