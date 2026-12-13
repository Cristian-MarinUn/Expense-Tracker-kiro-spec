// Listado de gastos con filtros, búsqueda y acciones de alta/edición/borrado (Req 5.1–5.7).

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  formatCents,
  validateExpenseFilter,
  type Expense,
  type ExpenseFilter,
} from '@expense-tracker/shared';

import { apiErrorMessages, useCategories, useExpenses } from '../api/index.js';
import { useDebouncedValue } from '../useDebouncedValue.js';
import { formatCop } from '../viz/currency.js';
import { DeleteConfirmDialog } from './DeleteConfirmDialog.js';
import { ExpenseForm } from './ExpenseForm.js';
import {
  Button,
  EMPTY_CLASS,
  ERROR_BOX_CLASS,
  Input,
  LABEL_CLASS,
  Select,
} from './ui/index.js';

/** Espera tras la última tecla antes de consultar la búsqueda. */
export const SEARCH_DEBOUNCE_MS = 275;

export const NO_MATCHES_MESSAGE = 'No hay gastos que coincidan con los criterios aplicados.';

type Editing = { kind: 'edit'; expense: Expense } | null;

export function ExpenseListView() {
  const ids = { cat: useId(), from: useId(), to: useId(), search: useId() };
  const categories = useCategories();

  const [categoryId, setCategoryId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  // El campo responde al instante, pero la consulta (y su validación) espera a que se deje de escribir.
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const [editing, setEditing] = useState<Editing>(null);
  const editBoxRef = useRef<HTMLDivElement>(null);
  const lastEditedId = useRef<string | null>(null);

  // Al abrir la edición el foco pasa al formulario; al cerrarla vuelve al botón «Editar» de su fila.
  useEffect(() => {
    if (editing) {
      lastEditedId.current = editing.expense.id;
      editBoxRef.current?.focus();
    } else if (lastEditedId.current !== null) {
      const id = lastEditedId.current;
      lastEditedId.current = null;
      document.querySelector<HTMLElement>(`[data-edit-id="${id}"]`)?.focus();
    }
  }, [editing]);
  const [deleting, setDeleting] = useState<Expense | null>(null);

  const draft: ExpenseFilter = useMemo(() => {
    const f: ExpenseFilter = {};
    if (categoryId) f.categoryId = categoryId;
    if (dateFrom) f.dateFrom = dateFrom;
    if (dateTo) f.dateTo = dateTo;
    if (debouncedSearch) f.search = debouncedSearch;
    return f;
  }, [categoryId, dateFrom, dateTo, debouncedSearch]);

  const validation = useMemo(() => validateExpenseFilter(draft), [draft]);
  const filterErrors = validation.ok ? [] : validation.errors.map((e) => e.message);

  // Último filtro válido: si el borrador es inválido, se sigue consultando con este (Req 5.4, 5.5).
  const [lastValid, setLastValid] = useState<ExpenseFilter>({});
  if (validation.ok && JSON.stringify(validation.value) !== JSON.stringify(lastValid)) {
    setLastValid(validation.value);
  }
  const appliedFilter = validation.ok ? validation.value : lastValid;

  const query = useExpenses(appliedFilter);

  // Último listado recibido (todas las páginas cargadas), para conservarlo si una consulta falla.
  const received = useMemo(() => query.data?.pages.flatMap((p) => p.items), [query.data]);
  const [lastList, setLastList] = useState<Expense[]>([]);
  if (received && !query.isPlaceholderData && received !== lastList) {
    setLastList(received);
  }
  const list = received ?? lastList;

  const categoryNames = useMemo(
    () => new Map((categories.data ?? []).map((c) => [c.id, c.name])),
    [categories.data],
  );
  const nameOf = (id: string) => categoryNames.get(id) ?? '—';

  const serverErrors = query.isError ? apiErrorMessages(query.error) : [];
  const errors = [...filterErrors, ...serverErrors];
  const hasCriteria = Object.keys(appliedFilter).length > 0;

  return (
    <section aria-labelledby={ids.cat + '-title'}>
      <h2 id={ids.cat + '-title'} className="sr-only">Gastos</h2>

      {editing && (
        <div ref={editBoxRef} tabIndex={-1} className="outline-none">
          <ExpenseForm
            expense={editing.expense}
            onSaved={() => setEditing(null)}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}

      <form
        role="search"
        aria-label="Filtros de gastos"
        onSubmit={(e) => e.preventDefault()}
        className="mb-4 grid gap-3 rounded-lg bg-slate-800/50 p-4 ring-1 ring-slate-700 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div>
          <label htmlFor={ids.cat} className={LABEL_CLASS}>Categoría</label>
          <Select id={ids.cat} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Todas</option>
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor={ids.from} className={LABEL_CLASS}>Desde</label>
          <Input
            id={ids.from}
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor={ids.to} className={LABEL_CLASS}>Hasta</label>
          <Input
            id={ids.to}
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor={ids.search} className={LABEL_CLASS}>Buscar en la descripción</label>
          <Input
            id={ids.search}
            type="search"
            value={search}
            aria-invalid={filterErrors.length > 0 && !validation.ok}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </form>

      {errors.length > 0 && (
        <div role="alert" className={`${ERROR_BOX_CLASS} mb-3 rounded-md border border-red-800 bg-red-950/60 px-3 py-2`}>
          {errors.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      )}

      <div aria-busy={query.isFetching} className="aria-busy:opacity-70">
        {query.isPending && !query.data && lastList.length === 0 ? (
          <p role="status" className={EMPTY_CLASS}>Cargando gastos…</p>
        ) : list.length === 0 ? (
          <p role="status" className={EMPTY_CLASS}>
            {hasCriteria ? NO_MATCHES_MESSAGE : 'Aún no hay gastos registrados.'}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg ring-1 ring-slate-700">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <caption className="sr-only">Listado de gastos</caption>
              <thead className="bg-slate-800/50 text-left text-xs font-semibold uppercase tracking-wide text-slate-300">
                <tr>
                  <th scope="col" className="px-4 py-3">Fecha</th>
                  <th scope="col" className="px-4 py-3">Categoría</th>
                  <th scope="col" className="px-4 py-3">Descripción</th>
                  <th scope="col" className="px-4 py-3 text-right">Monto</th>
                  <th scope="col" className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {list.map((expense) => (
                  <tr key={expense.id} className="animate-row-in transition-colors hover:bg-slate-800/60">
                    <td className="whitespace-nowrap px-4 py-3">{expense.date}</td>
                    <td className="px-4 py-3">{nameOf(expense.categoryId)}</td>
                    <td className="px-4 py-3 text-slate-300">{expense.description}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">
                      {formatCop(expense.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        data-edit-id={expense.id}
                        aria-label={`Editar gasto del ${expense.date} por ${formatCents(expense.amount)}`}
                        onClick={() => setEditing({ kind: 'edit', expense })}
                      >
                        Editar
                      </Button>{' '}
                      <Button
                        variant="dangerGhost"
                        size="sm"
                        aria-label={`Eliminar gasto del ${expense.date} por ${formatCents(expense.amount)}`}
                        onClick={() => setDeleting(expense)}
                      >
                        Eliminar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {query.hasNextPage && (
          <div className="mt-3 text-center">
            <Button
              variant="secondary"
              onClick={() => void query.fetchNextPage()}
              disabled={query.isFetchingNextPage}
            >
              {query.isFetchingNextPage ? 'Cargando…' : 'Cargar más'}
            </Button>
          </div>
        )}
      </div>

      {deleting &&
        // En un portal para que su capa fija no dependa de las transformaciones del diálogo que lo contiene.
        createPortal(
          <DeleteConfirmDialog
            expense={deleting}
            categoryName={nameOf(deleting.categoryId)}
            onClose={() => setDeleting(null)}
            onDeleted={() => setDeleting(null)}
          />,
          document.body,
        )}
    </section>
  );
}
