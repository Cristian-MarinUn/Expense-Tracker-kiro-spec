// Arranque de la BD: solo un archivo ilegible o con quick_check fallido va a cuarentena;
// cualquier otro fallo aborta el arranque y deja el archivo intacto.
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BootstrapError, bootstrapDatabase } from '../../src/persistence/bootstrap.js';
import { SCHEMA_VERSION } from '../../src/persistence/schema.js';

let dir: string;
let file: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expense-tracker-boot-'));
  file = path.join(dir, 'expenses.db');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

/** Crea una BD actual con un usuario y la cierra. */
function createCurrent(): void {
  const { db } = bootstrapDatabase(file);
  db.prepare("INSERT INTO users VALUES ('u1', 'a@example.com', 'x', 't')").run();
  db.close();
}
const files = () => fs.readdirSync(dir).sort();

/** El archivo sigue en su sitio, sin cuarentena, y conserva su usuario. */
function expectDataIntact(): void {
  expect(files().some((f) => f.includes('.corrupt-'))).toBe(false);
  const check = new Database(file, { readonly: true });
  expect(check.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 });
  check.close();
}

describe('arranque con una BD existente', () => {
  it('una BD válida se abre sin error ni cuarentena', () => {
    createCurrent();
    const { db, dataLoadError } = bootstrapDatabase(file);
    expect(dataLoadError).toBeUndefined();
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 });
    db.close();
  });

  it('un archivo que no es SQLite sigue yendo a cuarentena y arranca con una BD nueva', () => {
    fs.writeFileSync(file, Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 37) % 256)));
    const { db, dataLoadError, corruptBackupPath } = bootstrapDatabase(file);
    expect(dataLoadError?.code).toBe('DATA_LOAD_FAILED');
    expect(fs.existsSync(corruptBackupPath!)).toBe(true);
    db.close();
  });

  it('una versión futura de user_version aborta y no mueve ni modifica el archivo', () => {
    createCurrent();
    const raw = new Database(file);
    raw.pragma('journal_mode = DELETE');
    raw.pragma(`user_version = ${SCHEMA_VERSION + 5}`);
    raw.close();
    try {
      bootstrapDatabase(file);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(BootstrapError);
      expect((err as Error).message).toContain('no reconocido');
    }
    expectDataIntact();
  });

  it('faltan tablas esperadas: aborta, no es corrupción', () => {
    createCurrent();
    const raw = new Database(file);
    raw.pragma('journal_mode = DELETE');
    raw.exec('DROP TABLE budgets');
    raw.close();
    expect(() => bootstrapDatabase(file)).toThrow(BootstrapError);
    expectDataIntact();
  });

  it('una migración que lanza aborta, hace rollback y no mueve el archivo', () => {
    createCurrent();
    const raw = new Database(file);
    raw.pragma('journal_mode = DELETE');
    raw.pragma(`user_version = ${SCHEMA_VERSION - 1}`);
    raw.close();
    const boom = () => {
      throw new Error('bug en la migración');
    };
    expect(() =>
      bootstrapDatabase(file, { migrations: { [SCHEMA_VERSION]: boom } }),
    ).toThrow(BootstrapError);
    expect(files().some((f) => f.includes('.corrupt-'))).toBe(false);
    const check = new Database(file, { readonly: true });
    expect(check.pragma('user_version', { simple: true })).toBe(SCHEMA_VERSION - 1);
    expect(check.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 });
    check.close();
  });

  it('si falla la copia previa a la migración, aborta sin migrar ni mover el archivo', () => {
    createCurrent();
    const raw = new Database(file);
    raw.pragma('journal_mode = DELETE');
    raw.pragma(`user_version = ${SCHEMA_VERSION - 1}`);
    raw.close();
    // Un directorio con el nombre de la copia hace fallar `copyFileSync`.
    fs.mkdirSync(`${file}.pre-migracion-v${SCHEMA_VERSION - 1}`);
    const migrate = vi.fn();
    expect(() =>
      bootstrapDatabase(file, { migrations: { [SCHEMA_VERSION]: migrate } }),
    ).toThrow(BootstrapError);
    expect(migrate).not.toHaveBeenCalled();
    expectDataIntact();
  });

  it('el mensaje de aborto está en español y dice que el archivo no se movió', () => {
    createCurrent();
    const raw = new Database(file);
    raw.pragma('journal_mode = DELETE');
    raw.pragma('user_version = 99');
    raw.close();
    expect(() => bootstrapDatabase(file)).toThrow(/no se ha movido ni borrado/);
  });
});
