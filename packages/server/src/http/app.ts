// Aplicación Express base (design.md, "Diseño de la API REST" y "Persistencia y arranque").
//
// Orden de registro:
//   1. `express.json()`; sus errores (JSON malformado, cuerpo grande) llegan al ErrorMapper.
//   2. Rutas públicas: GET /api/status y /api/auth/* (registro, login y logout).
//   3. Puerta de sesión: todo lo demás bajo /api exige una cookie de sesión válida (401 si no).
//      Deja en `res.locals` el usuario y sus servicios, que solo ven datos de ese usuario.
//   4. GET /api/me, GET /api/config y los routers de dominio (`RouterRegistration`).
//   5. ErrorMapper, siempre el último.

import type { Clock, DomainError } from '@expense-tracker/shared';
import { ErrorCode, domainError } from '@expense-tracker/shared';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type RequestHandler, type Response, type Router } from 'express';

import type { AuthService, AuthUser } from '../auth/auth-service.js';
import type { ServerConfig } from '../config.js';
import type { BudgetService } from '../domain/budget-service.js';
import type { CategoryService } from '../domain/category-service.js';
import type { ExpenseService } from '../domain/expense-service.js';
import type { SummaryService } from '../domain/summary-service.js';
import {
  SESSION_COOKIE,
  clearSessionCookie,
  createAuthRouter,
  readCookie,
  userToDto,
} from './auth-router.js';
import { budgetsRouter } from './budgets-router.js';
import { categoriesRouter } from './categories-router.js';
import { createErrorMapper, sendDomainErrors } from './error-mapper.js';
import { expensesRouter } from './expenses-router.js';
import type { RateLimitOptions } from './rate-limit.js';
import { summaryRouter } from './summary-router.js';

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

/** Parte de la configuración que afecta a la API. */
export type AppConfig = Pick<ServerConfig, 'budgetsEnabled'> &
  Partial<Pick<ServerConfig, 'cookieSecure' | 'trustProxy'>>;

/**
 * Router de dominio a montar bajo `path` (p. ej. `/api/expenses`). `create` recibe las
 * dependencias y la configuración y devuelve un `express.Router`.
 */
export interface RouterRegistration {
  path: string;
  create: (deps: AppDeps, config: AppConfig) => Router;
}

export interface CreateAppOptions {
  /** Routers de dominio. Por defecto `API_ROUTERS`. */
  routers?: readonly RouterRegistration[];
  /** Registro de errores no previstos. Por defecto `console.error`. */
  logError?: (message: string, error: unknown) => void;
  /**
   * Carpeta del cliente compilado. Si existe y tiene `index.html`, se sirve con fallback a
   * `index.html` para las rutas que no son de /api. Sin ella solo se sirve la API.
   */
  clientDir?: string;
  /** Límite de intentos en registro y login (por IP). Por defecto 20 cada 15 minutos. */
  authRateLimit?: RateLimitOptions;
}

/** Routers de dominio montados por defecto. */
export const API_ROUTERS: readonly RouterRegistration[] = [
  expensesRouter,
  categoriesRouter,
  summaryRouter,
  budgetsRouter,
];

/** Respuesta de GET /api/status. */
export interface StatusResponse {
  dataLoadError: { code: DomainError['code']; message: string } | null;
}

/** Respuesta de GET /api/config. */
export interface ConfigResponse {
  budgetsEnabled: boolean;
}

/** Servicios del usuario autenticado de esta petición (los deja la puerta de sesión). */
export function userServices(res: Response): UserServices {
  return res.locals.services as UserServices;
}

/** Rutas bajo /api que no exigen sesión. */
const PUBLIC_PATHS = new Set(['/status', '/auth/register', '/auth/login', '/auth/logout']);

export function createApp(deps: AppDeps, config: AppConfig, options: CreateAppOptions = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);
  const cookieSecure = config.cookieSecure ?? false;

  app.use(express.json({ limit: '100kb' }));

  app.get('/api/status', (_req, res) => {
    const error = deps.dataLoadError;
    const body: StatusResponse = {
      dataLoadError: error ? { code: error.code, message: error.message } : null,
    };
    res.json(body);
  });

  app.use(
    '/api/auth',
    createAuthRouter({
      auth: deps.auth,
      cookieSecure,
      rateLimit: options.authRateLimit ?? { max: 20, windowMs: 15 * 60 * 1000 },
    }),
  );

  app.use('/api', sessionGate(deps, cookieSecure));

  app.get('/api/me', (_req, res) => {
    res.json(userToDto(res.locals.user as AuthUser));
  });

  app.get('/api/config', (_req, res) => {
    const body: ConfigResponse = { budgetsEnabled: config.budgetsEnabled };
    res.json(body);
  });

  for (const registration of options.routers ?? API_ROUTERS) {
    app.use(registration.path, registration.create(deps, config));
  }

  // Una ruta /api inexistente es siempre un 404 JSON (nunca el index.html del cliente).
  app.use('/api', (_req, res) => {
    sendDomainErrors(res, [domainError(ErrorCode.ROUTE_NOT_FOUND)]);
  });

  if (options.clientDir) serveClient(app, options.clientDir);

  // Debe ir después de todos los routers.
  app.use(createErrorMapper(options.logError));
  return app;
}

/** Exige una sesión válida salvo en `PUBLIC_PATHS`; deja `user` y `services` en `res.locals`. */
function sessionGate(deps: AppDeps, cookieSecure: boolean): RequestHandler {
  return (req, res, next) => {
    if (PUBLIC_PATHS.has(req.path)) {
      next();
      return;
    }
    const token = readCookie(req, SESSION_COOKIE);
    const user = token ? deps.auth.authenticate(token) : null;
    if (!user) {
      if (token) clearSessionCookie(res, cookieSecure);
      sendDomainErrors(res, [domainError(ErrorCode.UNAUTHENTICATED)]);
      return;
    }
    res.locals.user = user;
    res.locals.services = deps.forUser(user.id);
    next();
  };
}

/** Sirve el cliente compilado y, para cualquier GET que no sea de /api, devuelve `index.html`. */
function serveClient(app: Express, clientDir: string): void {
  const root = path.resolve(clientDir);
  const indexFile = path.join(root, 'index.html');
  if (!fs.existsSync(indexFile)) return;

  app.use(express.static(root, { index: false }));
  app.get('/{*path}', (req, res, next) => {
    // Un archivo con extensión que no existe (p. ej. /assets/viejo.js) es un 404 real.
    if (path.extname(req.path) !== '') {
      next();
      return;
    }
    res.sendFile(indexFile);
  });
}
