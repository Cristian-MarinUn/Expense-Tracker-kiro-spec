// Servir el cliente compilado desde Express, con fallback a index.html.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { createTestApp } from '../helpers/app.js';

let dir: string;
let t: Awaited<ReturnType<typeof createTestApp>>;
const INDEX = '<!doctype html><title>Seguidor</title><div id="root"></div>';

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expense-tracker-web-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'index.html'), INDEX);
  fs.writeFileSync(path.join(dir, 'assets', 'app-123.js'), 'console.log("app");');
  t = await createTestApp({ clientDir: dir });
});
afterEach(() => {
  t.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('cliente compilado', () => {
  it('GET / devuelve index.html', async () => {
    const res = await request(t.rawApp).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toBe(INDEX);
  });

  it('sirve los archivos estáticos', async () => {
    const res = await request(t.rawApp).get('/assets/app-123.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect(res.text).toBe('console.log("app");');
  });

  it.each(['/gastos', '/resumen/2025/06', '/cualquier/ruta/del/cliente'])('%s cae en index.html (fallback de la SPA)', async (url) => {
    const res = await request(t.rawApp).get(url);
    expect(res.status).toBe(200);
    expect(res.text).toBe(INDEX);
  });

  it('un archivo con extensión que no existe es un 404 real, no index.html', async () => {
    const res = await request(t.rawApp).get('/assets/viejo.js');
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('Seguidor');
  });

  it('solo hay fallback para GET', async () => {
    expect((await request(t.rawApp).post('/gastos').send({})).status).toBe(404);
  });

  it('una ruta /api inexistente da 404 JSON (con sesión), no index.html', async () => {
    const res = await request(t.app).get('/api/no-existe');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body.errors.map((e: { code: string }) => e.code)).toEqual([ErrorCode.ROUTE_NOT_FOUND]);
    const post = await request(t.app).post('/api/no-existe').send({});
    expect(post.status).toBe(404);
    expect(post.body.errors[0].code).toBe(ErrorCode.ROUTE_NOT_FOUND);
  });

  it('sin sesión /api/no-existe sigue dando 401 JSON', async () => {
    const res = await request(t.rawApp).get('/api/no-existe');
    expect(res.status).toBe(401);
    expect(res.body.errors[0].code).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it('la API sigue funcionando junto al cliente', async () => {
    expect((await request(t.app).get('/api/expenses')).status).toBe(200);
    expect((await request(t.rawApp).get('/api/status')).body).toEqual({ dataLoadError: null });
  });
});

describe('sin cliente compilado', () => {
  it('sin clientDir solo se sirve la API (GET / → 404)', async () => {
    const api = await createTestApp();
    try {
      expect((await request(api.rawApp).get('/')).status).toBe(404);
      expect((await request(api.app).get('/api/no-existe')).body.errors[0].code).toBe(ErrorCode.ROUTE_NOT_FOUND);
    } finally {
      api.close();
    }
  });

  it('una carpeta sin index.html se ignora', async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'expense-tracker-empty-'));
    const api = await createTestApp({ clientDir: empty });
    try {
      expect((await request(api.rawApp).get('/')).status).toBe(404);
    } finally {
      api.close();
      fs.rmSync(empty, { recursive: true, force: true });
    }
  });
});
