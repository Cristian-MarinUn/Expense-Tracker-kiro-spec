// Acceso, sesión y cierre de sesión en el cliente.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../src/App.js';
import { SEED, domainErrors, flush, mockApi, renderWithClient, type Handler } from './helpers.js';

/** Escribe en un campo por su etiqueta. */
const fill = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

/** Gasto ya en caché (con la forma real, para no romper la lista mientras se descarta). */
const fakeExpense = (description: string) => ({
  id: description,
  amount: 100,
  categoryId: SEED.id,
  date: '2025-06-10',
  description,
  createdAt: '2025-06-10T10:00:00.000Z',
});

const ANA = { id: 'u-1', email: 'ana@example.com' };
const UNAUTHENTICATED = domainErrors(401, { code: 'UNAUTHENTICATED', message: 'Debes iniciar sesión.' });

/** Rutas de una sesión ya iniciada; `extra` añade o sustituye rutas. */
function loggedInRoutes(extra: Record<string, Handler> = {}): Record<string, Handler> {
  return {
    'GET /api/status': () => ({ status: 200, body: { dataLoadError: null } }),
    'GET /api/me': () => ({ status: 200, body: ANA }),
    'GET /api/config': () => ({ status: 200, body: { budgetsEnabled: true } }),
    'GET /api/categories': () => ({ status: 200, body: [SEED] }),
    'GET /api/expenses': () => ({ status: 200, body: [] }),
    ...extra,
  };
}

const loggedOutRoutes = (extra: Record<string, Handler> = {}): Record<string, Handler> => ({
  'GET /api/status': () => ({ status: 200, body: { dataLoadError: null } }),
  'GET /api/me': () => UNAUTHENTICATED,
  ...extra,
});

