// Parte alta de la pestaña Gastos: «Dinero restante» con su donut y «Presupuestos» con barras.
// Solo usa datos que la aplicación ya tiene (resumen del mes y presupuestos vigentes).

import { AnimatePresence } from 'motion/react';
import { useMemo, useState } from 'react';
import { type PeriodQuery } from '../api/api-client.js';
import {
  useBudgetProgress,
  useCategories,
  useConfig,
  useSummaryByCategory,
  useSummaryTotal,
} from '../api/index.js';
import { AnimatedNumber } from '../viz/AnimatedNumber.js';
import { BarChart, type Bar } from '../viz/BarChart.js';
import { formatCop } from '../viz/currency.js';
import { DonutChart, type DonutSegment } from '../viz/DonutChart.js';
import { seriesColor } from '../viz/palette.js';
import { Reveal } from '../viz/Reveal.js';
import { useStoredSet } from '../useStoredSet.js';
import { BudgetAddDialog, BudgetEditDialog, DeleteBudgetDialog } from './BudgetDialogs.js';
import { Button, CARD_CLASS, CARD_TITLE_CLASS } from './ui/index.js';

/** Categorías de presupuesto que la persona ocultó del gráfico (solo este navegador). */
export const HIDDEN_BUDGETS_KEY = 'expense-tracker:hidden-budget-categories';

const CARD = CARD_CLASS;

