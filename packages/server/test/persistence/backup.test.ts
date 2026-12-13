// Copias de seguridad diarias de la BD SQLite.
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  backupFileName,
  createBackup,
  rotateBackups,
  startBackupScheduler,
} from '../../src/persistence/backup.js';
import { bootstrapDatabase } from '../../src/persistence/bootstrap.js';
import { loadConfig } from '../../src/config.js';
import { startServer } from '../../src/server.js';

let dir: string;
let dbFile: string;
let backupDir: string;
const open: Database.Database[] = [];

function newDb(): Database.Database {
  const { db } = bootstrapDatabase(dbFile);
  db.prepare("INSERT INTO users VALUES ('u1', 'a@example.com', 'x', 't')").run();
  open.push(db);
  return db;
}
const names = () => fs.readdirSync(backupDir).sort();
const at = (day: string) => new Date(`${day}T12:00:00Z`);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expense-tracker-bk-'));
  dbFile = path.join(dir, 'expenses.db');
  backupDir = path.join(dir, 'backups');
});
afterEach(() => {
  for (const db of open.splice(0)) if (db.open) db.close();
  fs.rmSync(dir, { recursive: true, force: true });
  vi.useRealTimers();
});

describe('createBackup', () => {
  it('crea expenses-YYYY-MM-DD.db con los datos, abrible y sin temporales', async () => {
    const db = newDb();
    const file = await createBackup(db, backupDir, at('2026-12-13'));
    expect(path.basename(file)).toBe('expenses-2026-12-13.db');
    expect(names()).toEqual(['expenses-2026-12-13.db']);
    const copy = new Database(file, { readonly: true });
    expect(copy.prepare('SELECT email FROM users').get()).toEqual({ email: 'a@example.com' });
    expect(copy.pragma('integrity_check', { simple: true })).toBe('ok');
    copy.close();
  });

  it('una segunda copia el mismo día sustituye a la anterior', async () => {
    const db = newDb();
    await createBackup(db, backupDir, at('2026-12-13'));
    db.prepare("INSERT INTO users VALUES ('u2', 'b@example.com', 'x', 't')").run();
    const file = await createBackup(db, backupDir, at('2026-12-13'));
    const copy = new Database(file, { readonly: true });
    expect(copy.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 2 });
    copy.close();
    // Abrir la copia puede dejar sus archivos -wal/-shm; solo cuentan los .db.
    expect(names().filter((n) => n.endsWith('.db'))).toHaveLength(1);
  });

  it('no sobrescribe la copia del día con una más pequeña', async () => {
    const db = newDb();
    for (let i = 0; i < 200; i++) {
      db.prepare('INSERT INTO users VALUES (?, ?, ?, ?)').run(`m${i}`, `m${i}@example.com`, 'x'.repeat(200), 't');
    }
    const file = await createBackup(db, backupDir, at('2026-12-13'));
    db.prepare("DELETE FROM users WHERE id LIKE 'm%'").run();
    await createBackup(db, backupDir, at('2026-12-13'));
    const copy = new Database(file, { readonly: true });
    expect(copy.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 201 });
    copy.close();
    expect(names().filter((n) => n.endsWith('.tmp'))).toEqual([]);
  });

  it('restaurar: una copia sirve como BD y conserva los datos', async () => {
    const db = newDb();
    db.prepare("INSERT INTO users VALUES ('u2', 'b@example.com', 'x', 't')").run();
    const file = await createBackup(db, backupDir, at('2026-12-13'));
    db.close();
    // Procedimiento del README: parar, copiar la copia a DB_PATH y borrar -wal/-shm.
    fs.rmSync(dbFile, { force: true });
    for (const suffix of ['-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });
    fs.copyFileSync(file, dbFile);
    const restored = bootstrapDatabase(dbFile);
    open.push(restored.db);
    expect(restored.dataLoadError).toBeUndefined();
    expect(restored.db.prepare('SELECT email FROM users ORDER BY id').all()).toEqual([
      { email: 'a@example.com' },
      { email: 'b@example.com' },
    ]);
  });

  it('si falla no deja archivos temporales', async () => {
    const db = newDb();
    db.close();
    await expect(createBackup(db, backupDir, at('2026-12-13'))).rejects.toThrow();
    expect(names()).toEqual([]);
  });
});

describe('rotateBackups', () => {
  it('conserva las N más recientes y borra solo archivos con el patrón', () => {
    fs.mkdirSync(backupDir, { recursive: true });
    const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
    for (const d of days) fs.writeFileSync(path.join(backupDir, backupFileName(at(d))), d);
    const foreign = ['notas.txt', 'expenses-2026-12-01.db.bak', 'otro-2026-01-01.db', 'expenses-2026-1-1.db'];
    for (const f of foreign) fs.writeFileSync(path.join(backupDir, f), 'ajeno');
    fs.mkdirSync(path.join(backupDir, 'expenses-2020-01-01.db'));

    const removed = rotateBackups(backupDir, 2);
    expect(removed.sort()).toEqual(['expenses-2026-12-01.db', 'expenses-2026-12-02.db', 'expenses-2026-12-03.db']);
    expect(names()).toEqual(
      ['expenses-2020-01-01.db', 'expenses-2026-12-04.db', 'expenses-2026-12-05.db', ...foreign].sort(),
    );
  });

  it('un directorio inexistente no es un error', () => {
    expect(rotateBackups(path.join(dir, 'no-existe'), 3)).toEqual([]);
  });
});

