// Tarea 12.7. Requirements: 5.1, 5.4, 5.7
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorCode, errorMessage } from '@expense-tracker/shared';
import { NO_MATCHES_MESSAGE, ExpenseListView } from '../src/components/ExpenseListView.js';
import { FOOD, SEED, expenseDto, mockApi, renderWithClient } from './helpers.js';

const EXPENSES = [
  expenseDto({ id: 'e-2', amount: '30.00', categoryId: FOOD.id, date: '2025-06-12', description: 'Cena' }),
  expenseDto({ id: 'e-1', amount: '12.50', date: '2025-06-10', description: 'Café' }),
];

function setup() {
  const api = mockApi({
    'GET /api/categories': () => ({ status: 200, body: [SEED, FOOD] }),
    'GET /api/expenses': (c) => {
      const search = c.query.get('search');
      return { status: 200, body: search ? EXPENSES.filter((e) => e.description.toLowerCase().includes(search)) : EXPENSES };
    },
  });
  renderWithClient(<ExpenseListView />);
  return api;
}

const rows = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').slice(0, 4).map((c) => c.textContent));

describe('ExpenseListView', () => {
  it('muestra los gastos en el orden de la API con el nombre de la categoría', async () => {
    setup();
    await screen.findByText('Cena');
    await screen.findByRole('cell', { name: 'Comida' });
    expect(rows()).toEqual([
      ['2025-06-12', 'Comida', 'Cena', '30.00'],
      ['2025-06-10', 'General', 'Café', '12.50'],
    ]);
  });

  it('respuesta [] → mensaje de sin coincidencias y los filtros se conservan', async () => {
    const api = setup();
    await screen.findByText('Cena');
    const search = screen.getByLabelText('Buscar en la descripción');
    fireEvent.change(search, { target: { value: 'zzz' } });

    expect((await screen.findByRole('status')).textContent).toBe(NO_MATCHES_MESSAGE);
    expect((search as HTMLInputElement).value).toBe('zzz');
    expect(api.calls.some((c) => c.path === '/api/expenses' && c.query.get('search') === 'zzz')).toBe(true);
  });

  it('rango de fechas invertido → muestra el error, conserva el listado y no consulta la API', async () => {
    const api = setup();
    await screen.findByText('Cena');
    const before = api.callsTo('GET', '/api/expenses').length;

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2025-06-12' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2025-06-01' } });

    expect((await screen.findByRole('alert')).textContent).toBe(errorMessage(ErrorCode.INVALID_DATE_RANGE));
    expect(screen.getByText('Cena')).toBeTruthy();
    expect(screen.getByText('Café')).toBeTruthy();
    // Solo se consultó el rango válido intermedio (desde 2025-06-12), nunca el invertido.
    const invalid = api.callsTo('GET', '/api/expenses').slice(before).filter((c) => c.query.get('dateTo') === '2025-06-01');
    expect(invalid).toHaveLength(0);
  });

  it('sin gastos ni filtros muestra el mensaje de lista vacía', async () => {
    mockApi({
      'GET /api/categories': () => ({ status: 200, body: [SEED] }),
      'GET /api/expenses': () => ({ status: 200, body: [] }),
    });
    renderWithClient(<ExpenseListView />);
    expect((await screen.findByRole('status', {}, { timeout: 2000 })).textContent).toMatch(/Cargando|Aún no hay gastos/);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Aún no hay gastos registrados.'));
  });

  it('eliminar abre el diálogo de confirmación con los datos del gasto', async () => {
    setup();
    await screen.findByRole('cell', { name: 'Comida' });
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar gasto del 2025-06-12 por 30.00' }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText('Comida')).toBeTruthy();
    expect(within(dialog).getByText('30.00')).toBeTruthy();
  });
});
