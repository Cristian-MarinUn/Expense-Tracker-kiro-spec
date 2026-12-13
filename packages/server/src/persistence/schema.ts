// Esquema SQLite del Data_Store (design.md, sección "Esquema de base de datos").
// Las restricciones CHECK/UNIQUE/FK son una segunda línea de defensa; la validación
// autoritativa la hace el Validator del dominio.

import type Database from 'better-sqlite3';

/** Versión del esquema guardada en PRAGMA user_version. */
export const SCHEMA_VERSION = 2;

/** Tablas que deben existir en una BD válida. */
export const EXPECTED_TABLES = ['users', 'sessions', 'categories', 'expenses', 'budgets'] as const;

/** Formato YYYY-MM-DD; la validez del calendario la comprueba el dominio. */
const DATE_CHECK = (column: string): string =>
  `CHECK (${column} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')`;

/** Tablas de la versión 2 (cuentas y datos por usuario). Sin los índices de `expenses`. */
const TABLES_V2 = `
CREATE TABLE users (
    id            TEXT PRIMARY KEY,
    email         TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL,
    UNIQUE (email)
);

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE categories (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id),
    name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 50),
    name_lower  TEXT NOT NULL,
    is_seed     INTEGER NOT NULL DEFAULT 0 CHECK (is_seed IN (0, 1)),
    UNIQUE (user_id, name_lower)
);

CREATE TABLE expenses (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id),
    amount_cents INTEGER NOT NULL
                 CHECK (amount_cents BETWEEN 1 AND 99999999999),
    category_id  TEXT NOT NULL REFERENCES categories(id),
    date         TEXT NOT NULL ${DATE_CHECK('date')},
    description  TEXT NOT NULL DEFAULT ''
                 CHECK (length(description) BETWEEN 0 AND 500),
    created_at   TEXT NOT NULL
);
CREATE INDEX idx_expenses_user_date ON expenses(user_id, date DESC, created_at DESC);
CREATE INDEX idx_expenses_category ON expenses(category_id);

CREATE TABLE budgets (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id),
    limit_cents  INTEGER NOT NULL
                 CHECK (limit_cents BETWEEN 1 AND 99999999999),
    category_id  TEXT NOT NULL REFERENCES categories(id),
    period_type  TEXT NOT NULL CHECK (period_type IN ('day', 'week', 'month', 'custom')),
    period_start TEXT NOT NULL ${DATE_CHECK('period_start')},
    period_end   TEXT NOT NULL ${DATE_CHECK('period_end')},
    UNIQUE (category_id, period_start, period_end)
);
CREATE INDEX idx_budgets_user ON budgets(user_id);
`;

/** DDL de la versión 2 del esquema (la de las BD nuevas). */
export const SCHEMA_SQL = TABLES_V2;

/**
 * Migración v1 → v2. Las tablas antiguas no tienen `user_id` y no hay a quién asignar esos
 * datos, así que se descartan: la BD queda vacía y lista para registros nuevos. `bootstrapDatabase`
 * copia antes el archivo a `<archivo>.pre-migracion-v1`. Debe ejecutarse dentro de una transacción.
 */
export function migrateV1ToV2(db: Database.Database): void {
  db.exec(`
    DROP TABLE budgets;
    DROP TABLE expenses;
    DROP TABLE categories;
  `);
  db.exec(TABLES_V2);
}

/**
 * Crea las tablas e índices y fija user_version = SCHEMA_VERSION en una sola transacción.
 * Debe llamarse sobre una BD vacía.
 */
export function applySchema(db: Database.Database): void {
  db.transaction(() => {
    db.exec(SCHEMA_SQL);
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
  })();
}

/** Lee PRAGMA user_version. */
export function readSchemaVersion(db: Database.Database): number {
  return db.pragma('user_version', { simple: true }) as number;
}
