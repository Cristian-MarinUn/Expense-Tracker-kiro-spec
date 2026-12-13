// Tarjetas «Dinero restante» y «Presupuestos» de la pestaña Gastos.
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ExpensesOverview } from '../src/components/ExpensesOverview.js';
import { FOOD, SEED, mockApi, renderWithClient } from './helpers.js';

const budget = (id: string, categoryId: string, limit: string, over: Record<string, string> = {}) => ({
  id,
  limit,
  categoryId,
  periodType: 'month',
  periodStart: '2025-06-01',
  periodEnd: '2025-06-30',
  ...over,
});

function setup({ budgetsEnabled = true, budgets = [] as unknown[] } = {}) {
  return mockApi({
    'GET /api/config': () => ({ status: 200, body: { budgetsEnabled } }),
    'GET /api/categories': () => ({ status: 200, body: [SEED, FOOD] }),
    'GET /api/summary/total': () => ({ status: 200, body: { total: '120.00' } }),
    'GET /api/summary/by-category': (c) =>
      c.query.get('periodType') === 'custom'
        ? { status: 200, body: [{ categoryId: FOOD.id, categoryName: FOOD.name, subtotal: '30.00' }] }
        : {
            status: 200,
            body: [
              { categoryId: FOOD.id, categoryName: FOOD.name, subtotal: '30.00' },
              { categoryId: SEED.id, categoryName: SEED.name, subtotal: '90.00' },
            ],
          },
    'GET /api/budgets': () => ({ status: 200, body: budgets }),
  });
}

describe('ExpensesOverview', () => {
  it('con presupuestos vigentes muestra el dinero restante y una barra por presupuesto', async () => {
    setup({ budgets: [budget('b-1', FOOD.id, '100.00'), budget('b-2', SEED.id, '50.00')] });
    renderWithClient(<ExpensesOverview />);

    // Límite 150 − gastado 30 (solo Comida; General no gasta dentro de su periodo) = 120.
    expect(await screen.findByText('Gastado $ 30 cop de $ 150 cop')).toBeTruthy();
    expect(screen.getByText('$ 120 cop', { selector: '.sr-only' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Se ha gastado el 20 % de los presupuestos' })).toBeTruthy();
    expect(screen.getByText('Comida: gastado $ 30 cop de $ 100 cop')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Presupuestos' })).toBeTruthy();
  });

  it('un presupuesto de otro periodo no cuenta', async () => {
    setup({
      budgets: [
        budget('b-1', FOOD.id, '100.00'),
        budget('b-old', SEED.id, '999.00', { periodStart: '2025-05-01', periodEnd: '2025-05-31' }),
      ],
    });
    renderWithClient(<ExpensesOverview />);
    expect(await screen.findByText('Gastado $ 30 cop de $ 100 cop')).toBeTruthy();
  });

  it('un presupuesto superado da un restante negativo', async () => {
    setup({ budgets: [budget('b-1', FOOD.id, '20.00')] });
    renderWithClient(<ExpensesOverview />);
    expect(await screen.findByText('Gastado $ 30 cop de $ 20 cop')).toBeTruthy();
    expect(screen.getByText('-$ 10 cop', { selector: '.sr-only' })).toBeTruthy();
  });

  it('sin presupuestos muestra lo gastado en el mes y lo dice', async () => {
    setup({ budgets: [] });
    renderWithClient(<ExpensesOverview />);
    expect(await screen.findByRole('heading', { name: 'Gastado este mes' })).toBeTruthy();
    expect(screen.getByText('$ 120 cop', { selector: '.sr-only' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Presupuestos' })).toBeNull();
    expect(screen.getByRole('list', { name: 'Gasto del mes por categoría' })).toBeTruthy();
  });

  it('con los presupuestos desactivados no los consulta', async () => {
    const api = setup({ budgetsEnabled: false, budgets: [budget('b-1', FOOD.id, '100.00')] });
    renderWithClient(<ExpensesOverview />);
    await screen.findByRole('heading', { name: 'Gastado este mes' });
    expect(api.callsTo('GET', '/api/budgets')).toHaveLength(0);
  });

  it('si falla el resumen no dibuja cifra ni donut, pero el formulario sigue', async () => {
    mockApi({
      'GET /api/config': () => ({ status: 200, body: { budgetsEnabled: true } }),
      'GET /api/categories': () => ({ status: 200, body: [SEED] }),
    });
    renderWithClient(<ExpensesOverview />);
    expect(await screen.findByRole('form', { name: 'Nuevo gasto' })).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Gastos', level: 2 })).toBeTruthy());
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe('No se pudo cargar el resumen del mes.');
  });
});
