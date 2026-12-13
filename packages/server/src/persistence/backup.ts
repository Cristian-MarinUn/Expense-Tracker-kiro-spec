// Copias de seguridad de la BD SQLite con `db.backup()` (consistente aunque haya escrituras).
//
// - Una copia al arrancar y otra cada 24 h en `dir`, con nombre `expenses-YYYY-MM-DD.db`
//   (una segunda copia del mismo día sustituye a la anterior solo si no tiene menos datos).
// - Se escribe en un archivo temporal, se comprueba (`quick_check`) y se renombra al final, para
//   no dejar copias a medias ni pisar una copia buena con una peor.
// - Sin usuarios registrados no hay nada que proteger: no se hace copia (una BD vacía no debe
//   empujar fuera de la rotación a copias con datos).
// - Solo se borran archivos que sigan ese patrón; se conservan los `keep` más recientes.
// - Un fallo se registra pero no interrumpe el servidor; el temporizador no mantiene vivo el proceso.

import fs from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';

import type { SqliteDatabase } from './connection.js';

export const BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

const BACKUP_NAME = /^expenses-\d{4}-\d{2}-\d{2}\.db$/;

/** `expenses-YYYY-MM-DD.db` con la fecha UTC de `at`. */
export function backupFileName(at: Date): string {
  return `expenses-${at.toISOString().slice(0, 10)}.db`;
}

/** true si hay al menos un usuario registrado (si no, no hay datos que copiar). */
export function hasUserData(db: SqliteDatabase): boolean {
  const row = db.prepare('SELECT EXISTS (SELECT 1 FROM users) AS present').get() as { present: number };
  return row.present === 1;
}

/**
 * Comprueba la copia con `quick_check` y devuelve sus páginas con datos (sin las libres: borrar
 * filas no encoge el archivo, pero sí reduce estas páginas).
 */
function inspectBackupFile(file: string): number {
  // Lectura y escritura: al cerrar la última conexión SQLite borra el -wal/-shm de una copia en WAL.
  const copy = new Database(file, { fileMustExist: true });
  try {
    const check = copy.pragma('quick_check', { simple: true });
    if (check !== 'ok') throw new Error(`la copia no supera quick_check: ${String(check)}`);
    return Number(copy.pragma('page_count', { simple: true })) - Number(copy.pragma('freelist_count', { simple: true }));
  } finally {
    copy.close();
  }
}

/** Páginas con datos de una copia anterior; -1 si no existe o no se puede abrir (se sustituye). */
function usedPagesOrMissing(file: string): number {
  if (!fs.existsSync(file)) return -1;
  try {
    return inspectBackupFile(file);
  } catch {
    return -1;
  }
}

/**
 * Crea una copia en `dir` y devuelve la ruta de la copia del día. Crea el directorio si no existe.
 * Si ya había una copia válida del mismo día con más datos (páginas usadas), se conserva la anterior.
 * Lanza (sin tocar las copias existentes) si la copia nueva no se escribe o no se verifica.
 */
export async function createBackup(db: SqliteDatabase, dir: string, at: Date = new Date()): Promise<string> {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, backupFileName(at));
  const temp = `${target}.tmp`;
  try {
    await db.backup(temp);
    const fresh = inspectBackupFile(temp);
    if (usedPagesOrMissing(target) > fresh) {
      fs.rmSync(temp, { force: true });
    } else {
      fs.renameSync(temp, target);
    }
  } catch (error) {
    for (const suffix of ['', '-wal', '-shm']) fs.rmSync(temp + suffix, { force: true });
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
        if (!hasUserData(options.db)) return;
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
