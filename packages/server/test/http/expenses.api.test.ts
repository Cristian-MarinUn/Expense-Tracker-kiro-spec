// Endpoints de gastos (tarea 10.7).
// Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.3, 2.4, 3.4, 3.5, 5.1, 5.4, 5.6, 5.7
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErrorCode } from '@expense-tracker/shared';
import { TODAY } from '../helpers/services.js';
import { createTestApp } from '../helpers/app.js';

let t: Awaited<ReturnType<typeof createTestApp>>;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(() => t.close());

const codes = (body: { errors: { code: string }[] }) => body.errors.map((e) => e.code);
const valid = () => ({ amount: '12.50', categoryId: t.seedId, date: TODAY, description: 'Café' });

describe('POST /api/expenses', () => {
  it('201 con id y montos como string de dos decimales', async () => {
    const res = await request(t.app).post('/api/expenses').send({ ...valid(), amount: '12.5' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      amount: '12.50',
      categoryId: t.seedId,
      date: TODAY,
      description: 'Café',
      createdAt: expect.any(String),
    });
    const read = await request(t.app).get(`/api/expenses/${res.body.id}`);
    expect(read.body).toEqual(res.body);
  });

  it('descripción ausente o null → ""', async () => {
    const noDescription: Partial<ReturnType<typeof valid>> = valid();
    delete noDescription.description;
    expect((await request(t.app).post('/api/expenses').send(noDescription)).body.description).toBe('');
    expect((await request(t.app).post('/api/expenses').send({ ...valid(), description: null })).body.description).toBe('');
  });

  it.each([
    [{ amount: '0' }, ErrorCode.AMOUNT_NOT_POSITIVE],
    [{ amount: '-5' }, ErrorCode.AMOUNT_NOT_POSITIVE],
    [{ amount: '1.234' }, ErrorCode.AMOUNT_OUT_OF_RANGE],
    [{ amount: '1000000000.00' }, ErrorCode.AMOUNT_OUT_OF_RANGE],
    [{ amount: 12.5 }, ErrorCode.AMOUNT_NOT_TEXT],
    [{ date: '2025-02-30' }, ErrorCode.INVALID_DATE],
    [{ date: '2099-01-01' }, ErrorCode.DATE_IN_FUTURE],
    [{ categoryId: 'nope' }, ErrorCode.CATEGORY_NOT_FOUND],
    [{ description: 'x'.repeat(501) }, ErrorCode.DESCRIPTION_TOO_LONG],
    [{ description: 5 }, ErrorCode.DESCRIPTION_NOT_TEXT],
  ])('400 por cada regla: %j → %s', async (patch, code) => {
    const res = await request(t.app).post('/api/expenses').send({ ...valid(), ...patch });
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual([code]);
    expect((await request(t.app).get('/api/expenses')).body).toEqual([]);
  });

  it('acumula todos los errores de reglas en una sola respuesta', async () => {
    const res = await request(t.app)
      .post('/api/expenses')
      .send({ amount: '-1', categoryId: 'nope', date: '2099-01-01', description: 'x'.repeat(501) });
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual([
      ErrorCode.AMOUNT_NOT_POSITIVE,
      ErrorCode.DATE_IN_FUTURE,
      ErrorCode.DESCRIPTION_TOO_LONG,
      ErrorCode.CATEGORY_NOT_FOUND,
    ]);
  });

  it('un monto negativo se reporta junto con los campos ausentes (tipo + regla en una respuesta)', async () => {
    const res = await request(t.app).post('/api/expenses').send({ amount: '-5' });
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual([
      ErrorCode.CATEGORY_ID_NOT_TEXT,
      ErrorCode.DATE_NOT_TEXT,
      ErrorCode.AMOUNT_NOT_POSITIVE,
    ]);
    expect(res.body.errors.at(-1).field).toBe('amount');
  });

  it('acumula errores de tipo y de reglas de campos distintos', async () => {
    const res = await request(t.app)
      .post('/api/expenses')
      .send({ amount: 12, categoryId: 'nope', date: '2099-01-01', description: 'x'.repeat(501) });
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual([
      ErrorCode.AMOUNT_NOT_TEXT,
      ErrorCode.DATE_IN_FUTURE,
      ErrorCode.DESCRIPTION_TOO_LONG,
      ErrorCode.CATEGORY_NOT_FOUND,
    ]);
  });

  it('una descripción que no es texto no oculta los demás errores', async () => {
    const res = await request(t.app).post('/api/expenses').send({ amount: '0', categoryId: t.seedId, date: 'ayer', description: 5 });
    expect(codes(res.body)).toEqual([ErrorCode.DESCRIPTION_NOT_TEXT, ErrorCode.AMOUNT_NOT_POSITIVE, ErrorCode.INVALID_DATE]);
  });

  it('un cuerpo vacío sigue dando solo los errores de tipo de los obligatorios', async () => {
    const res = await request(t.app).post('/api/expenses').send({});
    expect(codes(res.body)).toEqual([ErrorCode.AMOUNT_NOT_TEXT, ErrorCode.CATEGORY_ID_NOT_TEXT, ErrorCode.DATE_NOT_TEXT]);
  });

  it('los campos ausentes no inventan errores de regla (categoría y fecha válidas, falta el monto)', async () => {
    const res = await request(t.app).post('/api/expenses').send({ categoryId: t.seedId, date: TODAY });
    expect(codes(res.body)).toEqual([ErrorCode.AMOUNT_NOT_TEXT]);
  });

  it('JSON malformado → 400 INVALID_JSON', async () => {
    const res = await request(t.app).post('/api/expenses').set('Content-Type', 'application/json').send('{"amount": ');
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual([ErrorCode.INVALID_JSON]);
  });

  it('cuerpo mayor de 100 kB → 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await request(t.app)
      .post('/api/expenses')
      .send({ amount: '1', categoryId: t.seedId, date: TODAY, description: 'x'.repeat(200_000) });
    expect(res.status).toBe(413);
    expect(codes(res.body)).toEqual([ErrorCode.PAYLOAD_TOO_LARGE]);
  });
});

