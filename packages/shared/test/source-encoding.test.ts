// Guarda contra archivos fuente que no estén en UTF-8: Vite los lee como UTF-8 y los textos con
// acentos se verían mal en la interfaz (ocurrió con seis componentes que mezclaban UTF-8 y
// Windows-1252).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));
const decoder = new TextDecoder('utf-8', { fatal: true });

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' || entry.name.startsWith('dist') ? [] : sourceFiles(full);
    return /\.(tsx?|css|html)$/.test(entry.name) ? [full] : [];
  });
}

describe('codificación de los archivos fuente', () => {
  const files = ['shared', 'server', 'client'].flatMap((pkg) =>
    ['src', 'test'].map((d) => path.join(root, pkg, d)).filter((d) => fs.existsSync(d)).flatMap(sourceFiles),
  );

  it('encuentra archivos que revisar', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  // Texto UTF-8 leído como Windows-1252 y guardado otra vez: "í" pasa a ser U+00C3 U+00AD, etc.
  const MOJIBAKE = new RegExp(['\\u00C3[', '\\u0080-', '\\u00BF]|', '\\u00E2', '\\u20AC|', '\\u00C2[', '\\u00A0-', '\\u00BF]'].join(''));

  it.each(files.map((f) => [path.relative(root, f), f]))('%s es UTF-8 válido, sin U+FFFD ni doble codificación', (_rel, file) => {
    const text = decoder.decode(fs.readFileSync(file));
    // Este archivo solo menciona los caracteres mediante escapes, así que también se comprueba.
    expect(text.includes(String.fromCharCode(0xfffd))).toBe(false);
    expect(text.match(MOJIBAKE)?.[0] ?? null).toBeNull();
  });
});
