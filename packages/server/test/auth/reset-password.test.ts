// Comando de administración reset-password: cambia la contraseña y cierra las sesiones.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../../src/auth/auth-service.js';
import { bootstrapDatabase } from '../../src/persistence/bootstrap.js';
import { SqliteTransactionRunner } from '../../src/persistence/sqlite/index.js';
import { runResetPassword, type ResetPasswordIo } from '../../src/reset-password.js';

let dir: string;
let dbPath: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expense-tracker-reset-'));
  dbPath = path.join(dir, 'expenses.db');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function makeIo(opts: { tty?: boolean; typed?: string[] } = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const typed = [...(opts.typed ?? [])];
  const io: ResetPasswordIo = {
    readHidden: async () => typed.shift() ?? '',
    isTty: opts.tty ?? false,
    out: (m) => out.push(m),
    err: (m) => err.push(m),
  };
  return { io, out, err };
}

/** Crea la BD con un usuario con sesión abierta y devuelve su token. */
async function seedUser(email = 'ana@example.com', password = 'clave-vieja-1') {
  const { db } = bootstrapDatabase(dbPath);
  const auth = new AuthService({ db, transactions: new SqliteTransactionRunner(db) });
  const registered = await auth.register(email, password);
  if (!registered.ok) throw new Error('no se pudo registrar');
  const second = await auth.login(email, password);
  if (!second.ok) throw new Error('no se pudo iniciar sesión');
  db.close();
  return { tokens: [registered.value.session.token, second.value.session.token] };
}

async function open() {
  const { db } = bootstrapDatabase(dbPath);
  return { db, auth: new AuthService({ db, transactions: new SqliteTransactionRunner(db) }) };
}

const env = (extra: Record<string, string> = {}) => ({ DB_PATH: dbPath, ...extra });

describe('runResetPassword', () => {
  it('cambia la contraseña, cierra todas las sesiones y avisa de que RESET_PASSWORD_NEW queda en el entorno', async () => {
    const { tokens } = await seedUser();
    const { io, out, err } = makeIo();
    const code = await runResetPassword(['ANA@example.com '], env({ RESET_PASSWORD_NEW: 'clave-nueva-2' }), io);
    expect(code).toBe(0);
    expect(out.join('\n')).toContain('Contraseña cambiada');
    expect(err.join('\n')).toContain('RESET_PASSWORD_NEW');

    const { db, auth } = await open();
    try {
      for (const token of tokens) expect(auth.authenticate(token)).toBeNull();
      expect((await auth.login('ana@example.com', 'clave-vieja-1')).ok).toBe(false);
      expect((await auth.login('ana@example.com', 'clave-nueva-2')).ok).toBe(true);
    } finally {
      db.close();
    }
  });

  it('no toca las sesiones ni la contraseña de otros usuarios', async () => {
    await seedUser();
    const { db: db1, auth: auth1 } = await open();
    const other = await auth1.register('bea@example.com', 'clave-de-bea-1');
    db1.close();
    if (!other.ok) throw new Error('registro');
    await runResetPassword(['ana@example.com'], env({ RESET_PASSWORD_NEW: 'clave-nueva-2' }), makeIo().io);
    const { db, auth } = await open();
    try {
      expect(auth.authenticate(other.value.session.token)?.email).toBe('bea@example.com');
      expect((await auth.login('bea@example.com', 'clave-de-bea-1')).ok).toBe(true);
    } finally {
      db.close();
    }
  });

  it('pide la contraseña dos veces por entrada oculta cuando hay terminal', async () => {
    await seedUser();
    const { io, out } = makeIo({ tty: true, typed: ['clave-nueva-2', 'clave-nueva-2'] });
    expect(await runResetPassword(['ana@example.com'], env(), io)).toBe(0);
    expect(out.join('\n')).toContain('Contraseña cambiada');
  });

  it('si las dos contraseñas no coinciden no cambia nada', async () => {
    await seedUser();
    const { io, err } = makeIo({ tty: true, typed: ['clave-nueva-2', 'otra-distinta-3'] });
    expect(await runResetPassword(['ana@example.com'], env(), io)).toBe(1);
    expect(err.join('\n')).toContain('no coinciden');
    const { db, auth } = await open();
    expect((await auth.login('ana@example.com', 'clave-vieja-1')).ok).toBe(true);
    db.close();
  });

  it('una contraseña que no cumple las reglas del registro se rechaza y no cambia nada', async () => {
    const { tokens } = await seedUser();
    const { io, err } = makeIo();
    expect(await runResetPassword(['ana@example.com'], env({ RESET_PASSWORD_NEW: 'corta' }), io)).toBe(1);
    expect(err.join('\n')).toContain('PASSWORD_INVALID');
    const { db, auth } = await open();
    expect(auth.authenticate(tokens[0]!)).not.toBeNull();
    db.close();
  });

  it('un correo inexistente da un aviso sin más detalles y no cambia nada', async () => {
    await seedUser();
    const { io, err, out } = makeIo();
    expect(await runResetPassword(['nadie@example.com'], env({ RESET_PASSWORD_NEW: 'clave-nueva-2' }), io)).toBe(1);
    expect(err.join('\n')).toContain('No existe ninguna cuenta con ese correo');
    expect(out).toEqual([]);
  });

  it('sin terminal ni RESET_PASSWORD_NEW no hace nada', async () => {
    await seedUser();
    const { io, err } = makeIo();
    expect(await runResetPassword(['ana@example.com'], env(), io)).toBe(1);
    expect(err.join('\n')).toContain('RESET_PASSWORD_NEW');
  });

  it('sin correo muestra el uso', async () => {
    const { io, err } = makeIo();
    expect(await runResetPassword([], env(), io)).toBe(1);
    expect(err.join('\n')).toContain('Uso:');
  });

  it('si no existe la BD no la crea', async () => {
    const { io, err } = makeIo();
    expect(await runResetPassword(['ana@example.com'], env({ RESET_PASSWORD_NEW: 'clave-nueva-2' }), io)).toBe(2);
    expect(err.join('\n')).toContain('No existe la base de datos');
    expect(fs.existsSync(dbPath)).toBe(false);
  });

  it('con una BD de versión futura aborta con el mensaje del arranque y no la mueve', async () => {
    await seedUser();
    const { db } = bootstrapDatabase(dbPath);
    db.pragma('user_version = 99');
    db.close();
    const { io, err } = makeIo();
    expect(await runResetPassword(['ana@example.com'], env({ RESET_PASSWORD_NEW: 'clave-nueva-2' }), io)).toBe(2);
    expect(err.join('\n')).toContain('no se ha movido ni borrado');
    expect(fs.readdirSync(dir).some((f) => f.includes('.corrupt-'))).toBe(false);
  });
});
