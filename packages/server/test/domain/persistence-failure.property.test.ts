import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ErrorCode, type Result } from '@expense-tracker/shared';
import { FailingRepository, WRITE_METHODS } from '../../src/persistence/memory/index.js';
import { SEED, TODAY, createServices, dump, type Repos } from '../helpers/services.js';

type Services = ReturnType<typeof createServices>;
type Ids = { expense: string; category: string; budget: string };
type Op = { name: string; code: ErrorCode; run: (s: Services, ids: Ids) => Result<unknown> };

const january = { periodType: 'custom' as const, periodStart: '2025-01-01', periodEnd: '2025-01-31' };

const OPS: Op[] = [
  {
    name: 'crear gasto',
    code: ErrorCode.EXPENSE_SAVE_FAILED,
    run: (s) => s.expenses.create({ amount: '1', categoryId: SEED.id, date: TODAY }),
  },
  {
    name: 'editar gasto',
    code: ErrorCode.EXPENSE_SAVE_FAILED,
    run: (s, i) => s.expenses.update(i.expense, { amount: '2', categoryId: SEED.id, date: TODAY }),
  },
  { name: 'eliminar gasto', code: ErrorCode.EXPENSE_DELETE_FAILED, run: (s, i) => s.expenses.delete(i.expense) },
  { name: 'crear categoría', code: ErrorCode.PERSISTENCE_FAILED, run: (s) => s.categories.create('Nueva') },
  { name: 'renombrar categoría', code: ErrorCode.PERSISTENCE_FAILED, run: (s, i) => s.categories.rename(i.category, 'Otra') },
  { name: 'eliminar categoría', code: ErrorCode.PERSISTENCE_FAILED, run: (s, i) => s.categories.delete(i.category) },
  {
    name: 'crear presupuesto',
    code: ErrorCode.PERSISTENCE_FAILED,
    run: (s) =>
      s.budgets.create({ limit: '5', categoryId: SEED.id, periodType: 'custom', periodStart: '2025-02-01', periodEnd: '2025-02-02' }),
  },
  {
    name: 'editar presupuesto',
    code: ErrorCode.PERSISTENCE_FAILED,
    run: (s, i) => s.budgets.update(i.budget, { limit: '9', categoryId: SEED.id, ...january }),
  },
  { name: 'eliminar presupuesto', code: ErrorCode.PERSISTENCE_FAILED, run: (s, i) => s.budgets.delete(i.budget) },
];

function servicesWith(failing: FailingRepository) {
  return createServices({
    wrap: (r: Repos) => ({
      expenses: failing.wrap(r.expenses),
      categories: failing.wrap(r.categories),
      budgets: failing.wrap(r.budgets),
    }),
  });
}

// Property 20: un fallo de persistencia conserva el estado previo. Validates: Requirements 1.3, 3.6, 8.4
describe('Property 20: fallos de persistencia', () => {
  it.each(OPS.map((op) => [op.name, op] as const))('%s: un fallo al escribir → error y sin cambios', (_name, op) => {
    let injected = 0;
    // Se prueba cada método de escritura, y también el fallo en la n-ésima escritura de cualquier tipo.
    const scenarios = fc.oneof(
      fc.constantFrom(...WRITE_METHODS).map((m) => ({ methods: [m], call: 1 })),
      fc.integer({ min: 1, max: 3 }).map((call) => ({ methods: WRITE_METHODS, call })),
    );
    fc.assert(
      fc.property(scenarios, ({ methods, call }) => {
        const failing = new FailingRepository({ methods });
        const s = servicesWith(failing);
        // Estado inicial sin fallos: un gasto, una categoría vacía y un presupuesto.
        const e = s.expenses.create({ amount: '1', categoryId: SEED.id, date: TODAY });
        const c = s.categories.create('Vacía');
        const b = s.budgets.create({ limit: '5', categoryId: SEED.id, ...january });
        if (!e.ok || !c.ok || !b.ok) throw new Error('preparación fallida');

        failing.reset(call); // falla la llamada número `call` dentro de la operación
        const before = dump(s.store);
        const r = op.run(s, { expense: e.value.id, category: c.value.id, budget: b.value.id });

        if (failing.failureCount === 0) {
          // La operación no llega a esa escritura: debe haber tenido éxito.
          expect(r.ok).toBe(true);
          return;
        }
        injected++;
        expect(r).toEqual({ ok: false, errors: [expect.objectContaining({ code: op.code })] });
        expect(dump(s.store)).toEqual(before);
      }),
    );
    expect(injected).toBeGreaterThan(0);
  });

  it('un fallo de lectura se traduce en DATA_READ_FAILED', () => {
    const failing = new FailingRepository({ methods: ['query', 'findById', 'list', 'sumByCategoryInPeriod'] });
    const s = servicesWith(failing);
    const calls: (() => Result<unknown>)[] = [
      () => s.expenses.list(),
      () => s.expenses.get('x'),
      () => s.categories.list(),
      () => s.budgets.list(),
      () => s.summary.totalForPeriod({ type: 'day' }),
      () => s.budgets.evaluateAlerts({ type: 'day', start: TODAY, end: TODAY }),
    ];
    for (const call of calls) {
      failing.reset(1);
      const r = call();
      expect(!r.ok && r.errors.map((x) => x.code)).toEqual([ErrorCode.DATA_READ_FAILED]);
    }
  });
});