describe('acceso', () => {
  it('sin sesión (401 en /api/me) muestra el inicio de sesión y no pide datos', async () => {
    const api = mockApi(loggedOutRoutes());
    renderWithClient(<App />);
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy();
    await flush();
    expect(api.callsTo('GET', '/api/expenses')).toHaveLength(0);
    expect(api.callsTo('GET', '/api/categories')).toHaveLength(0);
  });

  it('con sesión muestra el correo y la aplicación', async () => {
    mockApi(loggedInRoutes());
    renderWithClient(<App />);
    expect(await screen.findByText('ana@example.com')).toBeTruthy();
    expect(await screen.findByText('Aún no hay gastos registrados.')).toBeTruthy();
  });

  it('un fallo de red en /api/me muestra el error, no la pantalla de acceso', async () => {
    mockApi(loggedOutRoutes({ 'GET /api/me': () => ({ status: 500, body: { errors: [{ code: 'INTERNAL_ERROR', message: 'Ocurrió un error interno.' }] } }) }));
    renderWithClient(<App />);
    expect((await screen.findByRole('alert')).textContent).toBe('Ocurrió un error interno.');
    expect(screen.queryByRole('heading', { name: 'Iniciar sesión' })).toBeNull();
  });

  it('iniciar sesión envía las credenciales y entra en la aplicación', async () => {
    let loggedIn = false;
    const api = mockApi(
      loggedInRoutes({
        'GET /api/me': () => (loggedIn ? { status: 200, body: ANA } : UNAUTHENTICATED),
        'POST /api/auth/login': () => {
          loggedIn = true;
          return { status: 200, body: ANA };
        },
      }),
    );
    renderWithClient(<App />);
    await screen.findByLabelText('Correo electrónico');
    fill('Correo electrónico', 'ana@example.com');
    fill('Contraseña', 'una-clave-larga');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Aún no hay gastos registrados.')).toBeTruthy();
    expect(api.callsTo('POST', '/api/auth/login')[0]?.body).toEqual({ email: 'ana@example.com', password: 'una-clave-larga' });
  });

  it('credenciales incorrectas → mensaje del servidor y sigue en el acceso', async () => {
    mockApi(
      loggedOutRoutes({
        'POST /api/auth/login': () => domainErrors(401, { code: 'INVALID_CREDENTIALS', message: 'Correo o contraseña incorrectos.' }),
      }),
    );
    renderWithClient(<App />);
    await screen.findByLabelText('Correo electrónico');
    fill('Correo electrónico', 'ana@example.com');
    fill('Contraseña', 'mala-clave-1');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Correo o contraseña incorrectos.');
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy();
  });

  it('crear cuenta: errores por campo bajo cada control', async () => {
    const api = mockApi(
      loggedOutRoutes({
        'POST /api/auth/register': () =>
          domainErrors(
            400,
            { code: 'EMAIL_INVALID', message: 'El correo electrónico no es válido.', field: 'email' },
            { code: 'PASSWORD_INVALID', message: 'La contraseña debe tener entre 8 y 128 caracteres.', field: 'password' },
          ),
      }),
    );
    renderWithClient(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Crear cuenta' }));
    expect(screen.getByRole('heading', { name: 'Crear cuenta' })).toBeTruthy();
    fill('Correo electrónico', 'malo');
    fill('Contraseña', 'corta');
    fireEvent.click(screen.getAllByRole('button', { name: 'Crear cuenta' }).find((b) => b.getAttribute('type') === 'submit')!);
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
    expect(screen.getByText('El correo electrónico no es válido.')).toBeTruthy();
    expect(screen.getByText('La contraseña debe tener entre 8 y 128 caracteres.')).toBeTruthy();
    expect(api.callsTo('POST', '/api/auth/register')).toHaveLength(1);
  });

  it('el límite de intentos (429) se muestra como aviso general', async () => {
    mockApi(
      loggedOutRoutes({
        'POST /api/auth/login': () => domainErrors(429, { code: 'TOO_MANY_REQUESTS', message: 'Demasiados intentos. Inténtalo de nuevo más tarde.' }),
      }),
    );
    renderWithClient(<App />);
    await screen.findByLabelText('Correo electrónico');
    fill('Correo electrónico', 'ana@example.com');
    fill('Contraseña', 'una-clave-larga');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Demasiados intentos. Inténtalo de nuevo más tarde.');
  });
});

describe('sesión', () => {
  it('Salir llama a logout, vuelve al acceso y descarta los datos en caché', async () => {
    const api = mockApi(loggedInRoutes({ 'POST /api/auth/logout': () => ({ status: 204 }) }));
    const { queryClient } = renderWithClient(<App />);
    await screen.findByText('Aún no hay gastos registrados.');
    queryClient.setQueryData(['expenses', 'list', {}], { pages: [{ items: [fakeExpense('privado')], nextCursor: null }], pageParams: [undefined] });
    fireEvent.click(screen.getByRole('button', { name: 'Salir' }));
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy();
    expect(api.callsTo('POST', '/api/auth/logout')).toHaveLength(1);
    expect(JSON.stringify(queryClient.getQueryData(['expenses', 'list', {}]) ?? null)).not.toContain('privado');
    expect(queryClient.getQueryData(['me'])).toBeNull();
  });

  it('una respuesta 401 en medio de la sesión (caducada) devuelve al acceso', async () => {
    let expired = false;
    mockApi(
      loggedInRoutes({
        'GET /api/expenses': () => (expired ? UNAUTHENTICATED : { status: 200, body: [] }),
      }),
    );
    const { queryClient } = renderWithClient(<App />);
    await screen.findByText('Aún no hay gastos registrados.');
    expired = true;
    await queryClient.invalidateQueries({ queryKey: ['expenses'] });
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeTruthy();
    expect(screen.queryByText('ana@example.com')).toBeNull();
  });

  it('al iniciar sesión otro usuario no sobrevive nada del anterior', async () => {
    let current: { id: string; email: string } | null = null;
    mockApi(
      loggedInRoutes({
        'GET /api/me': () => (current ? { status: 200, body: current } : UNAUTHENTICATED),
        'POST /api/auth/login': (call) => {
          current = { id: 'u-2', email: (call.body as { email: string }).email };
          return { status: 200, body: current };
        },
      }),
    );
    const { queryClient } = renderWithClient(<App />);
    queryClient.setQueryData(['expenses', 'list', {}], { pages: [{ items: [fakeExpense('ajeno')], nextCursor: null }], pageParams: [undefined] });
    await screen.findByLabelText('Correo electrónico');
    fill('Correo electrónico', 'bea@example.com');
    fill('Contraseña', 'otra-clave-larga');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('bea@example.com')).toBeTruthy();
    expect(JSON.stringify(queryClient.getQueryData(['expenses', 'list', {}]))).not.toContain('ajeno');
  });
});