describe('PUT /api/expenses/:id', () => {
  it('200 conserva id y createdAt', async () => {
    const created = (await request(t.app).post('/api/expenses').send(valid())).body;
    const res = await request(t.app).put(`/api/expenses/${created.id}`).send({ ...valid(), amount: '99', description: 'Otro' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...created, amount: '99.00', description: 'Otro' });
  });

  it('400 con todos los errores y sin cambios', async () => {
    const created = (await request(t.app).post('/api/expenses').send(valid())).body;
    const res = await request(t.app).put(`/api/expenses/${created.id}`).send({ ...valid(), amount: '0', date: 'x' });
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual([ErrorCode.AMOUNT_NOT_POSITIVE, ErrorCode.INVALID_DATE]);
    expect((await request(t.app).get(`/api/expenses/${created.id}`)).body).toEqual(created);
  });

  it('400 acumula errores de tipo y de regla y no modifica el gasto', async () => {
    const created = (await request(t.app).post('/api/expenses').send(valid())).body;
    const res = await request(t.app).put(`/api/expenses/${created.id}`).send({ amount: '-1', date: 7 });
    expect(res.status).toBe(400);
    expect(codes(res.body)).toEqual([ErrorCode.CATEGORY_ID_NOT_TEXT, ErrorCode.DATE_NOT_TEXT, ErrorCode.AMOUNT_NOT_POSITIVE]);
    expect((await request(t.app).get(`/api/expenses/${created.id}`)).body).toEqual(created);
  });

  it('404 si no existe, también con un cuerpo con tipos inválidos', async () => {
    for (const body of [valid(), {}]) {
      const res = await request(t.app).put('/api/expenses/nope').send(body);
      expect(res.status).toBe(404);
      expect(codes(res.body)).toEqual([ErrorCode.EXPENSE_NOT_FOUND]);
    }
  });
});

describe('DELETE /api/expenses/:id', () => {
  it('204 y luego 404', async () => {
    const created = (await request(t.app).post('/api/expenses').send(valid())).body;
    expect((await request(t.app).delete(`/api/expenses/${created.id}`)).status).toBe(204);
    expect((await request(t.app).get(`/api/expenses/${created.id}`)).status).toBe(404);
    const again = await request(t.app).delete(`/api/expenses/${created.id}`);
    expect(again.status).toBe(404);
    expect(codes(again.body)).toEqual([ErrorCode.EXPENSE_NOT_FOUND]);
  });
});

