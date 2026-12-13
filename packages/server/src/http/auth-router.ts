// Router de cuentas (público salvo /me):
//
//   POST /api/auth/register → 201 + { id, email }   (crea la cuenta e inicia sesión)
//   POST /api/auth/login    → 200 + { id, email }
//   POST /api/auth/logout   → 204                    (idempotente)
//
// La sesión viaja en la cookie `sid` (HttpOnly, SameSite=Lax y Secure si `cookieSecure`).

import { Router, type Request, type RequestHandler, type Response } from 'express';

import type { AuthService, AuthUser, Session } from '../auth/auth-service.js';
import { parseCredentialsBody } from './dto.js';
import { sendDomainErrors } from './error-mapper.js';
import { ErrorCode, normalizeEmail } from '@expense-tracker/shared';
import {
  RateLimiter,
  createRateLimiter,
  sendTooManyRequests,
  type RateLimitOptions,
} from './rate-limit.js';

export const SESSION_COOKIE = 'sid';

export interface AuthRouterOptions {
  auth: AuthService;
  cookieSecure: boolean;
  /** Límite por IP, con un contador independiente para registro y para login. */
  rateLimit: RateLimitOptions;
  /** Límite de inicios de sesión fallidos por correo (con cualquier IP). */
  emailRateLimit: RateLimitOptions;
}

/** Lee una cookie de la cabecera `Cookie` (sin dependencias de terceros). */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function setSessionCookie(res: Response, session: Session, secure: boolean): void {
  res.cookie(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    expires: session.expiresAt,
  });
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', secure, path: '/' });
}

export function userToDto(user: AuthUser): AuthUser {
  return { id: user.id, email: user.email };
}

export function createAuthRouter(options: AuthRouterOptions): Router {
  const { auth, cookieSecure } = options;
  const router = Router();
  // Contadores separados: registrarse no gasta intentos de login y al revés.
  const registerLimiter: RequestHandler = createRateLimiter(options.rateLimit);
  const loginLimiter: RequestHandler = createRateLimiter(options.rateLimit);
  // Fallos de login por correo. La clave es el texto normalizado, exista o no la cuenta, así que
  // un bloqueo no revela si el correo está registrado.
  const failedByEmail = new RateLimiter(options.emailRateLimit);

  router.post('/register', registerLimiter, async (req, res) => {
    const body = parseCredentialsBody(req.body);
    if (!body.ok) {
      sendDomainErrors(res, body.errors);
      return;
    }
    const result = await auth.register(body.value.email, body.value.password);
    if (!result.ok) {
      sendDomainErrors(res, result.errors);
      return;
    }
    setSessionCookie(res, result.value.session, cookieSecure);
    res.status(201).json(userToDto(result.value.user));
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const body = parseCredentialsBody(req.body);
    if (!body.ok) {
      sendDomainErrors(res, body.errors);
      return;
    }
    const emailKey = normalizeEmail(body.value.email).slice(0, 254);
    const blockedFor = failedByEmail.retryAfterSeconds(emailKey);
    if (blockedFor > 0) {
      sendTooManyRequests(res, blockedFor);
      return;
    }
    const result = await auth.login(body.value.email, body.value.password);
    if (!result.ok) {
      if (result.errors.some((e) => e.code === ErrorCode.INVALID_CREDENTIALS)) failedByEmail.hit(emailKey);
      sendDomainErrors(res, result.errors);
      return;
    }
    failedByEmail.reset(emailKey);
    setSessionCookie(res, result.value.session, cookieSecure);
    res.status(200).json(userToDto(result.value.user));
  });

  router.post('/logout', (req, res) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) auth.logout(token);
    clearSessionCookie(res, cookieSecure);
    res.status(204).end();
  });

  return router;
}
