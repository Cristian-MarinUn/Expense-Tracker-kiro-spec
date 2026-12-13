// Tarea 12.13. Requirements: 7.3, 7.4, 7.5, 7.6
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorCode, errorMessage } from '@expense-tracker/shared';
import { BudgetManagerView } from '../src/components/BudgetManagerView.js';
import { FOOD, SEED, domainErrors, flush, mockApi, renderWithClient } from './helpers.js';

const BUDGETS = [
  { id: 'b-1', limit: '100.00', categoryId: SEED.id, periodType: 'month', periodStart: '2025-06-01', periodEnd: '2025-06-30' },
  { id: 'b-2', limit: '50.00', categoryId: FOOD.id, periodType: 'month', periodStart: '2025-06-01', periodEnd: '2025-06-30' },
];

function setup(routes: Parameters<typeof mockApi>[0] = {}) {
  const api = mockApi({
    'GET /api/categories': () => ({ status: 200, body: [SEED, FOOD] }),
    'GET /api/budgets': () => ({ status: 200, body: BUDGETS }),
    'GET /api/budgets/alerts': () => ({
      status: 200,
      body: [
        { budgetId: 'b-1', categoryId: SEED.id, level: 'warning', percentConsumed: 85 },
        { budgetId: 'b-2', categoryId: FOOD.id, level: 'exceeded', percentConsumed: 130, amountOver: '15.00' },
      ],
    }),
    ...routes,
  });
  renderWithClient(<BudgetManagerView />);
  return api;
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Crear presupuesto' }));

describe('BudgetManagerView', () => {
  it('alerta de advertencia con porcentaje y de límite superado con monto excedido', async () => {
    const api = setup();
    const warning = await screen.findByText(/Advertencia: 85% del presupuesto consumido\./);
    expect(warning.closest('li')?.getAttribute('data-level')).toBe('warning');
    expect(warning.closest('li')?.textContent).toContain('General (2025-06-01 a 2025-06-30)');

    const exceeded = screen.getByText(/Límite superado: se ha excedido en 15\.00 \(130% consumido\)\./);
    expect(exceeded.closest('li')?.getAttribute('data-level')).toBe('exceeded');
    expect(exceeded.closest('li')?.textContent).toContain('Comida');
    expect(Object.fromEntries(api.callsTo('GET', '/api/budgets/alerts')[0]!.query)).toEqual({ periodType: 'month' });
  });

  it('lista los presupuestos con su límite y periodo', async () => {
    setup();
    expect(await screen.findByText('General: 100.00 (Mes, 2025-06-01 a 2025-06-30)')).toBeTruthy();
  });

  it.each([
    ['0', ErrorCode.BUDGET_LIMIT_NOT_POSITIVE],
    ['-5', ErrorCode.BUDGET_LIMIT_NOT_POSITIVE],
    ['1.234', ErrorCode.AMOUNT_OUT_OF_RANGE],
  ])('límite %j: error de validación sin llamar a la API', async (limit, code) => {
    const api = setup();
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.change(screen.getByLabelText('Límite'), { target: { value: limit } });
    submit();
    expect(screen.getByRole('alert').textContent).toBe(errorMessage(code));
    expect(screen.getByLabelText('Límite').getAttribute('aria-invalid')).toBe('true');
    await flush();
    expect(api.callsTo('POST', '/api/budgets')).toHaveLength(0);
  });

  it('periodo personalizado invertido: error de rango sin llamar a la API', async () => {
    const api = setup();
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.change(screen.getByLabelText('Límite'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Tipo de periodo'), { target: { value: 'custom' } });
    fireEvent.change(screen.getByLabelText('Fecha de inicio'), { target: { value: '2025-06-10' } });
    fireEvent.change(screen.getByLabelText('Fecha de fin'), { target: { value: '2025-06-01' } });
    submit();
    expect(screen.getByRole('alert').textContent).toBe(errorMessage(ErrorCode.INVALID_DATE_RANGE));
    await flush();
    expect(api.callsTo('POST', '/api/budgets')).toHaveLength(0);
  });

  it('crea con el mes de la fecha de referencia y muestra el duplicado del servidor', async () => {
    const api = setup({
      'POST /api/budgets': () =>
        domainErrors(409, { code: ErrorCode.BUDGET_DUPLICATE, message: errorMessage(ErrorCode.BUDGET_DUPLICATE), field: 'categoryId' }),
    });
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.change(screen.getByLabelText('Límite'), { target: { value: '75' } });
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: FOOD.id } });
    submit();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(errorMessage(ErrorCode.BUDGET_DUPLICATE)));
    expect(api.callsTo('POST', '/api/budgets')[0]?.body).toEqual({
      limit: '75',
      categoryId: FOOD.id,
      periodType: 'month',
      periodStart: '2025-06-01',
      periodEnd: '2025-06-30',
    });
  });
});
