// Tarea 12.5. Requirements: 3.1, 3.2, 3.3, 3.6
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorCode, errorMessage } from '@expense-tracker/shared';
import { DELETE_SUCCESS_MESSAGE, DeleteConfirmDialog } from '../src/components/DeleteConfirmDialog.js';
import { domainErrors, flush, mockApi, renderWithClient } from './helpers.js';

const expense = { id: 'e-1', amount: 1250, categoryId: 'cat-1', date: '2025-06-10', description: 'Café', createdAt: 't' };

function setup(routes: Parameters<typeof mockApi>[0]) {
  const api = mockApi(routes);
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  renderWithClient(<DeleteConfirmDialog expense={expense} categoryName="General" onClose={onClose} onDeleted={onDeleted} />);
  return { api, onClose, onDeleted };
}

describe('DeleteConfirmDialog', () => {
  it('muestra monto, categoría, fecha y descripción', () => {
    setup({});
    const dialog = screen.getByRole('alertdialog', { name: 'Eliminar gasto' });
    for (const text of ['12.50', 'General', '2025-06-10', 'Café']) {
      expect(within(dialog).getByText(text)).toBeTruthy();
    }
    expect(document.activeElement?.textContent).toBe('Cancelar');
  });

  it('cancelar (botón o Escape) no llama a la API', async () => {
    const { api, onClose } = setup({});
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    await flush();
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(api.calls).toHaveLength(0);
  });

  it('confirmar llama a DELETE y muestra el éxito en ≤ 2 s', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const { api, onDeleted } = setup({
      'DELETE /api/expenses/:id': () => new Promise((resolve) => setTimeout(() => resolve({ status: 204 }), 1500)),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByRole('button', { name: 'Eliminando…' })).toHaveProperty('disabled', true);
    expect(screen.queryByText(DELETE_SUCCESS_MESSAGE)).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(1990));
    expect(screen.getByRole('status').textContent).toBe(DELETE_SUCCESS_MESSAGE);
    expect(api.callsTo('DELETE', '/api/expenses/e-1')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it('muestra el error si la eliminación falla y permite reintentar', async () => {
    const { onDeleted } = setup({
      'DELETE /api/expenses/:id': () =>
        domainErrors(500, { code: ErrorCode.EXPENSE_DELETE_FAILED, message: errorMessage(ErrorCode.EXPENSE_DELETE_FAILED) }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    expect((await screen.findByRole('alert')).textContent).toBe(errorMessage(ErrorCode.EXPENSE_DELETE_FAILED));
    expect(screen.queryByText(DELETE_SUCCESS_MESSAGE)).toBeNull();
    expect(screen.getByRole('button', { name: 'Eliminar' })).toHaveProperty('disabled', false);
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
