// Hooks de React Query sobre el ApiClient. Cada mutación invalida las consultas afectadas.

import { useEffect } from 'react';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseInfiniteQueryResult,
  type InfiniteData,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  Budget,
  BudgetAlert,
  BudgetInput,
  Category,
  CategorySummary,
  Expense,
  ExpenseFilter,
  ExpenseInput,
  ExpensePage,
  Money,
} from '@expense-tracker/shared';

import {
  apiClient,
  onUnauthorized,
  type AuthUser,
  type ConfigResponse,
  type PeriodQuery,
  type StatusResponse,
} from './api-client.js';
import { isApiError, type ApiError } from './api-error.js';

export const queryKeys = {
  expenses: ['expenses'] as const,
  expenseList: (filter: ExpenseFilter) => ['expenses', 'list', filter] as const,
  categories: ['categories'] as const,
  summary: ['summary'] as const,
  summaryTotal: (period: PeriodQuery) => ['summary', 'total', period] as const,
  summaryByCategory: (period: PeriodQuery) => ['summary', 'by-category', period] as const,
  budgets: ['budgets'] as const,
  budgetList: ['budgets', 'list'] as const,
  budgetAlerts: (period: PeriodQuery) => ['budgets', 'alerts', period] as const,
  me: ['me'] as const,
  status: ['status'] as const,
  config: ['config'] as const,
};

// ---------------------------------------------------------------------------------------------
// Invalidación
// ---------------------------------------------------------------------------------------------

/** Cambios en gastos afectan a listados, resúmenes y alertas de presupuestos. */
function invalidateExpenseData(qc: QueryClient): Promise<unknown> {
  return Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.expenses }),
    qc.invalidateQueries({ queryKey: queryKeys.summary }),
    qc.invalidateQueries({ queryKey: queryKeys.budgets }),
  ]);
}

/** Cambios en categorías afectan además a nombres en resúmenes y gastos. */
function invalidateCategoryData(qc: QueryClient): Promise<unknown> {
  return Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.categories }),
    invalidateExpenseData(qc),
  ]);
}

function invalidateBudgetData(qc: QueryClient): Promise<unknown> {
  return qc.invalidateQueries({ queryKey: queryKeys.budgets });
}

// ---------------------------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------------------------

/** Listado de gastos por páginas (`fetchNextPage` carga la siguiente con el cursor). */
export function useExpenses(
  filter: ExpenseFilter = {},
): UseInfiniteQueryResult<InfiniteData<ExpensePage, string | undefined>, ApiError> {
  return useInfiniteQuery({
    queryKey: queryKeys.expenseList(filter),
    queryFn: ({ pageParam }) => apiClient.listExpensesPage(filter, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useCategories(): UseQueryResult<Category[], ApiError> {
  return useQuery({ queryKey: queryKeys.categories, queryFn: () => apiClient.listCategories() });
}

export function useSummaryTotal(period: PeriodQuery): UseQueryResult<Money, ApiError> {
  return useQuery({ queryKey: queryKeys.summaryTotal(period), queryFn: () => apiClient.getTotal(period) });
}

export function useSummaryByCategory(
  period: PeriodQuery,
): UseQueryResult<CategorySummary[], ApiError> {
  return useQuery({
    queryKey: queryKeys.summaryByCategory(period),
    queryFn: () => apiClient.getSummaryByCategory(period),
  });
}

export function useBudgets(options: { enabled?: boolean } = {}): UseQueryResult<Budget[], ApiError> {
  return useQuery({
    queryKey: queryKeys.budgetList,
    queryFn: () => apiClient.listBudgets(),
    enabled: options.enabled ?? true,
  });
}

export function useBudgetAlerts(
  period: PeriodQuery,
  options: { enabled?: boolean } = {},
): UseQueryResult<BudgetAlert[], ApiError> {
  return useQuery({
    queryKey: queryKeys.budgetAlerts(period),
    queryFn: () => apiClient.getBudgetAlerts(period),
    enabled: options.enabled ?? true,
  });
}

export function useStatus(): UseQueryResult<StatusResponse, ApiError> {
  return useQuery({ queryKey: queryKeys.status, queryFn: () => apiClient.getStatus() });
}

/**
 * Usuario de la sesión actual; `null` si no hay sesión (401). Mientras no se sabe, `isPending`.
 * Los datos de la API se descartan al cambiar de usuario, ver `useLogin`, `useRegister` y `useLogout`.
 */
export function useMe(): UseQueryResult<AuthUser | null, ApiError> {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => {
      try {
        return await apiClient.getMe();
      } catch (error) {
        if (isApiError(error) && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: Infinity,
  });
}

/** Si cualquier petición recibe 401 (sesión caducada), vuelve a la pantalla de acceso. */
export function useSessionExpiry(): void {
  const qc = useQueryClient();
  useEffect(
    () =>
      onUnauthorized(() => {
        replaceSession(qc, null);
      }),
    [qc],
  );
}

/** Deja la caché con solo el usuario indicado: nada del usuario anterior sobrevive. */
function replaceSession(qc: QueryClient, user: AuthUser | null): void {
  // Se conserva la consulta `me` (tiene un observador activo) y se descarta todo lo demás.
  qc.removeQueries({ predicate: (query) => query.queryKey[0] !== queryKeys.me[0] });
  qc.setQueryData(queryKeys.me, user);
}

export function useLogin(): UseMutationResult<AuthUser, ApiError, { email: string; password: string }> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ email, password }) => apiClient.login(email, password),
    onSuccess: (user) => {
      replaceSession(qc, user);
    },
  });
}

