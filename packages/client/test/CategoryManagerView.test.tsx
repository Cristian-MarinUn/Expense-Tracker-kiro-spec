// Tarea 12.11. Requirements: 4.2, 4.4, 4.6
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorCode, errorMessage } from '@expense-tracker/shared';
import { CategoryManagerView } from '../src/components/CategoryManagerView.js';
import { FOOD, SEED, domainErrors, flush, mockApi, renderWithClient } from './helpers.js';

function setup(routes: Parameters<typeof mockApi>[0] = {}) {
  let categories = [SEED, FOOD];
  const api = mockApi({
    'GET /api/categories': () => ({ status: 200, body: categories }),
    'POST /api/categories': (c) => {
      const name = (c.body as { name: string }).name;
      if (categories.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
        return domainErrors(409, { code: ErrorCode.CATEGORY_DUPLICATE, message: errorMessage(ErrorCode.CATEGORY_DUPLICATE), field: 'name' });
      }
      const created = { id: `cat-${categories.length + 1}`, name, isSeed: false };
      categories = [...categories, created];
      return { status: 201, body: created };
    },
    ...routes,
  });
  renderWithClient(<CategoryManagerView />);
  return api;
}

const newName = () => screen.getByLabelText('Nueva categoría');
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

describe('CategoryManagerView', () => {
  it('lista las categorías y crea una nueva con el nombre recortado', async () => {
    const api = setup();
    await screen.findByRole('button', { name: 'Renombrar Comida' });
    fireEvent.change(newName(), { target: { value: '  Ocio  ' } });
    add();
    expect(await screen.findByRole('button', { name: 'Renombrar Ocio' })).toBeTruthy();
    expect(api.callsTo('POST', '/api/categories')[0]?.body).toEqual({ name: 'Ocio' });
    await waitFor(() => expect((newName() as HTMLInputElement).value).toBe(''));
  });

  it.each([[''], ['   '], ['x'.repeat(51)]])('nombre inválido %j: error sin llamar a la API', async (name) => {
    const api = setup();
    await screen.findByRole('button', { name: 'Renombrar Comida' });
    fireEvent.change(newName(), { target: { value: name } });
    add();
    expect(screen.getByRole('alert').textContent).toBe(errorMessage(ErrorCode.CATEGORY_NAME_INVALID));
    expect(newName().getAttribute('aria-invalid')).toBe('true');
    await flush();
    expect(api.callsTo('POST', '/api/categories')).toHaveLength(0);
  });

  it('duplicado: muestra el error del servidor', async () => {
    setup();
    await screen.findByRole('button', { name: 'Renombrar Comida' });
    fireEvent.change(newName(), { target: { value: 'COMIDA' } });
    add();
    expect((await screen.findByRole('alert')).textContent).toBe(errorMessage(ErrorCode.CATEGORY_DUPLICATE));
  });

  it('eliminar una categoría con gastos: pide confirmación y muestra el error en su fila', async () => {
    const api = setup({
      'DELETE /api/categories/:id': () =>
        domainErrors(409, { code: ErrorCode.CATEGORY_HAS_EXPENSES, message: errorMessage(ErrorCode.CATEGORY_HAS_EXPENSES), field: 'id' }),
    });
    await screen.findByRole('button', { name: 'Renombrar Comida' });
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Comida' }));
    const confirm = screen.getByRole('group', { name: 'Confirmar eliminación de Comida' });
    expect(api.callsTo('DELETE', '/api/categories/cat-2')).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Confirmar' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(errorMessage(ErrorCode.CATEGORY_HAS_EXPENSES));
    expect(alert.closest('li')?.textContent).toContain('Comida');
    expect(api.callsTo('DELETE', '/api/categories/cat-2')).toHaveLength(1);
  });

  it('renombrar valida el nombre y envía PUT', async () => {
    const api = setup({ 'PUT /api/categories/:id': (c) => ({ status: 200, body: { ...FOOD, ...(c.body as object) } }) });
    await screen.findByRole('button', { name: 'Renombrar Comida' });
    fireEvent.click(screen.getByRole('button', { name: 'Renombrar Comida' }));
    const input = screen.getByLabelText('Nuevo nombre de «Comida»');
    fireEvent.change(input, { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(screen.getByRole('alert').textContent).toBe(errorMessage(ErrorCode.CATEGORY_NAME_INVALID));

    fireEvent.change(input, { target: { value: 'Restaurantes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.callsTo('PUT', '/api/categories/cat-2')[0]?.body).toEqual({ name: 'Restaurantes' }));
  });
});
