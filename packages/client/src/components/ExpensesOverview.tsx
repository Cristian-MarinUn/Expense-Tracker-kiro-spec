// Parte alta de la pestaña Gastos: «Dinero restante» con su donut y «Presupuestos» con barras.
// Solo usa datos que la aplicación ya tiene (resumen del mes y presupuestos vigentes).

import { AnimatePresence } from 'motion/react';
import { useMemo, useState, type ReactNode } from 'react';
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
import { BudgetAddDialog } from './BudgetDialogs.js';
import { ExpenseForm } from './ExpenseForm.js';
import { ManageBudgetsDialog } from './ManageBudgetsDialog.js';
import { EditExpensePicker } from './SubmitExpenseCard.js';
import { Button, CARD_CLASS, CARD_TITLE_CLASS } from './ui/index.js';

/** Categorías de presupuesto que la persona ocultó del gráfico (solo este navegador). */
export const HIDDEN_BUDGETS_KEY = 'expense-tracker:hidden-budget-categories';

const CARD = CARD_CLASS;
const DONUT_SIZE = 208;

function AddBudgetButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex shrink-0 flex-row items-center gap-3 rounded-full text-sm text-slate-300 lg:mt-6 lg:flex-col lg:gap-2"
    >
      <span
        aria-hidden="true"
        className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-slate-500 text-4xl font-light leading-none text-slate-100 transition group-hover:border-indigo-300 group-hover:text-indigo-200 group-active:scale-95"
      >
        +
      </span>
      <span>añadir<span className="sr-only"> presupuesto</span></span>
    </button>
  );
}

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
  const [dialog, setDialog] = useState<'edit' | 'add' | null>(null);
  const [picking, setPicking] = useState(false);

  const nameOf = useMemo(
    () => new Map((categories.data ?? []).map((c) => [c.id, c.name])),
    [categories.data],
  );

  const monthSpent = useMemo(
    () => new Map((byCategory.data ?? []).map((item) => [item.categoryId, item.subtotal])),
    [byCategory.data],
  );

  const dataReady = total.data !== undefined && byCategory.data !== undefined;
  // Mientras llegan los datos se reserva el sitio de la cifra y del donut; si fallan, el formulario sigue.
  const loading = (!dataReady && (total.isPending || byCategory.isPending)) || (budgetsEnabled && progress.isPending);
  const hasBudgets = budgetsEnabled && progress.isSuccess;

  let mainTitle = 'Gastado este mes';
  let info: ReactNode = null;
  let donut: ReactNode = null;
  if (total.data !== undefined && byCategory.data !== undefined && hasBudgets) {
    const limit = progress.items.reduce((sum, p) => sum + p.budget.limit, 0);
    const spent = progress.items.reduce((sum, p) => sum + p.spent, 0);
    const remaining = limit - spent;
    const percent = limit > 0 ? Math.min(Math.round((spent / limit) * 100), 999) : 0;
    const segments: DonutSegment[] = [
      { label: 'Gastado', value: Math.min(spent, limit), color: '#818cf8' },
      { label: 'Disponible', value: Math.max(remaining, 0), color: '#34d399' },
    ];
    mainTitle = 'Dinero restante';
    info = (
      <>
        <p className="m-0 mt-1 text-xs text-slate-400">Presupuestos vigentes menos lo gastado</p>
        <AnimatedNumber
          value={remaining}
          format={formatCop}
          className={`mt-2 block whitespace-nowrap text-3xl font-bold tabular-nums sm:text-4xl ${remaining < 0 ? 'text-rose-300' : 'text-white'}`}
        />
        <p className="m-0 mt-2 text-sm text-slate-300">
          Gastado {formatCop(spent)} de {formatCop(limit)}
        </p>
      </>
    );
    donut = (
      <DonutChart
        size={DONUT_SIZE}
        title={`Se ha gastado el ${String(percent)} % de los presupuestos`}
        segments={segments}
        center={
          <>
            <span className="text-3xl font-bold tabular-nums text-white">{percent} %</span>
            <span className="text-xs text-slate-400">gastado</span>
          </>
        }
      />
    );
  } else if (total.data !== undefined && byCategory.data !== undefined) {
    // Sin presupuestos vigentes (o desactivados) no hay «restante»: se muestra lo gastado en el mes.
    const segments: DonutSegment[] = byCategory.data.map((item, i) => ({
      label: item.categoryName,
      value: item.subtotal,
      color: seriesColor(i),
    }));
    info = (
      <>
        <p className="m-0 mt-1 text-xs text-slate-400">
          Define un presupuesto para ver aquí cuánto dinero te queda
        </p>
        <AnimatedNumber
          value={total.data}
          format={formatCop}
          className="mt-2 block whitespace-nowrap text-3xl font-bold tabular-nums text-white sm:text-4xl"
        />
        {segments.length > 0 && (
          <ul aria-label="Gasto del mes por categoría" className="m-0 mt-3 list-none space-y-1 p-0 text-sm text-slate-300">
            {segments.map((sg) => (
              <li key={sg.label} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: sg.color }} />
                <span className="truncate">{sg.label}</span>
                <span className="ml-auto tabular-nums">{formatCop(sg.value)}</span>
              </li>
            ))}
          </ul>
        )}
      </>
    );
    donut = (
      <DonutChart
        size={DONUT_SIZE}
        title="Reparto del gasto del mes por categoría"
        segments={segments}
        center={
          <span className="px-4 text-xs text-slate-400">
            {segments.length === 0 ? 'Sin gastos' : `${String(segments.length)} categorías`}
          </span>
        }
      />
    );
  } else {
    mainTitle = 'Gastos';
    if (total.isError || byCategory.isError) {
      info = (
        <p role="alert" className="m-0 mt-3 rounded-md border border-red-800 bg-red-950/60 px-4 py-3 text-sm text-red-200">
          No se pudo cargar el resumen del mes.
        </p>
      );
    }
  }

  // Todas las categorías de la app (lista completa, no la de los presupuestos). Las casillas deciden
  // cuáles se ven; por defecto todas, así una categoría nueva nunca queda oculta por una preferencia vieja.
  const budgetOf = new Map(progress.items.map((p) => [p.budget.categoryId, p]));
  const rows = (categories.data ?? []).map((c, i) => ({ id: c.id, name: c.name, color: seriesColor(i), progress: budgetOf.get(c.id) }));
  const chartReady = budgetsEnabled && !progress.isPending && !progress.isError && rows.length > 0;
  const bars: Bar[] = rows
    .filter((r) => !hidden.has(r.id))
    .map((r) =>
      r.progress === undefined
        ? {
            label: r.name,
            value: 0,
            max: 0,
            color: r.color,
            valueLabel: 'sin presupuesto',
            key: `cat-${r.id}`,
            noBudget: true,
            description: `${r.name}: sin presupuesto`,
          }
        : {
            label: r.name,
            value: r.progress.spent,
            max: r.progress.budget.limit,
            color: r.color,
            valueLabel: formatCop(r.progress.spent, { suffix: false }),
            key: r.progress.budget.id,
            description: `${r.name}: gastado ${formatCop(r.progress.spent)} de ${formatCop(r.progress.budget.limit)}`,
          },
    );

  return (
    <div className="space-y-4" data-testid="expenses-overview">
      <Reveal>
        <section aria-labelledby="overview-main-title" className={`${CARD} grid gap-x-6 gap-y-5 lg:grid-cols-[minmax(0,1fr)_auto]`}>
          <div className="min-w-0 lg:col-start-1 lg:row-start-1">
            <div className="flex items-center justify-between gap-3">
              <h2 id="overview-main-title" className={CARD_TITLE_CLASS}>{mainTitle}</h2>
              <Button variant="ghost" size="sm" aria-label="Editar un gasto" onClick={() => setPicking(true)}>
                editar
              </Button>
            </div>
            {loading && <div aria-hidden="true" className="mt-3 h-24 animate-pulse rounded-lg bg-slate-800/60" />}
            {info}
          </div>
          {loading ? (
            <div aria-hidden="true" className="mx-auto animate-pulse rounded-full bg-slate-800/60 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center" style={{ width: DONUT_SIZE, height: DONUT_SIZE }} />
          ) : (
            donut && <div className="mx-auto lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">{donut}</div>
          )}
          <div className="min-w-0 lg:col-start-1 lg:row-start-2">
            <h3 className="sr-only">Registrar gasto</h3>
            <ExpenseForm layout="card" resetOnCreate />
          </div>
        </section>
      </Reveal>
      {budgetsEnabled && !progress.isPending && (
        <Reveal delay={0.1}>
          <section aria-labelledby="overview-budgets" className={CARD}>
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 id="overview-budgets" className={CARD_TITLE_CLASS}>
                Presupuestos
              </h2>
              <Button variant="ghost" size="sm" aria-label="Editar presupuestos y categorías" onClick={() => setDialog('edit')}>
                editar
              </Button>
            </div>
            {chartReady ? (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(9rem,1fr)_auto] lg:items-start">
                <div className="min-w-0">
                  {progress.items.length === 0 && (
                    <p className="m-0 mb-2 text-sm text-slate-400">
                      Aún no hay presupuestos vigentes. Usa «+ añadir» para crear el primero.
                    </p>
                  )}
                  {bars.length > 0 ? (
                    <BarChart title="Gasto por presupuesto" bars={bars} />
                  ) : (
                    <p className="m-0 self-center text-sm text-slate-400">Marca una categoría para ver su barra.</p>
                  )}
                </div>
                <ul aria-label="Categorías en el gráfico" className="m-0 max-h-72 list-none space-y-1.5 lg:pt-8 overflow-y-auto p-0 pr-1 text-sm">
                  {rows.map((r) => {
                    const visible = !hidden.has(r.id);
                    return (
                      <li key={r.id}>
                        <label className={`flex min-w-0 cursor-pointer items-center gap-2 transition-colors ${visible ? 'text-slate-100' : 'text-slate-400 line-through decoration-slate-600'}`}>
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-indigo-500"
                            checked={visible}
                            onChange={() => hidden.toggle(r.id)}
                          />
                          <span className="truncate">{r.name}</span>
                          {r.progress === undefined && <span className="shrink-0 text-xs text-slate-500">· sin presupuesto</span>}
                        </label>
                      </li>
                    );
                  })}
                </ul>
                <AddBudgetButton onClick={() => setDialog('add')} />
              </div>
            ) : progress.isError ? (
              <p role="alert" className="m-0 rounded-md border border-red-800 bg-red-950/60 px-4 py-3 text-sm text-red-200">
                No se pudieron cargar los presupuestos. Inténtalo de nuevo más tarde.
              </p>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="m-0 text-sm text-slate-400">
                  Aún no hay presupuestos vigentes. Usa «+ añadir» para crear el primero.
                </p>
                <AddBudgetButton onClick={() => setDialog('add')} />
              </div>
            )}
          </section>
        </Reveal>
      )}
      {!budgetsEnabled && (
        <Reveal delay={0.1}>
          <section aria-labelledby="overview-categories" className={`${CARD} flex flex-col justify-center gap-3`}>
            <h2 id="overview-categories" className={CARD_TITLE_CLASS}>Categorías</h2>
            <p className="m-0 text-sm text-slate-400">Crea, renombra o elimina las categorías de tus gastos.</p>
            <div>
              <Button variant="secondary" size="sm" onClick={() => setDialog('edit')}>
                Gestionar categorías
              </Button>
            </div>
          </section>
        </Reveal>
      )}
      <AnimatePresence>
        {picking && <EditExpensePicker key="picker" onClose={() => setPicking(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {dialog === 'edit' && (
          <ManageBudgetsDialog
            key="edit"
            today={today}
            items={progress.items}
            monthSpent={monthSpent}
            nameOf={(id) => nameOf.get(id) ?? '—'}
            budgetsEnabled={budgetsEnabled}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog === 'add' && (
          <BudgetAddDialog key="add" today={today} monthSpent={monthSpent} onClose={() => setDialog(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}
