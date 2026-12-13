// Utilidades para las pruebas de componentes: servidor API falso sobre `fetch` y render con
// QueryClient propio por prueba.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';

export const TODAY = '2025-06-15';

export interface ApiCall {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
}

export type ReplyValue = { status: number; body?: unknown; headers?: Record<string, string> };
export type Reply = ReplyValue | Promise<ReplyValue>;
export type Handler = (call: ApiCall) => Reply;

/** Respuesta de error de dominio como la que envía el servidor. */
export function domainErrors(status: number, ...errors: { code: string; message: string; field?: string }[]) {
  return { status, body: { errors } };
}

/**
 * Sustituye `fetch` por un servidor en memoria. Las rutas son "MÉTODO /ruta" (sin query); una
 * ruta con `:id` coincide con cualquier segmento. Las peticiones sin ruta responden 404.
 */
export function mockApi(routes: Record<string, Handler>) {
  const calls: ApiCall[] = [];
  const compiled = Object.entries(routes).map(([key, handler]) => {
    const [method, pattern] = key.split(' ') as [string, string];
    const regex = new RegExp(`^${pattern.replace(/:[^/]+/g, '[^/]+')}$`);
    return { method, regex, handler };
  });

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    const call: ApiCall = {
      method,
      path: url.pathname,
      query: url.searchParams,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    };
    calls.push(call);
    const route = compiled.find((r) => r.method === method && r.regex.test(url.pathname));
    const reply = route ? await route.handler(call) : { status: 404, body: { errors: [] } };
    return new Response(reply.status === 204 ? null : JSON.stringify(reply.body ?? null), {
      status: reply.status,
      headers: { 'Content-Type': 'application/json', ...reply.headers },
    });
  });
  vi.stubGlobal('fetch', fetchMock);

  return {
    calls,
    /** Llamadas con ese método y ruta exacta. */
    callsTo(method: string, path: string) {
      return calls.filter((c) => c.method === method && c.path === path);
    },
  };
}

export function renderWithClient(ui: ReactElement): RenderResult & { queryClient: QueryClient } {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  const result = render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
  return { ...result, queryClient };
}

export const SEED = { id: 'cat-1', name: 'General', isSeed: true };
export const FOOD = { id: 'cat-2', name: 'Comida', isSeed: false };

export function expenseDto(over: Partial<Record<string, string>> = {}) {
  return {
    id: 'e-1',
    amount: '12.50',
    categoryId: SEED.id,
    date: '2025-06-10',
    description: 'Café',
    createdAt: '2025-06-10T10:00:00.000Z',
    ...over,
  };
}

/** Deja que se ejecuten las tareas pendientes (p. ej. un fetch iniciado por una mutación). */
export async function flush(ms = 30): Promise<void> {
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
}

/** Abre «Ver gastos» (el listado ya no está en la pantalla principal) y espera su mensaje vacío. */
export async function openExpensesList(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: 'Ver gastos' }));
  return screen.findByText('Aún no hay gastos registrados.');
}
