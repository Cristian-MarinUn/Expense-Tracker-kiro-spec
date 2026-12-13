// RateLimiter: contador con ventana fija y limpieza de entradas caducadas.
import { describe, expect, it } from 'vitest';
import { RateLimiter } from '../../src/http/rate-limit.js';

describe('RateLimiter', () => {
  it('bloquea al llegar a max y avisa de los segundos que faltan', () => {
    let now = 0;
    const limiter = new RateLimiter({ max: 2, windowMs: 10_000, now: () => now });
    expect(limiter.retryAfterSeconds('a')).toBe(0);
    limiter.hit('a');
    expect(limiter.retryAfterSeconds('a')).toBe(0);
    limiter.hit('a');
    now = 4_000;
    expect(limiter.retryAfterSeconds('a')).toBe(6);
    expect(limiter.retryAfterSeconds('b')).toBe(0);
  });

  it('reset y caducidad de la ventana desbloquean la clave', () => {
    let now = 0;
    const limiter = new RateLimiter({ max: 1, windowMs: 1000, now: () => now });
    limiter.hit('a');
    limiter.hit('b');
    limiter.reset('a');
    expect(limiter.retryAfterSeconds('a')).toBe(0);
    expect(limiter.retryAfterSeconds('b')).toBeGreaterThan(0);
    now = 1000;
    expect(limiter.retryAfterSeconds('b')).toBe(0);
  });

  it('barre las entradas caducadas una vez por ventana, aunque no se vuelva a ver la clave', () => {
    let now = 0;
    const limiter = new RateLimiter({ max: 5, windowMs: 1000, now: () => now });
    for (let i = 0; i < 100; i++) limiter.hit(`ip-${i}`);
    expect(limiter.size).toBe(100);
    now = 1500;
    limiter.hit('nueva');
    expect(limiter.size).toBe(1);
  });
});
