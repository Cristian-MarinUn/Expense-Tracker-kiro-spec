// Ejecutable: `node dist/reset-password-main.js <correo>`. Ver `reset-password.ts`.

import { readHiddenFromTty, runResetPassword } from './reset-password.js';

try {
  const code = await runResetPassword(process.argv.slice(2), process.env, {
    readHidden: readHiddenFromTty,
    isTty: Boolean(process.stdin.isTTY),
    out: (message) => console.log(message),
    err: (message) => console.error(message),
  });
  process.exit(code);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
