// Límites de intentos en memoria, con ventana fija; suficiente para una sola instancia.
//
// - `RateLimiter`: contador por clave (IP, correo...) con limpieza periódica de entradas caducadas.
// - `createRateLimiter`: middleware que cuenta cada petición por IP.

import type { RequestHandler } from 'express';
import { ErrorCode, domainError } from '@expense-tracker/shared';

import { sendDomainErrors } from './error-mapper.js';

export interface RateLimitOptions {
  max: number;
  windowMs: number;
  now?: () => number;
}

/** Entradas a partir de las cuales se barre el mapa aunque no haya pasado una ventana. */
const SWEEP_SIZE = 10_000;

export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private readonly now: () => number;
  private lastSweep: number;

  constructor(private readonly options: RateLimitOptions) {
    this.now = options.now ?? Date.now;
    this.lastSweep = this.now();
  }

  /** Segundos que faltan para que `key` pueda volver a intentarlo; 0 si no está bloqueada. */
  retryAfterSeconds(key: string): number {
    const entry = this.live(key);
    if (!entry || entry.count < this.options.max) return 0;
    return Math.max(1, Math.ceil((entry.resetAt - this.now()) / 1000));
  }

  /** Cuenta un intento de `key` y devuelve cuántos lleva en la ventana. */
  hit(key: string): number {
    this.sweepIfDue();
    let entry = this.live(key);
    if (!entry) {
      entry = { count: 0, resetAt: this.now() + this.options.windowMs };
      this.hits.set(key, entry);
    }
    entry.count += 1;
    return entry.count;
  }

  /** Olvida los intentos de `key` (p. ej. tras un inicio de sesión correcto). */
  reset(key: string): void {
    this.hits.delete(key);
  }

  /** Número de claves guardadas (para pruebas). */
  get size(): number {
    return this.hits.size;
  }

  private live(key: string): { count: number; resetAt: number } | undefined {
    const entry = this.hits.get(key);
    if (entry && entry.resetAt <= this.now()) {
      this.hits.delete(key);
      return undefined;
    }
    return entry;
  }

  /** Barre las entradas caducadas una vez por ventana, o antes si el mapa crece demasiado. */
  private sweepIfDue(): void {
    const t = this.now();
    if (t - this.lastSweep < this.options.windowMs && this.hits.size <= SWEEP_SIZE) return;
    this.lastSweep = t;
    for (const [key, entry] of this.hits) if (entry.resetAt <= t) this.hits.delete(key);
  }
}

/** Responde 429 con `Retry-After`. */
export function sendTooManyRequests(res: Parameters<RequestHandler>[1], retryAfterSeconds: number): void {
  res.setHeader('Retry-After', String(retryAfterSeconds));
  sendDomainErrors(res, [domainError(ErrorCode.TOO_MANY_REQUESTS)]);
}

/** Middleware: cuenta cada petición por IP y bloquea al superar `max` en la ventana. */
export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const limiter = new RateLimiter(options);
  return (req, res, next) => {
    const key = req.ip ?? 'desconocida';
    if (limiter.hit(key) > options.max) {
      sendTooManyRequests(res, Math.max(1, limiter.retryAfterSeconds(key)));
      return;
    }
    next();
  };
}
