import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/auth/password.js';

describe('contraseñas (scrypt)', () => {
  it('verifica la contraseña correcta y rechaza otras', async () => {
    const hash = await hashPassword('una-clave-larga');
    expect(await verifyPassword('una-clave-larga', hash)).toBe(true);
    expect(await verifyPassword('una-clave-larga ', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('usa sal distinta en cada hash y no contiene la contraseña', async () => {
    const [a, b] = [await hashPassword('misma-clave-1'), await hashPassword('misma-clave-1')];
    expect(a).not.toBe(b);
    expect(a).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(a).not.toContain('misma-clave-1');
  });

  it('trata igual las formas Unicode equivalentes (NFC y NFD)', async () => {
    const hash = await hashPassword('contraseña-larga'.normalize('NFC'));
    expect(await verifyPassword('contraseña-larga'.normalize('NFD'), hash)).toBe(true);
  });

  it.each(['!', '', 'scrypt$x$y', 'bcrypt$1$2$3$4$5', 'scrypt$0$8$1$AAAA$AAAA', 'scrypt$16384$8$1$AAAA$'])(
    'un hash no válido (%j) nunca coincide',
    async (stored) => {
      expect(await verifyPassword('cualquier-cosa', stored)).toBe(false);
    },
  );
});
