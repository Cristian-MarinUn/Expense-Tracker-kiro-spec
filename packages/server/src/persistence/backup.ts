// Copias de seguridad de la BD SQLite con `db.backup()` (consistente aunque haya escrituras).
//
// - Una copia al arrancar y otra cada 24 h en `dir`, con nombre `expenses-YYYY-MM-DD.db`
//   (una segunda copia del mismo día sustituye a la anterior).
// - Se escribe en un archivo temporal y se renombra al final, para no dejar copias a medias.
// - Solo se borran archivos que sigan ese patrón; se conservan los `keep` más recientes.
// - Un fallo se registra pero no interrumpe el servidor; el temporizador no mantiene vivo el proceso.

import fs from 'node:fs';
import path from 'node:path';

import type { SqliteDatabase } from './connection.js';

export const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

const BACKUP_NAME = /^expenses-\d{4}-\d{2}-\d{2}\.db$/;

/** `expenses-YYYY-MM-DD.db` con la fecha UTC de `at`. */
export function backupFileName(at: Date): string {
  return `expenses-${at.toISOString().slice(0, 10)}.db`;
}

/** Crea una copia en `dir` y devuelve su ruta. Crea el directorio si no existe. */
export async function createBackup(db: SqliteDatabase, dir: string, at: Date = new Date()): Promise<string> {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, backupFileName(at));
  const temp = `${target}.tmp`;
  try {
    await db.backup(temp);
    fs.renameSync(temp, target);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
  return target;
}

/** Borra las copias más antiguas y deja las `keep` más recientes. Devuelve las borradas. */
export function rotateBackups(dir: string, keep: number): string[] {
  if (!fs.existsSync(dir)) return [];
  const names = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && BACKUP_NAME.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .reverse();
  const removed = names.slice(Math.max(keep, 0));
  for (const name of removed) fs.rmSync(path.join(dir, name), { force: true });
  return removed;
}

export interface BackupSchedulerOptions {
  db: SqliteDatabase;
  dir: string;
  keep: number;
  intervalMs?: number;
  now?: () => Date;
  /** Por defecto `console.error`. */
  logError?: (message: string, error: unknown) => void;
}

export interface BackupScheduler {
  /** Hace una copia ahora y rota. Nunca lanza: los fallos van a `logError`. */
  runNow: () => Promise<void>;
  /** Para el temporizador y espera a que termine una copia en curso. */
  stop: () => Promise<void>;
}

export function startBackupScheduler(options: BackupSchedulerOptions): BackupScheduler {
  const now = options.now ?? (() => new Date());
  const logError = options.logError ?? ((message, error) => console.error(message, error));
  let inFlight: Promise<void> = Promise.resolve();
  let stopped = false;

  const runNow = (): Promise<void> => {
    // Tras `stop()` no se aceptan copias nuevas; las ya encoladas (p. ej. la de arranque) terminan.
    if (stopped) return inFlight;
    inFlight = inFlight.then(async () => {
      try {
        await createBackup(options.db, options.dir, now());
        rotateBackups(options.dir, options.keep);
      } catch (error) {
        logError(`[backup] No se pudo crear la copia en "${options.dir}"`, error);
      }
    });
    return inFlight;
  };

  void runNow();
  const timer = setInterval(() => void runNow(), options.intervalMs ?? BACKUP_INTERVAL_MS);
  timer.unref();

  return {
    runNow,
    stop: async () => {
      clearInterval(timer);
      stopped = true;
      await inFlight;
    },
  };
}
