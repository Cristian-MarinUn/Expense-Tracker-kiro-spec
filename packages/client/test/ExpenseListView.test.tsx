// Tarea 12.7. Requirements: 5.1, 5.4, 5.7
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorCode, errorMessage } from '@expense-tracker/shared';
import { NO_MATCHES_MESSAGE, SEARCH_DEBOUNCE_MS, ExpenseListView } from '../src/components/ExpenseListView.js';
import { FOOD, SEED, expenseDto, flush, mockApi, renderWithClient } from './helpers.js';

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
      ['2025-06-12', 'Comida', 'Cena', '$ 30 cop'],
      ['2025-06-10', 'General', 'Café', '$ 12,50 cop'],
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

  it('la búsqueda espera a que se deje de escribir: una sola consulta con el texto final', async () => {
    const api = setup();
    await screen.findByText('Cena');
    const before = api.callsTo('GET', '/api/expenses').length;
    const search = screen.getByLabelText('Buscar en la descripción');
    for (const text of ['c', 'ca', 'caf']) fireEvent.change(search, { target: { value: text } });
    // El campo ya muestra lo escrito, pero todavía no se ha consultado nada.
    expect((search as HTMLInputElement).value).toBe('caf');
    await flush(SEARCH_DEBOUNCE_MS / 3);
    expect(api.callsTo('GET', '/api/expenses')).toHaveLength(before);
    await waitFor(() => expect(api.callsTo('GET', '/api/expenses').length).toBe(before + 1));
    await flush();
    const searches = api.callsTo('GET', '/api/expenses').slice(before).map((c) => c.query.get('search'));
    expect(searches).toEqual(['caf']);
  });
});

describe('ExpenseListView: paginación', () => {
  const page = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) =>
      expenseDto({ id: `p-${from + i}`, description: `Gasto ${from + i}`, date: '2025-06-10' }),
    );

  function setupPages() {
    return mockApi({
      'GET /api/categories': () => ({ status: 200, body: [SEED] }),
      'GET /api/expenses': (c) =>
        c.query.get('cursor') === 'c-1'
          ? { status: 200, body: page(3, 5) }
          : { status: 200, body: page(0, 3), headers: { 'X-Next-Cursor': 'c-1' } },
    });
  }

  it('«Cargar más» añade la página siguiente con el cursor y desaparece en la última', async () => {
    const api = setupPages();
    renderWithClient(<ExpenseListView />);
    await screen.findByText('Gasto 0');
    expect(screen.queryByText('Gasto 3')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    await screen.findByText('Gasto 4');
    expect(rows().map((r) => r[2])).toEqual(['Gasto 0', 'Gasto 1', 'Gasto 2', 'Gasto 3', 'Gasto 4']);
    expect(api.callsTo('GET', '/api/expenses').map((c) => c.query.get('cursor'))).toEqual([null, 'c-1']);
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();
  });

  it('sin cabecera de cursor no hay botón «Cargar más»', async () => {
    mockApi({
      'GET /api/categories': () => ({ status: 200, body: [SEED] }),
      'GET /api/expenses': () => ({ status: 200, body: page(0, 2) }),
    });
    renderWithClient(<ExpenseListView />);
    await screen.findByText('Gasto 0');
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();
  });

  it('cambiar un filtro vuelve a la primera página', async () => {
    const api = setupPages();
    renderWithClient(<ExpenseListView />);
    await screen.findByText('Gasto 0');
    fireEvent.click(screen.getByRole('button', { name: 'Cargar más' }));
    await screen.findByText('Gasto 4');
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2025-06-01' } });
    await waitFor(() =>
      expect(api.callsTo('GET', '/api/expenses').some((c) => c.query.get('dateFrom') === '2025-06-01' && c.query.get('cursor') === null)).toBe(true),
    );
  });
});