describe('startBackupScheduler', () => {
  it('copia al arrancar y rota', async () => {
    const db = newDb();
    fs.mkdirSync(backupDir, { recursive: true });
    for (const d of ['2026-01-01', '2026-01-02']) fs.writeFileSync(path.join(backupDir, backupFileName(at(d))), 'x');
    const scheduler = startBackupScheduler({ db, dir: backupDir, keep: 2, now: () => at('2026-12-13') });
    await scheduler.stop();
    expect(names()).toEqual(['expenses-2026-01-02.db', 'expenses-2026-12-13.db']);
  });

  it('repite cada intervalo', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const db = newDb();
    let day = 13;
    const scheduler = startBackupScheduler({
      db,
      dir: backupDir,
      keep: 14,
      intervalMs: 1000,
      now: () => at(`2026-12-${day}`),
    });
    await scheduler.runNow();
    day = 14;
    await vi.advanceTimersByTimeAsync(1000);
    await scheduler.runNow();
    await scheduler.stop();
    expect(names()).toEqual(['expenses-2026-12-13.db', 'expenses-2026-12-14.db']);
  });

  it('un fallo se registra y no lanza ni detiene las siguientes copias', async () => {
    const db = newDb();
    const logError = vi.fn();
    // `dir` es un archivo: mkdir falla.
    const blocker = path.join(dir, 'ocupado');
    fs.writeFileSync(blocker, 'x');
    const scheduler = startBackupScheduler({ db, dir: blocker, keep: 3, logError });
    await expect(scheduler.runNow()).resolves.toBeUndefined();
    await scheduler.stop();
    expect(logError.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(logError.mock.calls[0]?.[0]).toContain('[backup]');
    expect(db.open).toBe(true);
  });

  it('no mantiene vivo el proceso (temporizador con unref)', () => {
    const spy = vi.spyOn(globalThis, 'setInterval');
    const db = newDb();
    const scheduler = startBackupScheduler({ db, dir: backupDir, keep: 3 });
    const timer = spy.mock.results[0]?.value as NodeJS.Timeout;
    expect(timer.hasRef()).toBe(false);
    spy.mockRestore();
    return scheduler.stop();
  });

  it('después de stop no hace más copias', async () => {
    const db = newDb();
    const scheduler = startBackupScheduler({ db, dir: backupDir, keep: 3, now: () => at('2026-12-13') });
    await scheduler.stop();
    fs.rmSync(backupDir, { recursive: true, force: true });
    await scheduler.runNow();
    expect(fs.existsSync(backupDir)).toBe(false);
  });
});

describe('configuración y arranque', () => {
  it('BACKUP_DIR y BACKUP_KEEP: valores por defecto y validación', () => {
    expect(loadConfig({})).toMatchObject({ backupDir: 'data/backups', backupKeep: 14 });
    expect(loadConfig({ BACKUP_DIR: ' /srv/copias ', BACKUP_KEEP: '30' })).toMatchObject({ backupDir: '/srv/copias', backupKeep: 30 });
    for (const bad of ['0', '-1', 'x', '1.5']) {
      expect(() => loadConfig({ BACKUP_KEEP: bad })).toThrow(/BACKUP_KEEP/);
    }
  });

  it('sin usuarios registrados no hay nada que copiar', async () => {
    const db = bootstrapDatabase(dbFile).db;
    open.push(db);
    const scheduler = startBackupScheduler({ db, dir: backupDir, keep: 3, now: () => at('2026-12-13') });
    await scheduler.stop();
    expect(fs.existsSync(backupDir)).toBe(false);
  });

  it('con dataLoadError el servidor no hace copias ni toca las anteriores', async () => {
    fs.mkdirSync(backupDir, { recursive: true });
    const good = path.join(backupDir, backupFileName(new Date()));
    fs.writeFileSync(good, 'copia buena');
    fs.writeFileSync(dbFile, Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 37) % 256)));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const running = await startServer({ dbPath: dbFile, backupDir, port: 0 });
    await running.close();
    spy.mockRestore();
    expect(fs.readFileSync(good, 'utf8')).toBe('copia buena');
    expect(names()).toEqual([backupFileName(new Date())]);
  });

  it('el servidor hace una copia al arrancar y cierra limpiamente', async () => {
    newDb().close();
    const running = await startServer({ dbPath: dbFile, backupDir, port: 0 });
    await running.close();
    expect(names()).toEqual([backupFileName(new Date())]);
  });

  it('con una BD en memoria no se hacen copias', async () => {
    const running = await startServer({ dbPath: ':memory:', backupDir, port: 0 });
    await running.close();
    expect(fs.existsSync(backupDir)).toBe(false);
  });
});
