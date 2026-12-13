// Registro, inicio y cierre de sesión (cuentas por correo y contraseña).
//
// - Las contraseñas se guardan con scrypt; los tokens de sesión son aleatorios (32 bytes) y en la
//   BD solo se guarda su SHA-256, de modo que una copia de la BD no permite suplantar sesiones.
// - Al registrarse cada usuario recibe su categoría predefinida.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  ErrorCode,
  domainError,
  fail,
  ok,
  validateCredentials,
  validatePassword,
  normalizeEmail,
  type Result,
} from '@expense-tracker/shared';

import { SEED_CATEGORY_NAME } from '../persistence/bootstrap.js';
import { PersistenceError, type TransactionRunner } from '../domain/ports.js';
import type { SqliteDatabase } from '../persistence/connection.js';
import { SqliteCategoryRepository } from '../persistence/sqlite/SqliteCategoryRepository.js';
import { SqliteAuthRepository, type UserRecord } from './auth-repository.js';
import { hashPassword, verifyPassword } from './password.js';

/** Vida de una sesión: 14 días. */
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface AuthUser {
  id: string;
  email: string;
}

export interface Session {
  token: string;
  expiresAt: Date;
}

export interface AuthServiceDeps {
  db: SqliteDatabase;
  transactions: TransactionRunner;
  now?: () => Date;
}

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
const toAuthUser = (u: UserRecord): AuthUser => ({ id: u.id, email: u.email });

export class AuthService {
  private readonly repo: SqliteAuthRepository;
  private readonly db: SqliteDatabase;
  private readonly transactions: TransactionRunner;
  private readonly now: () => Date;
  /** Hash de relleno para que login de un correo inexistente cueste lo mismo que uno existente. */
  private dummyHash: Promise<string> | undefined;

  constructor(deps: AuthServiceDeps) {
    this.db = deps.db;
    this.repo = new SqliteAuthRepository(deps.db);
    this.transactions = deps.transactions;
    this.now = deps.now ?? (() => new Date());
  }

  async register(email: string, password: string): Promise<Result<{ user: AuthUser; session: Session }>> {
    const valid = validateCredentials(email, password);
    if (!valid.ok) return valid;
    const passwordHash = await hashPassword(valid.value.password);
    try {
      return this.transactions.run((): Result<{ user: AuthUser; session: Session }> => {
        if (this.repo.findUserByEmail(valid.value.email)) {
          return fail(domainError(ErrorCode.EMAIL_TAKEN, 'email'));
        }
        const user: UserRecord = {
          id: randomUUID(),
          email: valid.value.email,
          passwordHash,
          createdAt: this.now().toISOString(),
        };
        this.repo.insertUser(user);
        new SqliteCategoryRepository(this.db, user.id).insert({
          id: randomUUID(),
          name: SEED_CATEGORY_NAME,
          isSeed: true,
        });
        return ok({ user: toAuthUser(user), session: this.createSession(user.id) });
      });
    } catch (error) {
      return authPersistenceFailure(error);
    }
  }

  async login(email: string, password: string): Promise<Result<{ user: AuthUser; session: Session }>> {
    const invalid = fail<{ user: AuthUser; session: Session }>(domainError(ErrorCode.INVALID_CREDENTIALS));
    if (password.length > 1024) return invalid;
    try {
      const user = this.repo.findUserByEmail(normalizeEmail(email));
      const matches = await verifyPassword(password, user?.passwordHash ?? (await this.getDummyHash()));
      if (!user || !matches) return invalid;
      return this.transactions.run(() => {
        this.repo.deleteExpiredSessions(this.now().toISOString());
        return ok({ user: toAuthUser(user), session: this.createSession(user.id) });
      });
    } catch (error) {
      return authPersistenceFailure(error);
    }
  }

  /**
   * Restablece la contraseña de la cuenta con ese correo (uso de administración, sin correo
   * electrónico) y cierra todas sus sesiones. `ok(false)` si no existe ninguna cuenta con ese correo.
   */
  async resetPassword(email: string, newPassword: string): Promise<Result<boolean>> {
    const valid = validatePassword(newPassword);
    if (!valid.ok) return valid;
    const passwordHash = await hashPassword(valid.value);
    try {
      return this.transactions.run(() => {
        const user = this.repo.findUserByEmail(normalizeEmail(email));
        if (!user) return ok(false);
        this.repo.updatePasswordHash(user.id, passwordHash);
        this.repo.deleteSessionsByUser(user.id);
        return ok(true);
      });
    } catch (error) {
      return authPersistenceFailure(error);
    }
  }

  /** Borra las sesiones caducadas (las que nadie volvió a presentar). Devuelve cuántas. */
  purgeExpiredSessions(): number {
    return this.repo.deleteExpiredSessions(this.now().toISOString());
  }

  logout(token: string): void {
    this.repo.deleteSession(sha256(token));
  }

  /** Usuario de una sesión vigente; una sesión caducada se elimina. */
  authenticate(token: string): AuthUser | null {
    const tokenHash = sha256(token);
    const session = this.repo.findSession(tokenHash);
    if (!session) return null;
    if (session.expiresAt <= this.now().toISOString()) {
      this.repo.deleteSession(tokenHash);
      return null;
    }
    const user = this.repo.findUserById(session.userId);
    return user ? toAuthUser(user) : null;
  }

  private createSession(userId: string): Session {
    const token = randomBytes(32).toString('base64url');
    const now = this.now();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    this.repo.insertSession(sha256(token), userId, now.toISOString(), expiresAt.toISOString());
    return { token, expiresAt };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
    return this.dummyHash;
  }
}

/** Fallos de SQLite → 500 genérico; cualquier otra excepción se propaga. */
function authPersistenceFailure<T>(error: unknown): Result<T> {
  if (error instanceof PersistenceError) return fail(domainError(ErrorCode.PERSISTENCE_FAILED));
  throw error;
}
