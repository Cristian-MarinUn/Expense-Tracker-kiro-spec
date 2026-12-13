// Parte alta de la pestaña Gastos: «Dinero restante» con su donut y «Presupuestos» con barras.
// Solo usa datos que la aplicación ya tiene (resumen del mes y presupuestos vigentes).

import { useMemo } from 'react';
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

const CARD = 'rounded-2xl border border-slate-700/70 bg-slate-900/70 p-5 shadow-lg shadow-black/20 ring-1 ring-white/5';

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

  const nameOf = useMemo(
    () => new Map((categories.data ?? []).map((c) => [c.id, c.name])),
    [categories.data],
  );

  // Sin datos del mes no hay nada fiable que dibujar: la lista de gastos de abajo ya informa del error.
  if (!total.isSuccess || !byCategory.isSuccess) return null;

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
          <h2 className="m-0 text-sm font-medium text-slate-300">Dinero restante</h2>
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
          <h2 className="m-0 text-sm font-medium text-slate-300">Gastado este mes</h2>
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

  const bars: Bar[] = progress.items.map((p, i) => {
    const name = nameOf.get(p.budget.categoryId) ?? '—';
    return {
      label: name,
      value: p.spent,
      max: p.budget.limit,
      color: seriesColor(i),
      valueLabel: formatCop(p.spent, { suffix: false }),
      description: `${name}: gastado ${formatCop(p.spent)} de ${formatCop(p.budget.limit)}`,
    };
  });

  return (
    <div className="mb-6 grid gap-4 lg:grid-cols-2" data-testid="expenses-overview">
      <Reveal>
        <section aria-label="Dinero restante" className={`${CARD} flex h-full flex-col-reverse items-center justify-between gap-5 sm:flex-row`}>
          {remainingCard}
        </section>
      </Reveal>
      {hasBudgets && (
        <Reveal delay={0.1}>
          <section aria-labelledby="overview-budgets" className={`${CARD} h-full`}>
            <h2 id="overview-budgets" className="m-0 mb-4 text-sm font-medium text-slate-300">
              Presupuestos
            </h2>
            <BarChart title="Gasto por presupuesto" bars={bars} />
          </section>
        </Reveal>
      )}
    </div>
  );
}