function todayLocal(): string {
  const d = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function ExpensesOverview() {
  const today = todayLocal();
  const period: PeriodQuery = { periodType: 'month', referenceDate: today };
  const config = useConfig();
  const budgetsEnabled = config.data?.budgetsEnabled === true;

  const categories = useCategories();
  const total = useSummaryTotal(period);
  const byCategory = useSummaryByCategory(period);
  const progress = useBudgetProgress(today, budgetsEnabled);
  const hidden = useStoredSet(HIDDEN_BUDGETS_KEY);
  const [dialog, setDialog] = useState<'edit' | 'add' | { deleteId: string } | null>(null);

  const nameOf = useMemo(
    () => new Map((categories.data ?? []).map((c) => [c.id, c.name])),
    [categories.data],
  );

  const monthSpent = useMemo(
    () => new Map((byCategory.data ?? []).map((item) => [item.categoryId, item.subtotal])),
    [byCategory.data],
  );

  // Sin datos del mes no hay nada fiable que dibujar: la lista de gastos de abajo ya informa del error.
  if (total.data === undefined || byCategory.data === undefined) {
    if (!total.isPending && !byCategory.isPending) return null;
    // Reserva el sitio de las tarjetas para que el resto de la pantalla no salte al llegar los datos.
    return (
      <div aria-hidden="true" className="grid gap-4 lg:grid-cols-2">
        <div className={`${CARD} h-52 animate-pulse`} />
        <div className={`${CARD} hidden h-52 animate-pulse lg:block`} />
      </div>
    );
  }

  const hasBudgets = budgetsEnabled && progress.isSuccess;

  let remainingCard;
  if (hasBudgets) {
    const limit = progress.items.reduce((sum, p) => sum + p.budget.limit, 0);
    const spent = progress.items.reduce((sum, p) => sum + p.spent, 0);
    const remaining = limit - spent;
    const percent = limit > 0 ? Math.min(Math.round((spent / limit) * 100), 999) : 0;
    const segments: DonutSegment[] = [
      { label: 'Gastado', value: Math.min(spent, limit), color: '#818cf8' },
      { label: 'Disponible', value: Math.max(remaining, 0), color: '#34d399' },
    ];
    remainingCard = (
      <>
        <div className="min-w-0">
          <h2 className={CARD_TITLE_CLASS}>Dinero restante</h2>
          <p className="m-0 mt-1 text-xs text-slate-400">Presupuestos vigentes menos lo gastado</p>
          <AnimatedNumber
            value={remaining}
            format={formatCop}
            className={`mt-3 block whitespace-nowrap text-2xl font-bold tabular-nums sm:text-3xl ${remaining < 0 ? 'text-rose-300' : 'text-white'}`}
          />
          <p className="m-0 mt-2 text-sm text-slate-300">
            Gastado {formatCop(spent)} de {formatCop(limit)}
          </p>
        </div>
        <DonutChart
          title={`Se ha gastado el ${String(percent)} % de los presupuestos`}
          segments={segments}
          center={
            <>
              <span className="text-2xl font-bold tabular-nums text-white">{percent} %</span>
              <span className="text-xs text-slate-400">gastado</span>
            </>
          }
        />
      </>
    );
  } else {
    // Sin presupuestos vigentes (o desactivados) no hay «restante»: se muestra lo gastado en el mes.
    const segments: DonutSegment[] = byCategory.data.map((item, i) => ({
      label: item.categoryName,
      value: item.subtotal,
      color: seriesColor(i),
    }));
    remainingCard = (
      <>
        <div className="min-w-0">
          <h2 className={CARD_TITLE_CLASS}>Gastado este mes</h2>
          <p className="m-0 mt-1 text-xs text-slate-400">
            Define un presupuesto para ver aquí cuánto dinero te queda
          </p>
          <AnimatedNumber
            value={total.data}
            format={formatCop}
            className="mt-3 block whitespace-nowrap text-2xl font-bold tabular-nums text-white sm:text-3xl"
          />
          {segments.length > 0 && (
            <ul aria-label="Gasto del mes por categoría" className="m-0 mt-3 list-none space-y-1 p-0 text-sm text-slate-300">
              {segments.slice(0, 4).map((s) => (
                <li key={s.label} className="flex items-center gap-2">
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="truncate">{s.label}</span>
                  <span className="ml-auto tabular-nums">{formatCop(s.value)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <DonutChart
          title="Reparto del gasto del mes por categoría"
          segments={segments}
          center={
            <span className="px-4 text-xs text-slate-400">
              {segments.length === 0 ? 'Sin gastos' : `${String(segments.length)} categorías`}
            </span>
          }
        />
      </>
    );
  }

  const bars: Bar[] = progress.items
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !hidden.has(p.budget.categoryId))
    .map(({ p, i }) => {
    const name = nameOf.get(p.budget.categoryId) ?? '—';
    return {
      label: name,
      value: p.spent,
      max: p.budget.limit,
      color: seriesColor(i),
      valueLabel: formatCop(p.spent, { suffix: false }),
      key: p.budget.id,
      description: `${name}: gastado ${formatCop(p.spent)} de ${formatCop(p.budget.limit)}`,
    };
  });

  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="expenses-overview">
      <Reveal className="h-full">
        <section aria-label="Dinero restante" className={`${CARD} flex h-full flex-col-reverse items-center justify-between gap-5 sm:flex-row`}>
          {remainingCard}
        </section>
      </Reveal>
      {budgetsEnabled && !progress.isPending && (
        <Reveal delay={0.1} className="h-full">
          <section aria-labelledby="overview-budgets" className={`${CARD} h-full`}>
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 id="overview-budgets" className={CARD_TITLE_CLASS}>
                Presupuestos
              </h2>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" aria-label="Editar presupuestos" onClick={() => setDialog('edit')}>
                  editar
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label="Añadir presupuesto"
                  className="rounded-full"
                  onClick={() => setDialog('add')}
                >
                  + añadir
                </Button>
              </div>
            </div>
            {hasBudgets ? (
              <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto]">
                {bars.length > 0 ? (
                  <BarChart title="Gasto por presupuesto" bars={bars} />
                ) : (
                  <p className="m-0 self-center text-sm text-slate-400">Marca una categoría para ver su barra.</p>
                )}
                <ul aria-label="Categorías en el gráfico" className="m-0 list-none space-y-1 p-0 text-sm">
                  {progress.items.map((p) => {
                    const name = nameOf.get(p.budget.categoryId) ?? '—';
                    return (
                      <li key={p.budget.id} className="flex items-center gap-2">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-slate-200">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-indigo-500"
                            checked={!hidden.has(p.budget.categoryId)}
                            onChange={() => hidden.toggle(p.budget.categoryId)}
                          />
                          <span className="truncate">{name}</span>
                        </label>
                        <button
                          type="button"
                          aria-label={`Eliminar presupuesto de ${name}`}
                          className="-my-1 rounded p-2 leading-none text-slate-400 transition-colors hover:bg-red-950 hover:text-red-300"
                          onClick={() => setDialog({ deleteId: p.budget.id })}
                        >
                          <span aria-hidden="true">×</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : progress.isError ? (
              <p role="alert" className="m-0 rounded-md border border-red-800 bg-red-950/60 px-4 py-3 text-sm text-red-200">
                No se pudieron cargar los presupuestos. Inténtalo de nuevo más tarde.
              </p>
            ) : (
              <p className="m-0 rounded-md border border-dashed border-slate-600 px-4 py-8 text-center text-sm text-slate-400">
                Aún no hay presupuestos vigentes. Usa «+ añadir» para crear el primero.
              </p>
            )}
          </section>
        </Reveal>
      )}
      <AnimatePresence>
        {dialog === 'edit' && (
          <BudgetEditDialog key="edit" today={today} items={progress.items} monthSpent={monthSpent} onClose={() => setDialog(null)} />
        )}
        {dialog === 'add' && (
          <BudgetAddDialog key="add" today={today} monthSpent={monthSpent} onClose={() => setDialog(null)} />
        )}
        {dialog !== null && typeof dialog === 'object' && (
          (() => {
            const target = progress.items.find((p) => p.budget.id === dialog.deleteId);
            return target ? (
              <DeleteBudgetDialog
                key="delete"
                budget={target.budget}
                categoryName={nameOf.get(target.budget.categoryId) ?? '—'}
                onClose={() => setDialog(null)}
              />
            ) : null;
          })()
        )}
      </AnimatePresence>
    </div>
  );
}
