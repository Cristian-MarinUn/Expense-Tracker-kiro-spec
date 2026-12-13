// Tarea 12.3. Requirements: 1.4, 1.5, 1.6, 1.8, 1.9, 2.4
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorCode, errorMessage } from '@expense-tracker/shared';
import { ExpenseForm } from '../src/components/ExpenseForm.js';
import { FOOD, SEED, TODAY, domainErrors, expenseDto, flush, mockApi, renderWithClient } from './helpers.js';

const msg = errorMessage;

function setup(routes: Parameters<typeof mockApi>[0] = {}, props: Parameters<typeof ExpenseForm>[0] = {}) {
  const api = mockApi({ 'GET /api/categories': () => ({ status: 200, body: [SEED, FOOD] }), ...routes });
  const view = renderWithClient(<ExpenseForm {...props} />);
  return { api, ...view };
}

const amount = () => screen.getByLabelText('Monto');
const date = () => screen.getByLabelText('Fecha');
const category = () => screen.getByLabelText('Categoría');
const description = () => screen.getByLabelText('Descripción (opcional)');
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Agregar gasto' }));

async function fillValid() {
  await screen.findByRole('option', { name: 'Comida' });
  fireEvent.change(amount(), { target: { value: '12.5' } });
  fireEvent.change(category(), { target: { value: FOOD.id } });
}

describe('ExpenseForm', () => {
  it('muestra los errores de cada campo mientras se escribe', async () => {
    setup();
    expect(screen.queryAllByRole('alert')).toHaveLength(0);

    fireEvent.change(amount(), { target: { value: '0' } });
    expect(await screen.findByText(msg(ErrorCode.AMOUNT_NOT_POSITIVE))).toBeTruthy();
    expect(amount().getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(amount(), { target: { value: '1.234' } });
    expect(screen.getByText(msg(ErrorCode.AMOUNT_OUT_OF_RANGE))).toBeTruthy();
    expect(screen.queryByText(msg(ErrorCode.AMOUNT_NOT_POSITIVE))).toBeNull();

    fireEvent.change(date(), { target: { value: '2025-06-16' } });
    expect(screen.getByText(msg(ErrorCode.DATE_IN_FUTURE))).toBeTruthy();

    fireEvent.change(description(), { target: { value: 'x'.repeat(501) } });
    expect(screen.getByText(msg(ErrorCode.DESCRIPTION_TOO_LONG))).toBeTruthy();

    fireEvent.change(amount(), { target: { value: '5' } });
    expect(screen.queryByText(msg(ErrorCode.AMOUNT_OUT_OF_RANGE))).toBeNull();
    expect(amount().getAttribute('aria-invalid')).toBe('false');
  });

  it('al enviar vacío muestra los errores de los campos obligatorios y no llama a la API', async () => {
    const { api } = setup();
    await screen.findByRole('option', { name: 'Comida' });
    submit();
    expect(screen.getByText(msg(ErrorCode.AMOUNT_OUT_OF_RANGE))).toBeTruthy();
    expect(screen.getByText(msg(ErrorCode.CATEGORY_NOT_FOUND))).toBeTruthy();
    await flush();
    expect(api.callsTo('POST', '/api/expenses')).toHaveLength(0);
  });

  it('envía sin descripción (como "") con la fecha de hoy y el monto como texto', async () => {
    const onSaved = vi.fn();
    const { api } = setup(
      { 'POST /api/expenses': (c) => ({ status: 201, body: expenseDto({ ...(c.body as object), description: '' }) }) },
      { onSaved },
    );
    await fillValid();
    submit();
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(api.callsTo('POST', '/api/expenses')[0]?.body).toEqual({
      amount: '12.5',
      categoryId: FOOD.id,
      date: TODAY,
      description: '',
    });
    expect(onSaved.mock.calls[0]?.[0]).toMatchObject({ amount: 1250, description: '' });
  });

  it('muestra los errores del servidor junto a su campo y los generales aparte', async () => {
    setup({
      'POST /api/expenses': () =>
        domainErrors(
          400,
          { code: ErrorCode.CATEGORY_NOT_FOUND, message: msg(ErrorCode.CATEGORY_NOT_FOUND), field: 'categoryId' },
          { code: 'OTRO', message: 'Error sin campo' },
        ),
    });
    await fillValid();
    submit();
    const fieldError = await screen.findByText(msg(ErrorCode.CATEGORY_NOT_FOUND));
    // El id es único por formulario (puede haber varios a la vez); lo importante es que el campo lo referencie.
    const alertId = fieldError.closest('[role="alert"]')?.id ?? '';
    expect(alertId).toMatch(/-categoryId-error$/);
    expect(category().getAttribute('aria-describedby')).toBe(alertId);
    expect(screen.getByText('Error sin campo')).toBeTruthy();

    // Al cambiar el campo, su error del servidor desaparece.
    fireEvent.change(category(), { target: { value: SEED.id } });
    expect(screen.queryByText(msg(ErrorCode.CATEGORY_NOT_FOUND))).toBeNull();
  });

  it('muestra el mensaje de error de red', async () => {
    setup();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/api/categories')) {
        return new Response(JSON.stringify([SEED, FOOD]), { status: 200 });
      }
      throw new TypeError('Failed to fetch');
    }));
    await fillValid();
    submit();
    expect(await screen.findByText(/No se pudo conectar con el servidor/)).toBeTruthy();
  });

  it('en edición precarga los datos y envía PUT', async () => {
    const existing = { id: 'e-9', amount: 1250, categoryId: SEED.id, date: '2025-06-10', description: 'Café', createdAt: 't' };
    const onSaved = vi.fn();
    const { api } = setup(
      { 'PUT /api/expenses/:id': (c) => ({ status: 200, body: expenseDto({ ...(c.body as object), id: 'e-9' }) }) },
      { expense: existing, onSaved },
    );
    expect((amount() as HTMLInputElement).value).toBe('12.50');
    expect((description() as HTMLTextAreaElement).value).toBe('Café');
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.change(amount(), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.callsTo('PUT', '/api/expenses/e-9')[0]?.body).toMatchObject({ amount: '20', description: 'Café' });
  });
});
