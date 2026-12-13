// Tarea 13.2. Requirements: 8.5, 7.1
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorCode, errorMessage } from '@expense-tracker/shared';
import { App } from '../src/App.js';
import { SEED, mockApi, renderWithClient } from './helpers.js';

function setup({ dataLoadError = false, budgetsEnabled = true } = {}) {
  mockApi({
    'GET /api/status': () => ({
      status: 200,
      body: {
        dataLoadError: dataLoadError
          ? { code: ErrorCode.DATA_LOAD_FAILED, message: errorMessage(ErrorCode.DATA_LOAD_FAILED) }
          : null,
      },
    }),
    'GET /api/me': () => ({ status: 200, body: { id: 'u-1', email: 'ana@example.com' } }),
    'GET /api/config': () => ({ status: 200, body: { budgetsEnabled } }),
    'GET /api/categories': () => ({ status: 200, body: [SEED] }),
    'GET /api/expenses': () => ({ status: 200, body: [] }),
    'GET /api/budgets': () => ({ status: 200, body: [] }),
    'GET /api/budgets/alerts': () => ({ status: 200, body: [] }),
  });
  renderWithClient(<App />);
}

const tabNames = () => screen.getAllByRole('tab').map((t) => t.textContent);

describe('App', () => {
  it('muestra el aviso de DATA_LOAD_FAILED', async () => {
    setup({ dataLoadError: true });
    expect((await screen.findByRole('alert')).textContent).toBe(errorMessage(ErrorCode.DATA_LOAD_FAILED));
  });

  it('sin error de carga no muestra avisos', async () => {
    setup();
    await screen.findByText('Aún no hay gastos registrados.');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('con presupuestos habilitados muestra su pestaña', async () => {
    setup();
    await waitFor(() => expect(tabNames()).toEqual(['Gastos', 'Resumen', 'Categorías', 'Presupuestos']));
    fireEvent.click(screen.getByRole('tab', { name: 'Presupuestos' }));
    expect(await screen.findByRole('heading', { name: 'Presupuestos', level: 2 })).toBeTruthy();
  });

  it('con budgetsEnabled = false oculta la vista de presupuestos', async () => {
    setup({ budgetsEnabled: false });
    await screen.findByText('Aún no hay gastos registrados.');
    await waitFor(() => expect(tabNames()).toEqual(['Gastos', 'Resumen', 'Categorías']));
  });

  it('las flechas del teclado cambian de pestaña', async () => {
    setup();
    await waitFor(() => expect(tabNames()).toHaveLength(4));
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Gastos' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Resumen' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Resumen' }), { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Presupuestos' }).getAttribute('aria-selected')).toBe('true');
  });

  it('la sección Ingresos muestra un aviso de próximamente', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Ingresos' }));
    expect(screen.getByText('La sección de ingresos estará disponible próximamente.')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('muestra el título, el selector Gastos | Ingresos y la vista general sobre el listado', async () => {
    mockApi({
      'GET /api/status': () => ({ status: 200, body: { dataLoadError: null } }),
      'GET /api/me': () => ({ status: 200, body: { id: 'u-1', email: 'ana@example.com' } }),
      'GET /api/config': () => ({ status: 200, body: { budgetsEnabled: false } }),
      'GET /api/categories': () => ({ status: 200, body: [SEED] }),
      'GET /api/expenses': () => ({ status: 200, body: [] }),
      'GET /api/summary/total': () => ({ status: 200, body: { total: '0.00' } }),
      'GET /api/summary/by-category': () => ({ status: 200, body: [] }),
    });
    renderWithClient(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Daily Expense Tracker' })).toBeTruthy();
    const group = screen.getByRole('group', { name: 'Sección principal' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Gastos', 'Ingresos']);
    expect(await screen.findByRole('heading', { name: 'Gastado este mes' })).toBeTruthy();
    expect(screen.getByText('Aún no hay gastos registrados.')).toBeTruthy();
  });
});
