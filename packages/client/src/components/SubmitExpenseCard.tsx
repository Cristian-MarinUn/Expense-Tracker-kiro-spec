// Tarjeta «Submit Expense»: formulario siempre visible y enlace «editar», que abre una lista corta
// de gastos para elegir cuál modificar y, después, la ventana de edición (mismo ExpenseForm).

import { AnimatePresence } from 'motion/react';
import { useId, useState } from 'react';
import type { Expense } from '@expense-tracker/shared';

import { useCategories, useExpenses } from '../api/index.js';
import { formatCop } from '../viz/currency.js';
import { Reveal } from '../viz/Reveal.js';
import { ExpenseForm } from './ExpenseForm.js';
import { Button, CARD_CLASS, CARD_TITLE_CLASS, Dialog, EMPTY_CLASS } from './ui/index.js';

function EditExpensePicker({ onClose }: { onClose: () => void }) {
  const groupId = useId();
  const categories = useCategories();
  const query = useExpenses({});
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);

  // Todos los gastos cargados (más recientes primero); «Cargar más» trae las páginas siguientes.
  const recent = (query.data?.pages ?? []).flatMap((page) => page.items);
  const selected = recent.find((e) => e.id === chosenId) ?? recent[0];
  const nameOf = (id: string) => (categories.data ?? []).find((c) => c.id === id)?.name ?? '—';

  return (
    <>
      <Dialog title="Editar gasto" size="md" onClose={onClose}>
        {query.isPending ? (
          <p role="status" className={EMPTY_CLASS}>Cargando gastos…</p>
        ) : query.isError && recent.length === 0 ? (
          <p role="alert" className={EMPTY_CLASS}>No se pudieron cargar los gastos. Inténtalo de nuevo.</p>
        ) : recent.length === 0 ? (
          <p role="status" className={EMPTY_CLASS}>Aún no hay gastos registrados.</p>
        ) : (
          <>
            <p id={`${groupId}-hint`} className="mb-3 mt-0 text-sm text-slate-300">
              Elige el gasto que quieres modificar.
            </p>
            <div role="radiogroup" aria-labelledby={`${groupId}-hint`} className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {recent.map((expense) => {
                const active = expense.id === selected?.id;
                return (
                  <label
                    key={expense.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm transition-colors ${
                      active ? 'border-indigo-400 bg-indigo-950/60 text-white' : 'border-slate-700 bg-slate-800/40 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${groupId}-expense`}
                      className="h-4 w-4 accent-indigo-500"
                      checked={active}
                      onChange={() => setChosenId(expense.id)}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">{nameOf(expense.categoryId)}</span>
                    <span className="tabular-nums">{formatCop(expense.amount)}</span>
                    <span className="tabular-nums text-slate-400">{expense.date}</span>
                  </label>
                );
              })}
            </div>
            {query.hasNextPage && (
              <div className="mt-3 text-center">
                <Button variant="secondary" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
                  {query.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
                </Button>
              </div>
            )}
          </>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button disabled={selected === undefined} onClick={() => selected && setEditing(selected)}>
            Editar
          </Button>
        </div>
      </Dialog>
      <AnimatePresence>
        {editing && (
          <Dialog key="edit" title="Editar gasto seleccionado" size="md" onClose={() => setEditing(null)}>
            <ExpenseForm
              expense={editing}
              onSaved={onClose}
              onCancel={() => setEditing(null)}
            />
          </Dialog>
        )}
      </AnimatePresence>
    </>
  );
}

export function SubmitExpenseCard() {
  const [picking, setPicking] = useState(false);
  return (
    <Reveal>
      <section
        aria-labelledby="submit-expense-title"
        className={CARD_CLASS}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="submit-expense-title" lang="en" className={CARD_TITLE_CLASS}>
            Submit Expense
          </h2>
          <Button variant="ghost" size="sm" aria-label="Editar un gasto" onClick={() => setPicking(true)}>
            editar
          </Button>
        </div>
        <ExpenseForm layout="card" resetOnCreate />
      </section>
      <AnimatePresence>{picking && <EditExpensePicker key="picker" onClose={() => setPicking(false)} />}</AnimatePresence>
    </Reveal>
  );
}
