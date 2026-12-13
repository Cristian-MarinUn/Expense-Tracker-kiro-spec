// Avance de los presupuestos vigentes: cuánto se lleva gastado en la categoría dentro del propio
// periodo de cada presupuesto. Alimenta las tarjetas «Dinero restante» y «Presupuestos».

import { keepPreviousData, useQueries } from '@tanstack/react-query';
import type { Budget, Money } from '@expense-tracker/shared';

import { apiClient } from './api-client.js';
import { queryKeys, useBudgets } from './hooks.js';

export interface BudgetProgress {
  budget: Budget;
  spent: Money;
}

export interface BudgetProgressResult {
  items: BudgetProgress[];
  /** Hay presupuestos vigentes y ya se conocen todos los gastos. */
  isSuccess: boolean;
  isPending: boolean;
  isError: boolean;
}

/** Presupuestos cuyo periodo contiene `today` (YYYY-MM-DD) y lo gastado en cada uno. */
export function useBudgetProgress(today: string, enabled: boolean): BudgetProgressResult {
  const budgets = useBudgets({ enabled });
  const active = (budgets.data ?? []).filter((b) => b.periodStart <= today && today <= b.periodEnd);

  const spending = useQueries({
    queries: active.map((b) => {
      const period = { periodType: 'custom', dateFrom: b.periodStart, dateTo: b.periodEnd } as const;
      return {
        queryKey: queryKeys.summaryByCategory(period),
        queryFn: () => apiClient.getSummaryByCategory(period),
        enabled,
        // Al cambiar de presupuesto o periodo se conserva lo anterior, sin parpadeo ni reinicio de animaciones.
        placeholderData: keepPreviousData,
      };
    }),
  });

  const isError = budgets.isError || spending.some((q) => q.isError);
  // Solo la carga inicial cuenta como «pendiente»: un refetch o un presupuesto nuevo no vacía las tarjetas.
  const isPending =
    enabled && ((budgets.data === undefined && budgets.isPending) || spending.some((q) => q.data === undefined && q.isPending));
  const items = active.map((budget, i) => ({
    budget,
    spent: spending[i]?.data?.find((s) => s.categoryId === budget.categoryId)?.subtotal ?? 0,
  }));
  return { items, isPending, isError, isSuccess: !isError && !isPending && items.length > 0 };
}
