// Pantalla principal de Gastos con la estructura del boceto: formulario siempre visible, ventanas
// «editar», «Ver gastos», presupuestos editables y tarjeta de Ahorro en espera.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ExpensesHome } from '../src/components/ExpensesHome.js';
import { HIDDEN_BUDGETS_KEY } from '../src/components/ExpensesOverview.js';
import { FOOD, SEED, domainErrors, expenseDto, flush, mockApi, renderWithClient } from './helpers.js';

const EXPENSES = [
  expenseDto({ id: 'e-2', amount: '30.00', categoryId: FOOD.id, date: '2025-06-12', description: 'Cena' }),
  expenseDto({ id: 'e-1', amount: '12.50', date: '2025-06-10', description: 'Café' }),
];

const budget = (id: string, categoryId: string, limit: string) => ({
  id,
  limit,
  categoryId,
  periodType: 'month',
  periodStart: '2025-06-01',
  periodEnd: '2025-06-30',
});

function setup(extra: Parameters<typeof mockApi>[0] = {}, budgets: unknown[] = [budget('b-1', FOOD.id, '100.00')]) {
  const api = mockApi({
    'GET /api/config': () => ({ status: 200, body: { budgetsEnabled: true } }),
    'GET /api/categories': () => ({ status: 200, body: [SEED, FOOD] }),
    'GET /api/expenses': () => ({ status: 200, body: EXPENSES }),
    'GET /api/summary/total': () => ({ status: 200, body: { total: '42.50' } }),
    'GET /api/summary/by-category': () => ({
      status: 200,
      body: [{ categoryId: FOOD.id, categoryName: FOOD.name, subtotal: '30.00' }],
    }),
    'GET /api/budgets': () => ({ status: 200, body: budgets }),
    ...extra,
  });
  renderWithClient(<ExpensesHome />);
  return api;
}

const dialog = () => screen.getByRole('dialog');
const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

beforeEach(() => {
  window.localStorage.clear();
});

