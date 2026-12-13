// Acceso a las tablas `users` y `sessions` (SQLite).

import type { SqliteDatabase } from '../persistence/connection.js';
import { wrapSqlite } from '../persistence/sqlite/errors.js';

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: string;
}

const toUser = (row: UserRow): UserRecord => ({
  id: row.id,
  email: row.email,
  passwordHash: row.password_hash,
  createdAt: row.created_at,
});

export class SqliteAuthRepository {
  constructor(private readonly db: SqliteDatabase) {}

  findUserByEmail(email: string): UserRecord | null {
    return wrapSqlite('find user by email', () => {
      const row = this.db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
      return row ? toUser(row) : null;
    });
  }

  findUserById(id: string): UserRecord | null {
    return wrapSqlite('find user', () => {
      const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
      return row ? toUser(row) : null;
    });
  }

  insertUser(user: UserRecord): void {
    wrapSqlite('insert user', () => {
      this.db
        .prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)')
        .run(user.id, user.email, user.passwordHash, user.createdAt);
    });
  }

  updatePasswordHash(userId: string, passwordHash: string): void {
    wrapSqlite('update password', () => {
      this.db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
    });
  }

  /** Cierra todas las sesiones de un usuario. */
  deleteSessionsByUser(userId: string): void {
    wrapSqlite('delete user sessions', () => {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    });
  }

  insertSession(tokenHash: string, userId: string, createdAt: string, expiresAt: string): void {
    wrapSqlite('insert session', () => {
      this.db
        .prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
        .run(tokenHash, userId, createdAt, expiresAt);
    });
  }

  /** Devuelve el usuario y la caducidad de una sesión, si existe. */
  findSession(tokenHash: string): { userId: string; expiresAt: string } | null {
    return wrapSqlite('find session', () => {
      const row = this.db
        .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
        .get(tokenHash) as { user_id: string; expires_at: string } | undefined;
      return row ? { userId: row.user_id, expiresAt: row.expires_at } : null;
    });
  }

  deleteSession(tokenHash: string): void {
    wrapSqlite('delete session', () => {
      this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    });
  }

  /** Borra las sesiones caducadas y devuelve cuántas eran. */
  deleteExpiredSessions(nowIso: string): number {
    return wrapSqlite('delete expired sessions', () => {
      return this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso).changes;
    });
  }
}
