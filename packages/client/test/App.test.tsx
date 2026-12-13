// Tarea 13.2. Requirements: 8.5, 7.1
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorCode, errorMessage } from '@expense-tracker/shared';
import { App } from '../src/App.js';
import { SEED, mockApi, renderWithClient, openExpensesList } from './helpers.js';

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
    'GET /api/summary/total': () => ({ status: 200, body: { total: '0.00' } }),
    'GET /api/summary/by-category': () => ({ status: 200, body: [] }),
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
    await openExpensesList();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('la cabecera tiene solo dos botones: Gastos y Resumen', async () => {
    setup();
    await waitFor(() => expect(tabNames()).toEqual(['Gastos', 'Resumen']));
    expect(screen.queryByRole('tab', { name: 'Categorías' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Presupuestos' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ingresos' })).toBeNull();
  });

  it('con budgetsEnabled = false la cabecera sigue con Gastos y Resumen', async () => {
    setup({ budgetsEnabled: false });
    await openExpensesList();
    await waitFor(() => expect(tabNames()).toEqual(['Gastos', 'Resumen']));
  });

  it('Resumen abre el resumen y las flechas del teclado cambian de botón', async () => {
    setup();
    await waitFor(() => expect(tabNames()).toHaveLength(2));
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Gastos' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Resumen' }).getAttribute('aria-selected')).toBe('true');
    expect(await screen.findByRole('heading', { name: 'Resumen de gastos' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Resumen' }), { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Gastos' }).getAttribute('aria-selected')).toBe('true');
  });

  it('muestra el título y la vista general sobre el listado', async () => {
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
    expect(await screen.findByRole('heading', { name: 'Gastado este mes' })).toBeTruthy();
    expect(await openExpensesList()).toBeTruthy();
  });
});