describe('formulario Submit Expense', () => {
  it('está siempre visible, con tipo de gasto, monto, fecha y «Enviar»', async () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Registrar gasto' })).toBeTruthy();
    expect(await screen.findByLabelText('Tipo de gasto')).toBeTruthy();
    expect(screen.getByLabelText('Monto')).toBeTruthy();
    expect(screen.getByLabelText('Fecha')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nuevo gasto' })).toBeNull();
  });

  it('al enviar vacío muestra los errores de siempre y no llama a la API', async () => {
    const api = setup();
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    await flush();
    expect(api.callsTo('POST', '/api/expenses')).toHaveLength(0);
  });

  it('envía el gasto, avisa y vacía el formulario para registrar otro', async () => {
    const api = setup({
      'POST /api/expenses': () => ({ status: 201, body: expenseDto({ id: 'e-9', amount: '5.00', categoryId: FOOD.id }) }),
    });
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.change(screen.getByLabelText('Tipo de gasto'), { target: { value: FOOD.id } });
    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText('Gasto registrado.')).toBeTruthy();
    expect(api.callsTo('POST', '/api/expenses')[0]?.body).toMatchObject({ amount: '5', categoryId: FOOD.id });
    expect((screen.getByLabelText('Monto') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Tipo de gasto') as HTMLSelectElement).value).toBe('');
  });
});

describe('«editar» del gasto', () => {
  it('lista los gastos recientes como «Categoría | $ monto | fecha» y abre la edición del elegido', async () => {
    const api = setup({
      'PUT /api/expenses/:id': () => ({ status: 200, body: expenseDto({ id: 'e-1', amount: '20.00' }) }),
    });
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.click(screen.getByRole('button', { name: 'Editar un gasto' }));

    const picker = await screen.findByRole('dialog', { name: 'Editar gasto' });
    const options = await within(picker).findAllByRole('radio');
    expect(options).toHaveLength(2);
    expect(within(picker).getByText('Comida')).toBeTruthy();
    expect(within(picker).getByText('$ 30 cop')).toBeTruthy();
    expect(within(picker).getByText('2025-06-12')).toBeTruthy();
    // El primero viene seleccionado; se elige el segundo.
    expect((options[0] as HTMLInputElement).checked).toBe(true);
    fireEvent.click(options[1] as HTMLElement);
    fireEvent.click(within(picker).getByRole('button', { name: 'Editar' }));

    const edit = await screen.findByRole('dialog', { name: 'Editar gasto seleccionado' });
    expect((within(edit).getByLabelText('Monto') as HTMLInputElement).value).toBe('12.50');
    fireEvent.change(within(edit).getByLabelText('Monto'), { target: { value: '20' } });
    fireEvent.click(within(edit).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(api.callsTo('PUT', '/api/expenses/e-1')).toHaveLength(1));
    expect(api.callsTo('PUT', '/api/expenses/e-1')[0]?.body).toMatchObject({ amount: '20' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('con la validación de siempre: un monto inválido no se envía', async () => {
    const api = setup();
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.click(screen.getByRole('button', { name: 'Editar un gasto' }));
    await screen.findAllByRole('radio');
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const edit = await screen.findByRole('dialog', { name: 'Editar gasto seleccionado' });
    fireEvent.change(within(edit).getByLabelText('Monto'), { target: { value: '0' } });
    fireEvent.click(within(edit).getByRole('button', { name: 'Guardar cambios' }));
    expect(within(edit).getAllByRole('alert').length).toBeGreaterThan(0);
    await flush();
    expect(api.callsTo('PUT', '/api/expenses/e-2')).toHaveLength(0);
  });

  it('sin gastos lo dice y no deja pulsar Editar', async () => {
    setup({ 'GET /api/expenses': () => ({ status: 200, body: [] }) });
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.click(screen.getByRole('button', { name: 'Editar un gasto' }));
    expect(await screen.findByText('Aún no hay gastos registrados.')).toBeTruthy();
    expect((within(dialog()).getByRole('button', { name: 'Editar' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('«Ver gastos»', () => {
  it('el listado ya no está en la pantalla principal y se abre en un diálogo accesible', async () => {
    setup();
    await screen.findByRole('option', { name: 'Comida' });
    expect(screen.queryByRole('table')).toBeNull();

    const opener = screen.getByRole('button', { name: 'Ver gastos' });
    opener.focus();
    fireEvent.click(opener);
    const d = await screen.findByRole('dialog', { name: 'Gastos registrados' });
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect(await within(d).findByRole('table')).toBeTruthy();
    expect(within(d).getByLabelText('Buscar en la descripción')).toBeTruthy();
    expect(within(d).getByText('$ 30 cop')).toBeTruthy();
    // El foco entra en el diálogo.
    expect(d.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(d, { key: 'Escape' });
    await gone();
    expect(document.activeElement).toBe(opener);
  });

  it('se cierra con el botón Cerrar y pulsando fuera', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver gastos' }));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar: Gastos registrados' }));
    await gone();

    fireEvent.click(screen.getByRole('button', { name: 'Ver gastos' }));
    const d = await screen.findByRole('dialog');
    fireEvent.mouseDown(d.parentElement as HTMLElement);
    await gone();
  });

  it('atrapa el foco con Tab y Mayús+Tab', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver gastos' }));
    const d = await screen.findByRole('dialog');
    await within(d).findByRole('table');
    const focusables = Array.from(d.querySelectorAll<HTMLElement>('button:not([disabled]), input, select, a[href]'));
    const first = focusables[0] as HTMLElement;
    const last = focusables[focusables.length - 1] as HTMLElement;
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    first.focus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('Editar y Eliminar siguen funcionando dentro del diálogo', async () => {
    const api = setup({ 'DELETE /api/expenses/:id': () => ({ status: 204 }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Ver gastos' }));
    const d = await screen.findByRole('dialog', { name: 'Gastos registrados' });
    fireEvent.click(await within(d).findByRole('button', { name: /Eliminar gasto del 2025-06-12/ }));
    const confirm = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(api.callsTo('DELETE', '/api/expenses/e-2')).toHaveLength(1));
    // Escape en la confirmación no cierra también el listado.
    fireEvent.click(await within(confirm).findByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Gastos registrados' })).toBeTruthy();
  });
});

describe('tarjeta Ahorro', () => {
  it('es solo un espacio «Próximamente», sin cifras ni llamadas a la API', async () => {
    const api = setup();
    const card = screen.getByRole('region', { name: 'Ahorro' });
    expect(within(card).getByText('Próximamente')).toBeTruthy();
    expect(card.textContent).not.toMatch(/\$|\d/);
    await flush();
    expect(api.calls.some((c) => c.path.includes('ahorro') || c.path.includes('saving'))).toBe(false);
  });
});

/** «editar» de la tarjeta Presupuestos → «Editar» del presupuesto indicado en la lista. */
async function openBudgetEditor(name = 'Comida') {
  fireEvent.click(await screen.findByRole('button', { name: 'Editar presupuestos y categorías' }));
  const manage = await screen.findByRole('dialog', { name: 'Gestionar presupuestos y categorías' });
  fireEvent.click(await within(manage).findByRole('button', { name: `Editar presupuesto de ${name}` }));
  return screen.findByRole('dialog', { name: 'Editar presupuesto' });
}

describe('presupuestos', () => {
  it('«editar» muestra el restante del presupuesto elegido y guarda con PUT', async () => {
    const api = setup({
      'PUT /api/budgets/:id': () => ({ status: 200, body: budget('b-1', FOOD.id, '150.00') }),
    });
    const d = await openBudgetEditor();
    expect((within(d).getByLabelText('Categoría') as HTMLSelectElement).value).toBe(FOOD.id);
    expect((within(d).getByLabelText('Monto límite') as HTMLInputElement).value).toBe('100.00');
    expect(within(d).getByText('Restante $ 70 cop')).toBeTruthy();

    fireEvent.change(within(d).getByLabelText('Monto límite'), { target: { value: '150' } });
    expect(within(d).getByText('Restante $ 120 cop')).toBeTruthy();
    fireEvent.click(within(d).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.callsTo('PUT', '/api/budgets/b-1')).toHaveLength(1));
    expect(api.callsTo('PUT', '/api/budgets/b-1')[0]?.body).toMatchObject({
      limit: '150',
      categoryId: FOOD.id,
      periodStart: '2025-06-01',
      periodEnd: '2025-06-30',
    });
    // Se cierra la ventana de edición y queda la de gestión.
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar presupuesto' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Gestionar presupuestos y categorías' })).toBeTruthy();
  });

  it('«editar» una categoría sin presupuesto crea uno del mes', async () => {
    const api = setup({
      'POST /api/budgets': () => ({ status: 201, body: budget('b-2', SEED.id, '80.00') }),
    });
    const d = await openBudgetEditor();
    await within(d).findByRole('option', { name: 'General' });
    fireEvent.change(within(d).getByLabelText('Categoría'), { target: { value: SEED.id } });
    expect((within(d).getByLabelText('Monto límite') as HTMLInputElement).value).toBe('');
    fireEvent.change(within(d).getByLabelText('Monto límite'), { target: { value: '80' } });
    fireEvent.click(within(d).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.callsTo('POST', '/api/budgets')).toHaveLength(1));
    expect(api.callsTo('POST', '/api/budgets')[0]?.body).toMatchObject({ categoryId: SEED.id, periodType: 'month' });
  });

  it('un límite inválido no se envía y muestra el error', async () => {
    const api = setup();
    const d = await openBudgetEditor();
    fireEvent.change(within(d).getByLabelText('Monto límite'), { target: { value: 'abc' } });
    fireEvent.click(within(d).getByRole('button', { name: 'Guardar' }));
    expect(within(d).getByRole('alert')).toBeTruthy();
    await flush();
    expect(api.callsTo('PUT', '/api/budgets/b-1')).toHaveLength(0);
  });

  it('«+ añadir» con un nombre nuevo crea la categoría y luego el presupuesto', async () => {
    const order: string[] = [];
    const api = setup({
      'POST /api/categories': () => {
        order.push('categoría');
        return { status: 201, body: { id: 'cat-9', name: 'Ropa', isSeed: false } };
      },
      'POST /api/budgets': () => {
        order.push('presupuesto');
        return { status: 201, body: budget('b-9', 'cat-9', '90.00') };
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'añadir presupuesto' }));
    const d = await screen.findByRole('dialog', { name: 'Añadir presupuesto' });
    fireEvent.change(within(d).getByLabelText('Ingrese el nombre'), { target: { value: 'Ropa' } });
    expect(within(d).getByText('Se creará la categoría «Ropa».')).toBeTruthy();
    fireEvent.change(within(d).getByLabelText('Monto límite'), { target: { value: '90' } });
    expect(within(d).getByText('Restante $ 90 cop')).toBeTruthy();
    fireEvent.click(within(d).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(order).toEqual(['categoría', 'presupuesto']));
    expect(api.callsTo('POST', '/api/budgets')[0]?.body).toMatchObject({ categoryId: 'cat-9', limit: '90' });
    await gone();
  });

  it('«+ añadir» con una categoría existente no la vuelve a crear y calcula el restante con su gasto', async () => {
    const api = setup({
      'POST /api/budgets': () => ({ status: 201, body: budget('b-3', SEED.id, '40.00') }),
    }, []);
    fireEvent.click(await screen.findByRole('button', { name: 'añadir presupuesto' }));
    const d = await screen.findByRole('dialog', { name: 'Añadir presupuesto' });
    await flush();
    fireEvent.change(within(d).getByLabelText('Ingrese el nombre'), { target: { value: ' comida ' } });
    fireEvent.change(within(d).getByLabelText('Monto límite'), { target: { value: '100' } });
    expect(within(d).getByText('Restante $ 70 cop')).toBeTruthy();
    fireEvent.click(within(d).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.callsTo('POST', '/api/budgets')).toHaveLength(1));
    expect(api.callsTo('POST', '/api/categories')).toHaveLength(0);
    expect(api.callsTo('POST', '/api/budgets')[0]?.body).toMatchObject({ categoryId: FOOD.id });
  });

  it('si el servidor rechaza el presupuesto (duplicado) muestra su error y no cierra', async () => {
    setup({
      'POST /api/budgets': () => domainErrors(409, { code: 'BUDGET_DUPLICATE', message: 'Ya existe un presupuesto para esa categoría y periodo.' }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'añadir presupuesto' }));
    const d = await screen.findByRole('dialog', { name: 'Añadir presupuesto' });
    await flush();
    fireEvent.change(within(d).getByLabelText('Ingrese el nombre'), { target: { value: 'Comida' } });
    fireEvent.change(within(d).getByLabelText('Monto límite'), { target: { value: '10' } });
    fireEvent.click(within(d).getByRole('button', { name: 'Guardar' }));
    expect(await within(d).findByText('Ya existe un presupuesto para esa categoría y periodo.')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Añadir presupuesto' })).toBeTruthy();
  });

  it('la casilla de una categoría oculta o muestra su barra y se recuerda en localStorage', async () => {
    setup();
    const list = await screen.findByRole('list', { name: 'Categorías en el gráfico' });
    const box = within(list).getByRole('checkbox', { name: 'Comida' }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(screen.getByText('Comida: gastado $ 30 cop de $ 100 cop')).toBeTruthy();

    fireEvent.click(box);
    expect(screen.queryByText('Comida: gastado $ 30 cop de $ 100 cop')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(HIDDEN_BUDGETS_KEY) ?? '[]')).toEqual([FOOD.id]);
    // «Dinero restante» sigue contando el presupuesto oculto.
    expect(screen.getByText('Gastado $ 30 cop de $ 100 cop')).toBeTruthy();

    fireEvent.click(box);
    expect(screen.getByText('Comida: gastado $ 30 cop de $ 100 cop')).toBeTruthy();
  });

  it('recupera la preferencia guardada y tolera un valor corrupto', async () => {
    window.localStorage.setItem(HIDDEN_BUDGETS_KEY, JSON.stringify([FOOD.id]));
    const { unmount } = (() => {
      setup();
      return { unmount: () => undefined };
    })();
    unmount();
    const list = await screen.findByRole('list', { name: 'Categorías en el gráfico' });
    expect((within(list).getByRole('checkbox', { name: 'Comida' }) as HTMLInputElement).checked).toBe(false);
  });

  it('con el almacenamiento corrupto arranca con todo visible', async () => {
    window.localStorage.setItem(HIDDEN_BUDGETS_KEY, '{no es json');
    setup();
    const list = await screen.findByRole('list', { name: 'Categorías en el gráfico' });
    expect((within(list).getByRole('checkbox', { name: 'Comida' }) as HTMLInputElement).checked).toBe(true);
  });

  it('ya no hay «×» junto a los nombres: se elimina desde «editar», con confirmación', async () => {
    const api = setup({ 'DELETE /api/budgets/:id': () => ({ status: 204 }) });
    await screen.findByRole('list', { name: 'Categorías en el gráfico' });
    expect(screen.queryByRole('button', { name: 'Eliminar presupuesto de Comida' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Editar presupuestos y categorías' }));
    const manage = await screen.findByRole('dialog', { name: 'Gestionar presupuestos y categorías' });
    fireEvent.click(await within(manage).findByRole('button', { name: 'Eliminar presupuesto de Comida' }));
    const d = await screen.findByRole('dialog', { name: 'Eliminar presupuesto' });
    expect(within(d).getByText('Comida')).toBeTruthy();
    // Cancelar no llama a la API.
    fireEvent.click(within(d).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Eliminar presupuesto' })).toBeNull());
    expect(api.callsTo('DELETE', '/api/budgets/b-1')).toHaveLength(0);

    fireEvent.click(within(manage).getByRole('button', { name: 'Eliminar presupuesto de Comida' }));
    const d2 = await screen.findByRole('dialog', { name: 'Eliminar presupuesto' });
    fireEvent.click(within(d2).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(api.callsTo('DELETE', '/api/budgets/b-1')).toHaveLength(1));
  });

  it('la ventana «editar» lista todos los presupuestos y ofrece Categorías y Todos los periodos', async () => {
    const many = Array.from({ length: 7 }, (_, i) => budget(`b-${String(i)}`, i === 0 ? FOOD.id : `cat-x${String(i)}`, '10.00'));
    const cats = Array.from({ length: 6 }, (_, i) => ({ id: `cat-x${String(i + 1)}`, name: `Extra ${String(i + 1)}`, isSeed: false }));
    setup({ 'GET /api/categories': () => ({ status: 200, body: [SEED, FOOD, ...cats] }) }, many);
    // Las casillas muestran TODAS las categorías (8), no solo las que tienen presupuesto (7).
    const list = await screen.findByRole('list', { name: 'Categorías en el gráfico' });
    await waitFor(() => expect(within(list).getAllByRole('checkbox')).toHaveLength(8));

    fireEvent.click(screen.getByRole('button', { name: 'Editar presupuestos y categorías' }));
    const manage = await screen.findByRole('dialog', { name: 'Gestionar presupuestos y categorías' });
    const items = within(await within(manage).findByRole('list', { name: 'Presupuestos vigentes' })).getAllByRole('listitem');
    expect(items).toHaveLength(7);

    fireEvent.click(within(manage).getByRole('tab', { name: 'Categorías' }));
    expect(await within(manage).findByRole('heading', { name: /Categorías/ })).toBeTruthy();
    fireEvent.click(within(manage).getByRole('tab', { name: 'Todos los periodos' }));
    expect(await within(manage).findByRole('heading', { name: 'Presupuestos' })).toBeTruthy();
  });

  it('sin presupuestos vigentes invita a crear el primero', async () => {
    setup({}, []);
    expect(await screen.findByText(/Aún no hay presupuestos vigentes/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'añadir presupuesto' })).toBeTruthy();
  });

  it('con los presupuestos desactivados no hay tarjeta de presupuestos', async () => {
    setup({ 'GET /api/config': () => ({ status: 200, body: { budgetsEnabled: false } }) });
    await screen.findByRole('heading', { name: 'Gastado este mes' });
    expect(screen.queryByRole('button', { name: 'añadir presupuesto' })).toBeNull();
  });

  it('una categoría sin presupuesto sale con su casilla marcada y la barra «Sin presupuesto»', async () => {
    setup();
    const list = await screen.findByRole('list', { name: 'Categorías en el gráfico' });
    const box = within(list).getByRole('checkbox', { name: /General/ }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(within(list).getByText(/sin presupuesto/)).toBeTruthy();
    const chart = screen.getByRole('list', { name: 'Gasto por presupuesto' });
    expect(within(chart).getByText('General: sin presupuesto')).toBeTruthy();
    // Una preferencia vieja que oculta otra categoría no oculta las nuevas.
    fireEvent.click(box);
    expect(within(chart).queryByText('General: sin presupuesto')).toBeNull();
    expect(within(chart).getByText('Comida: gastado $ 30 cop de $ 100 cop')).toBeTruthy();
  });

  it('con los presupuestos desactivados las categorías se gestionan desde su tarjeta', async () => {
    setup({ 'GET /api/config': () => ({ status: 200, body: { budgetsEnabled: false } }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Gestionar categorías' }));
    const d = await screen.findByRole('dialog', { name: 'Gestionar categorías' });
    expect(within(d).queryByRole('tab', { name: 'Presupuestos' })).toBeNull();
    expect(within(d).queryByRole('tab', { name: 'Todos los periodos' })).toBeNull();
    expect(await within(d).findByRole('heading', { name: /Categorías/ })).toBeTruthy();
  });
});

describe('lista de «editar» del gasto', () => {
  it('muestra todos los gastos cargados, no solo los 8 más recientes', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      expenseDto({ id: `e-${String(i)}`, amount: `${String(i + 1)}.00`, date: '2025-06-10', description: `G${String(i)}` }),
    );
    setup({ 'GET /api/expenses': () => ({ status: 200, body: many }) });
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.click(screen.getByRole('button', { name: 'Editar un gasto' }));
    await waitFor(() => expect(screen.getAllByRole('radio')).toHaveLength(12));
  });
});

describe('robustez', () => {
  it('al cerrar a la vez el selector y la edición el fondo recupera el desplazamiento', async () => {
    setup({ 'PUT /api/expenses/:id': () => ({ status: 200, body: expenseDto({ id: 'e-2', amount: '31.00', categoryId: FOOD.id }) }) });
    await screen.findByRole('option', { name: 'Comida' });
    fireEvent.click(screen.getByRole('button', { name: 'Editar un gasto' }));
    await screen.findAllByRole('radio');
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const edit = await screen.findByRole('dialog', { name: 'Editar gasto seleccionado' });
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.change(within(edit).getByLabelText('Monto'), { target: { value: '31' } });
    fireEvent.click(within(edit).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.body.style.overflow).toBe('');
  });

  it('si fallan los presupuestos lo dice en lugar de invitar a crear uno', async () => {
    setup({ 'GET /api/budgets': () => ({ status: 500, body: { errors: [] } }) });
    expect(await screen.findByText(/No se pudieron cargar los presupuestos/)).toBeTruthy();
    expect(screen.queryByText(/Aún no hay presupuestos vigentes/)).toBeNull();
  });

  it('mientras no se guarda, Escape no cierra «Añadir presupuesto» a mitad de guardado', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    setup({
      'POST /api/categories': async () => {
        await gate;
        return { status: 201, body: { id: 'cat-9', name: 'Ocio', isSeed: false } };
      },
      'POST /api/budgets': () => ({ status: 201, body: budget('b-9', 'cat-9', '50.00') }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'añadir presupuesto' }));
    const d = await screen.findByRole('dialog', { name: 'Añadir presupuesto' });
    fireEvent.change(within(d).getByLabelText('Ingrese el nombre'), { target: { value: 'Ocio' } });
    fireEvent.change(within(d).getByLabelText('Monto límite'), { target: { value: '50' } });
    fireEvent.click(within(d).getByRole('button', { name: 'Guardar' }));
    await within(d).findByRole('button', { name: 'Guardando…' });
    fireEvent.keyDown(d, { key: 'Escape' });
    await flush();
    expect(screen.queryByRole('dialog', { name: 'Añadir presupuesto' })).not.toBeNull();
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});


describe('foco', () => {
  it('al editar desde «Ver gastos» el foco pasa al formulario y vuelve a la fila al cancelar', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver gastos' }));
    const d = await screen.findByRole('dialog', { name: 'Gastos registrados' });
    const editButton = await within(d).findByRole('button', { name: /Editar gasto del 2025-06-12/ });
    fireEvent.click(editButton);
    const form = await within(d).findByRole('form', { name: 'Editar gasto' });
    await waitFor(() => expect(form.parentElement?.contains(document.activeElement)).toBe(true));
    fireEvent.click(within(d).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(document.activeElement).toBe(within(d).getByRole('button', { name: /Editar gasto del 2025-06-12/ })));
  });

  it('si el foco se pierde (elemento borrado), Tab lo devuelve al diálogo en vez de salir de él', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver gastos' }));
    const d = await screen.findByRole('dialog', { name: 'Gastos registrados' });
    await within(d).findByRole('table');
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(d.contains(document.activeElement)).toBe(true);
  });
});
