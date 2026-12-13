// Limpieza de sesiones caducadas y busy_timeout de la conexión.
import { describe, expect, it } from 'vitest';
import { AuthService } from '../../src/auth/auth-service.js';
import { BUSY_TIMEOUT_MS, openDatabase } from '../../src/persistence/connection.js';
import { bootstrapDatabase } from '../../src/persistence/bootstrap.js';
import { SqliteTransactionRunner } from '../../src/persistence/sqlite/index.js';

describe('sesiones caducadas', () => {
  it('purgeExpiredSessions borra solo las caducadas, aunque nadie inicie sesión', async () => {
    const { db } = bootstrapDatabase(':memory:');
    let now = new Date('2026-01-01T00:00:00Z');
    const auth = new AuthService({ db, transactions: new SqliteTransactionRunner(db), now: () => now });
    const old = await auth.register('a@example.com', 'clave-larga-1');
    now = new Date('2026-01-10T00:00:00Z');
    const recent = await auth.login('a@example.com', 'clave-larga-1');
    if (!old.ok || !recent.ok) throw new Error('registro');
    now = new Date('2026-01-20T00:00:00Z'); // la primera (14 días) caducó, la segunda no
    expect(auth.purgeExpiredSessions()).toBe(1);
    expect(db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 1 });
    expect(auth.authenticate(recent.value.session.token)).not.toBeNull();
    expect(auth.purgeExpiredSessions()).toBe(0);
    db.close();
  });
});

describe('busy_timeout', () => {
  it('queda configurado explícitamente al abrir la BD', () => {
    const db = openDatabase(':memory:');
    expect(db.pragma('busy_timeout', { simple: true })).toBe(BUSY_TIMEOUT_MS);
    db.close();
  });
});