describe('GET /api/expenses', () => {
  async function seed() {
    const other = (await request(t.app).post('/api/categories').send({ name: 'Transporte' })).body.id as string;
    const add = (amount: string, categoryId: string, date: string, description: string) =>
      request(t.app).post('/api/expenses').send({ amount, categoryId, date, description });
    await add('1', t.seedId, '2025-01-10', 'Café con leche');
    await add('2', other, '2025-03-01', 'Taxi');
    await add('3', t.seedId, '2025-02-15', 'CAFETERÍA');
    await add('4', t.seedId, '2025-03-01', 'Almuerzo');
    return other;
  }

  it('orden por fecha desc y, en empate, el más reciente primero', async () => {
    await seed();
    const res = await request(t.app).get('/api/expenses');
    expect(res.status).toBe(200);
    expect(res.body.map((e: { amount: string }) => e.amount)).toEqual(['4.00', '2.00', '3.00', '1.00']);
  });

  it('filtros combinados (categoría + rango + búsqueda)', async () => {
    await seed();
    const res = await request(t.app)
      .get('/api/expenses')
      .query({ categoryId: t.seedId, dateFrom: '2025-01-10', dateTo: '2025-02-15', search: 'cafe' });
    expect(res.body.map((e: { description: string }) => e.description)).toEqual(['CAFETERÍA', 'Café con leche']);
  });

  it('[] sin coincidencias', async () => {
    await seed();
    const res = await request(t.app).get('/api/expenses').query({ search: 'zzz' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('400 con rango invertido, búsqueda demasiado larga o parámetros repetidos', async () => {
    const inverted = await request(t.app).get('/api/expenses').query({ dateFrom: '2025-02-02', dateTo: '2025-02-01' });
    expect(inverted.status).toBe(400);
    expect(codes(inverted.body)).toEqual([ErrorCode.INVALID_DATE_RANGE]);
    const long = await request(t.app).get('/api/expenses').query({ search: 'a'.repeat(101) });
    expect(codes(long.body)).toEqual([ErrorCode.SEARCH_TEXT_INVALID]);
    const repeated = await request(t.app).get('/api/expenses?search=a&search=b');
    expect(codes(repeated.body)).toEqual([ErrorCode.SEARCH_TEXT_NOT_TEXT]);
  });
});

describe('GET /api/expenses paginado', () => {
  async function addMany(n: number) {
    for (let i = 0; i < n; i++) {
      await request(t.app).post('/api/expenses').send({ amount: String(i + 1), categoryId: t.seedId, date: TODAY, description: `g${i}` });
    }
  }

  it('limit y X-Next-Cursor: las páginas encadenadas cubren todo sin repetir', async () => {
    await addMany(5);
    const p1 = await request(t.app).get('/api/expenses').query({ limit: 2 });
    expect(p1.status).toBe(200);
    expect(p1.body).toHaveLength(2);
    const c1 = p1.headers['x-next-cursor'];
    expect(c1).toBeTruthy();
    const p2 = await request(t.app).get('/api/expenses').query({ limit: 2, cursor: c1 });
    const p3 = await request(t.app).get('/api/expenses').query({ limit: 2, cursor: p2.headers['x-next-cursor'] });
    expect(p3.body).toHaveLength(1);
    expect(p3.headers['x-next-cursor']).toBeUndefined();
    const all = (await request(t.app).get('/api/expenses')).body.map((e: { id: string }) => e.id);
    expect([...p1.body, ...p2.body, ...p3.body].map((e: { id: string }) => e.id)).toEqual(all);
  });

  it('sin parámetros devuelve el array completo (hasta 200) y sin cabecera de cursor', async () => {
    await addMany(3);
    const res = await request(t.app).get('/api/expenses');
    expect(res.body).toHaveLength(3);
    expect(res.headers['x-next-cursor']).toBeUndefined();
  });

  it('limit o cursor inválidos → 400 INVALID_PAGE_REQUEST', async () => {
    for (const query of [{ limit: '0' }, { limit: '501' }, { limit: 'abc' }, { limit: '-3' }, { limit: '1.5' }, { cursor: 'basura' }]) {
      const res = await request(t.app).get('/api/expenses').query(query);
      expect(res.status).toBe(400);
      expect(codes(res.body)).toEqual([ErrorCode.INVALID_PAGE_REQUEST]);
    }
    const repeated = await request(t.app).get('/api/expenses?limit=1&limit=2');
    expect(codes(repeated.body)).toEqual([ErrorCode.INVALID_PAGE_REQUEST]);
  });

  it('los resúmenes no dependen de la página', async () => {
    await addMany(4);
    const total = (await request(t.app).get('/api/summary/total').query({ periodType: 'month', referenceDate: TODAY })).body;
    await request(t.app).get('/api/expenses').query({ limit: 1 });
    const again = (await request(t.app).get('/api/summary/total').query({ periodType: 'month', referenceDate: TODAY })).body;
    expect(again).toEqual(total);
  });
});
