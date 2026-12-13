// Apertura de la conexión SQLite con la configuración del diseño
// (design.md, "Acceso a SQLite").

import Database from 'better-sqlite3';

/** Espera máxima por un bloqueo de la BD, en milisegundos. */
export const BUSY_TIMEOUT_MS = 5000;

export type SqliteDatabase = Database.Database;

/**
 * Abre (o crea) la BD en `filename` (`':memory:'` para una BD en memoria) y aplica:
 * - `foreign_keys = ON`: impide gastos y presupuestos huérfanos.
 * - `journal_mode = WAL`: en `:memory:` SQLite lo ignora y mantiene `memory`.
 * - `synchronous = FULL`: durabilidad tras confirmar cada transacción.
 * - `busy_timeout = 5000`: espera hasta 5 s si otro proceso (p. ej. el comando reset-password o
 *   una copia con `sqlite3`) tiene la BD bloqueada, en vez de fallar al instante.
 */
export function openDatabase(filename: string): SqliteDatabase {
  const db = new Database(filename);
  try {
    // Primero el timeout: cambiar a WAL también puede encontrar la BD bloqueada.
    db.pragma(`busy_timeout = ${BUSY_TIMEOUT_MS}`);
    db.pragma('foreign_keys = ON');
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = FULL');
  } catch (err) {
    db.close();
    throw err;
  }
  return db;
}
