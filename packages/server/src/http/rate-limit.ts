// Límite de peticiones en memoria por clave (IP). Ventana fija; suficiente para una sola instancia.

import type { RequestHandler } from 'express';
import { ErrorCode, domainError } from '@expense-tracker/shared';

import { sendDomainErrors } from './error-mapper.js';

export interface RateLimitOptions {
  max: number;
  windowMs: number;
  now?: () => number;
}

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const now = options.now ?? Date.now;
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const t = now();
    const key = req.ip ?? 'desconocida';
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= t) {
      // Limpieza oportunista para que el mapa no crezca sin límite.
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k);
      entry = { count: 0, resetAt: t + options.windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > options.max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - t) / 1000)));
      sendDomainErrors(res, [domainError(ErrorCode.TOO_MANY_REQUESTS)]);
      return;
    }
    next();
  };
}
