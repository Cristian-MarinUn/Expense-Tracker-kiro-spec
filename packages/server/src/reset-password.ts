// Comando de administración: `npm run reset-password -- <correo>` (punto de entrada en
// `reset-password-main.ts`).
//
// Restablece la contraseña de una cuenta sin enviar correos (para quien olvidó la suya) y cierra
// todas sus sesiones. La contraseña nueva se pide por entrada oculta; sin terminal (TTY) se lee de
// la variable de entorno RESET_PASSWORD_NEW, que queda en el entorno del proceso: úsala solo en un
// equipo de confianza. Usa `DB_PATH` y abre la BD con la misma secuencia segura del servidor.

import fs from 'node:fs';
import { AuthService } from './auth/auth-service.js';
import { loadConfig } from './config.js';
import { BootstrapError, bootstrapDatabase } from './persistence/bootstrap.js';
import { SqliteTransactionRunner } from './persistence/sqlite/SqliteTransactionRunner.js';

export interface ResetPasswordIo {
  /** Línea oculta (sin eco) leída del terminal. */
  readHidden: (prompt: string) => Promise<string>;
  isTty: boolean;
  out: (message: string) => void;
  err: (message: string) => void;
}

/** Devuelve el código de salida: 0 correcto, 1 error de uso o de datos, 2 error de la BD. */
export async function runResetPassword(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  io: ResetPasswordIo,
): Promise<number> {
  const email = args[0]?.trim();
  if (!email || args.length > 1) {
    io.err('Uso: npm run reset-password -- <correo>');
    return 1;
  }

  let newPassword = env.RESET_PASSWORD_NEW;
  if (newPassword !== undefined && newPassword !== '') {
    io.err('Aviso: la contraseña se ha leído de RESET_PASSWORD_NEW y queda en el entorno de este proceso.');
  } else if (io.isTty) {
    newPassword = await io.readHidden('Nueva contraseña: ');
    const again = await io.readHidden('Repite la contraseña: ');
    if (newPassword !== again) {
      io.err('Las contraseñas no coinciden. No se ha cambiado nada.');
      return 1;
    }
  } else {
    io.err('No hay terminal para pedir la contraseña. Define RESET_PASSWORD_NEW o ejecuta el comando en un terminal.');
    return 1;
  }

  let config;
  try {
    config = loadConfig(env);
  } catch (error) {
    io.err(error instanceof Error ? error.message : String(error));
    return 1;
  }
  if (config.dbPath === ':memory:' || !fs.existsSync(config.dbPath)) {
    io.err(`No existe la base de datos "${config.dbPath}" (DB_PATH). No se ha cambiado nada.`);
    return 2;
  }

  let db;
  try {
    ({ db } = bootstrapDatabase(config.dbPath));
  } catch (error) {
    io.err(error instanceof BootstrapError ? error.message : `No se pudo abrir la base de datos: ${String(error)}`);
    return 2;
  }
  try {
    const auth = new AuthService({ db, transactions: new SqliteTransactionRunner(db) });
    const result = await auth.resetPassword(email, newPassword);
    if (!result.ok) {
      const codes = result.errors.map((e) => e.code).join(', ');
      io.err(`No se cambió la contraseña (${codes}). Debe tener entre 8 y 128 caracteres.`);
      return 1;
    }
    if (!result.value) {
      io.err('No existe ninguna cuenta con ese correo. No se ha cambiado nada.');
      return 1;
    }
    io.out('Contraseña cambiada y sesiones cerradas. La persona debe iniciar sesión con la nueva contraseña.');
    return 0;
  } finally {
    db.close();
  }
}

/** Lee una línea sin eco del terminal (modo raw). Admite borrar con Retroceso y Ctrl+C. */
export function readHiddenFromTty(prompt: string): Promise<string> {
  const stdin = process.stdin;
  return new Promise((resolve, reject) => {
    process.stdout.write(prompt);
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const finish = (): void => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      process.stdout.write('\n');
    };
    const onData = (chunk: string): void => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          finish();
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          finish();
          reject(new Error('Cancelado.'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') value = [...value].slice(0, -1).join('');
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}