export function useRegister(): UseMutationResult<AuthUser, ApiError, { email: string; password: string }> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ email, password }) => apiClient.register(email, password),
    onSuccess: (user) => {
      replaceSession(qc, user);
    },
  });
}

export function useLogout(): UseMutationResult<void, ApiError, void> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient.logout(),
    // Aunque el servidor falle, la sesión local se descarta para no dejar datos a la vista.
    onSettled: () => {
      replaceSession(qc, null);
    },
  });
}

export function useConfig(): UseQueryResult<ConfigResponse, ApiError> {
  return useQuery({ queryKey: queryKeys.config, queryFn: () => apiClient.getConfig() });
}

// ---------------------------------------------------------------------------------------------
// Mutaciones
// ---------------------------------------------------------------------------------------------

export function useCreateExpense(): UseMutationResult<Expense, ApiError, ExpenseInput> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ExpenseInput) => apiClient.createExpense(input),
    onSuccess: () => invalidateExpenseData(qc),
  });
}

export function useUpdateExpense(): UseMutationResult<
  Expense,
  ApiError,
  { id: string; input: ExpenseInput }
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ExpenseInput }) =>
      apiClient.updateExpense(id, input),
    onSuccess: () => invalidateExpenseData(qc),
  });
}

export function useDeleteExpense(): UseMutationResult<void, ApiError, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.deleteExpense(id),
    onSuccess: () => invalidateExpenseData(qc),
  });
}

export function useCreateCategory(): UseMutationResult<Category, ApiError, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => apiClient.createCategory(name),
    onSuccess: () => invalidateCategoryData(qc),
  });
}

export function useRenameCategory(): UseMutationResult<
  Category,
  ApiError,
  { id: string; name: string }
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => apiClient.renameCategory(id, name),
    onSuccess: () => invalidateCategoryData(qc),
  });
}

export function useDeleteCategory(): UseMutationResult<void, ApiError, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.deleteCategory(id),
    onSuccess: () => invalidateCategoryData(qc),
  });
}

export function useCreateBudget(): UseMutationResult<Budget, ApiError, BudgetInput> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BudgetInput) => apiClient.createBudget(input),
    onSuccess: () => invalidateBudgetData(qc),
  });
}

export function useUpdateBudget(): UseMutationResult<
  Budget,
  ApiError,
  { id: string; input: BudgetInput }
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: BudgetInput }) =>
      apiClient.updateBudget(id, input),
    onSuccess: () => invalidateBudgetData(qc),
  });
}

export function useDeleteBudget(): UseMutationResult<void, ApiError, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.deleteBudget(id),
    onSuccess: () => invalidateBudgetData(qc),
  });
}
