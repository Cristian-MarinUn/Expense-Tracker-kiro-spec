// Tarea 12.9. Requirements: 6.4, 6.6
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorCode, errorMessage } from '@expense-tracker/shared';
import { SummaryPanel } from '../src/components/SummaryPanel.js';
import { TODAY, domainErrors, mockApi, renderWithClient } from './helpers.js';

describe('SummaryPanel', () => {
  it('periodo sin gastos: total 0.00 y desglose vacío; consulta el mes de hoy', async () => {
    const api = mockApi({
      'GET /api/summary/total': () => ({ status: 200, body: { total: '0.00' } }),
      'GET /api/summary/by-category': () => ({ status: 200, body: [] }),
    });
    renderWithClient(<SummaryPanel />);
    expect((await screen.findByTestId('summary-total')).textContent).toBe('0.00');
    expect(screen.getByText('No hay gastos en el periodo seleccionado.')).toBeTruthy();
    const call = api.callsTo('GET', '/api/summary/total')[0];
    expect(Object.fromEntries(call!.query)).toEqual({ periodType: 'month', referenceDate: TODAY });
  });

  it('muestra el total y el desglose con dos decimales', async () => {
    mockApi({
      'GET /api/summary/total': () => ({ status: 200, body: { total: '35.15' } }),
      'GET /api/summary/by-category': () => ({
        status: 200,
        body: [
          { categoryId: 'c2', categoryName: 'Ocio', subtotal: '20.00' },
          { categoryId: 'c1', categoryName: 'General', subtotal: '15.15' },
        ],
      }),
    });
    renderWithClient(<SummaryPanel />);
    expect((await screen.findByTestId('summary-total')).textContent).toBe('35.15');
    const items = within(screen.getByRole('list', { name: 'Desglose por categoría' })).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['Ocio:20.00', 'General:15.15']);
  });

  it('periodo personalizado: espera las dos fechas y muestra el error de rango invertido', async () => {
    const api = mockApi({
      'GET /api/summary/total': () =>
        domainErrors(400, { code: ErrorCode.INVALID_DATE_RANGE, message: errorMessage(ErrorCode.INVALID_DATE_RANGE), field: 'dateFrom' }),
      'GET /api/summary/by-category': () =>
        domainErrors(400, { code: ErrorCode.INVALID_DATE_RANGE, message: errorMessage(ErrorCode.INVALID_DATE_RANGE), field: 'dateFrom' }),
    });
    renderWithClient(<SummaryPanel />);
    fireEvent.change(screen.getByLabelText('Periodo'), { target: { value: 'custom' } });
    expect(screen.getByText('Seleccione las fechas de inicio y fin para ver el resumen.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2025-06-10' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2025-06-01' } });
    expect((await screen.findByRole('alert')).textContent).toBe(errorMessage(ErrorCode.INVALID_DATE_RANGE));
    expect(screen.queryByTestId('summary-total')).toBeNull();
    const last = api.callsTo('GET', '/api/summary/total').at(-1);
    expect(Object.fromEntries(last!.query)).toEqual({ periodType: 'custom', dateFrom: '2025-06-10', dateTo: '2025-06-01' });
  });

  it('las opciones de periodo se muestran con acentos correctos', () => {
    mockApi({});
    renderWithClient(<SummaryPanel />);
    const options = within(screen.getByLabelText('Periodo')).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Día', 'Semana', 'Mes', 'Personalizado']);
  });
});
