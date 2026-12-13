// Ventanas de los presupuestos de la pestaña Gastos: editar el límite de uno existente, añadir uno
// nuevo (creando la categoría si hace falta) y confirmar su borrado. Usan los mismos endpoints y
// la misma validación que la gestión completa de la pestaña Presupuestos.

import { useState, type FormEvent } from 'react';
import {
  parseAmount,
  resolvePeriod,
  validateBudgetInput,
  validateCategoryName,
  formatCents,
  type Budget,
  type BudgetInput,
  type Category,
  type Money,
} from '@expense-tracker/shared';

import {
  apiErrorMessages,
  useCategories,
  useCreateBudget,
  useCreateCategory,
  useDeleteBudget,
  useUpdateBudget,
  type BudgetProgress,
} from '../api/index.js';
import { formatCop } from '../viz/currency.js';
import { Button, Dialog, ERROR_BOX_CLASS, Input, LABEL_CLASS, Select } from './ui/index.js';

/** Presupuesto mensual del mes de `today`: periodo y entrada lista para validar. */
function monthInput(limit: string, categoryId: string, today: string): BudgetInput | null {
  const period = resolvePeriod({ type: 'month', referenceDate: today });
  if (!period.ok) return null;
  return { limit, categoryId, periodType: 'month', periodStart: period.value.start, periodEnd: period.value.end };
}

/** «Restante $ X cop» del límite escrito, o nada si el límite aún no es un monto válido. */
function Remaining({ limit, spent }: { limit: string; spent: Money }) {
  const parsed = parseAmount(limit);
  if (limit.trim() === '' || !parsed.ok) return null;
  const remaining = parsed.value - spent;
  return (
    <p className={`m-0 text-sm font-semibold tabular-nums ${remaining < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
      Restante {formatCop(remaining)}
    </p>
  );
}

function Errors({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  return (
    <div role="alert" className={ERROR_BOX_CLASS}>
      {messages.map((m) => (
        <p key={m}>{m}</p>
      ))}
    </div>
  );
}

export interface BudgetEditDialogProps {
  today: string;
  /** Presupuestos vigentes con lo gastado en cada uno. */
  items: BudgetProgress[];
  /** Gasto del mes por categoría, para categorías que aún no tienen presupuesto. */
  monthSpent: ReadonlyMap<string, Money>;
  /** Categoría con la que se abre la ventana (por defecto, la del primer presupuesto). */
  initialCategoryId?: string;
  onClose: () => void;
}

export function BudgetEditDialog({ today, items, monthSpent, initialCategoryId, onClose }: BudgetEditDialogProps) {
  const categories = useCategories();
  const createBudget = useCreateBudget();
  const updateBudget = useUpdateBudget();
  const list = categories.data ?? [];

  const existing = (categoryId: string): BudgetProgress | undefined =>
    items.find((p) => p.budget.categoryId === categoryId);
  const initialId = initialCategoryId ?? items[0]?.budget.categoryId ?? list[0]?.id ?? '';
  const [chosenId, setCategoryId] = useState('');
  // Si las categorías llegaron después de abrir la ventana, se parte de la primera disponible.
  const categoryId = chosenId !== '' ? chosenId : initialId;
  const [limit, setLimit] = useState(() => {
    const current = existing(initialId);
    return current ? formatCents(current.budget.limit) : '';
  });
  const [errors, setErrors] = useState<string[]>([]);
  const saving = createBudget.isPending || updateBudget.isPending;

  const current = existing(categoryId);
  const spent = current ? current.spent : (monthSpent.get(categoryId) ?? 0);

  function changeCategory(id: string): void {
    setCategoryId(id);
    setErrors([]);
    const budget = existing(id);
    setLimit(budget ? formatCents(budget.budget.limit) : '');
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrors([]);
    if (categoryId === '') {
      setErrors(['Seleccione una categoría.']);
      return;
    }
    const input: BudgetInput | null = current
      ? { limit, categoryId, periodType: current.budget.periodType, periodStart: current.budget.periodStart, periodEnd: current.budget.periodEnd }
      : monthInput(limit, categoryId, today);
    if (input === null) return;
    const validation = validateBudgetInput(input);
    if (!validation.ok) {
      setErrors(validation.errors.map((e) => e.message));
      return;
    }
    const options = {
      onSuccess: onClose,
      onError: (error: unknown) => {
        setErrors(apiErrorMessages(error));
      },
    };
    if (current) updateBudget.mutate({ id: current.budget.id, input }, options);
    else createBudget.mutate(input, options);
  }

  return (
    <Dialog title="Editar presupuesto" size="md" onClose={onClose} dismissible={!saving}>
      <form onSubmit={submit} noValidate aria-label="Editar presupuesto" className="space-y-4">
        <div>
          <label htmlFor="budget-edit-category" className={LABEL_CLASS}>Categoría</label>
          <Select id="budget-edit-category" value={categoryId} onChange={(e) => changeCategory(e.target.value)}>
            {list.map((c: Category) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor="budget-edit-limit" className={LABEL_CLASS}>Monto límite</label>
          <Input
            id="budget-edit-limit"
            type="text"
            inputMode="decimal"
            value={limit}
            onChange={(e) => {
              setLimit(e.target.value);
              setErrors([]);
            }}
          />
        </div>
        <Remaining limit={limit} spent={spent} />
        <Errors messages={errors} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export interface BudgetAddDialogProps {
  today: string;
  monthSpent: ReadonlyMap<string, Money>;
  onClose: () => void;
}

export function BudgetAddDialog({ today, monthSpent, onClose }: BudgetAddDialogProps) {
  const categories = useCategories();
  const createCategory = useCreateCategory();
  const createBudget = useCreateBudget();
  const [name, setName] = useState('');
  const [limit, setLimit] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const match = (categories.data ?? []).find(
    (c) => c.name.trim().toLocaleLowerCase('es') === name.trim().toLocaleLowerCase('es'),
  );
  const spent = match ? (monthSpent.get(match.id) ?? 0) : 0;

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setErrors([]);
    if (saving) return;
    if (!match) {
      const nameCheck = validateCategoryName(name);
      if (!nameCheck.ok) {
        setErrors(nameCheck.errors.map((e) => e.message));
        return;
      }
    }
    // Se valida el límite antes de crear la categoría, para no dejar una categoría huérfana.
    const draft = monthInput(limit, match?.id ?? 'pendiente', today);
    if (draft === null) return;
    const check = validateBudgetInput(draft);
    if (!check.ok) {
      const real = check.errors.filter((e) => e.field !== 'categoryId');
      if (real.length > 0) {
        setErrors(real.map((e) => e.message));
        return;
      }
    }
    setSaving(true);
    let createdCategory = false;
    try {
      const category = match ?? (await createCategory.mutateAsync(name.trim()));
      createdCategory = match === undefined;
      const input = monthInput(limit, category.id, today);
      if (input !== null) await createBudget.mutateAsync(input);
      onClose();
    } catch (error) {
      const messages = apiErrorMessages(error);
      setErrors(createdCategory ? ['La categoría se creó, pero falta guardar el presupuesto. Vuelve a pulsar Guardar.', ...messages] : messages);
      setSaving(false);
    }
  }

  return (
    <Dialog title="Añadir presupuesto" size="md" onClose={onClose} dismissible={!saving}>
      <form onSubmit={(e) => void submit(e)} noValidate aria-label="Añadir presupuesto" className="space-y-4">
        <div>
          <label htmlFor="budget-add-name" className={LABEL_CLASS}>Ingrese el nombre</label>
          <Input
            id="budget-add-name"
            type="text"
            list="budget-add-names"
            autoComplete="off"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErrors([]);
            }}
          />
          <datalist id="budget-add-names">
            {(categories.data ?? []).map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
          {name.trim() !== '' && !match && (
            <p className="m-0 mt-1 text-xs text-slate-400">Se creará la categoría «{name.trim()}».</p>
          )}
        </div>
        <div>
          <label htmlFor="budget-add-limit" className={LABEL_CLASS}>Monto límite</label>
          <Input
            id="budget-add-limit"
            type="text"
            inputMode="decimal"
            value={limit}
            onChange={(e) => {
              setLimit(e.target.value);
              setErrors([]);
            }}
          />
        </div>
        <Remaining limit={limit} spent={spent} />
        <Errors messages={errors} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export interface DeleteBudgetDialogProps {
  budget: Budget;
  categoryName: string;
  onClose: () => void;
}

/** Confirmación de borrado de un presupuesto (el diálogo de gastos existente solo sirve para gastos). */
export function DeleteBudgetDialog({ budget, categoryName, onClose }: DeleteBudgetDialogProps) {
  const mutation = useDeleteBudget();
  const errors = mutation.isError ? apiErrorMessages(mutation.error) : [];
  return (
    <Dialog title="Eliminar presupuesto" size="md" onClose={onClose} dismissible={!mutation.isPending}>
      <p className="mb-4 text-sm text-slate-300">
        ¿Desea eliminar el presupuesto de <strong className="text-slate-100">{categoryName}</strong> ({formatCop(budget.limit)})?
        Los gastos no se borran.
      </p>
      <Errors messages={errors} />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>Cancelar</Button>
        <Button
          variant="danger"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate(budget.id, { onSuccess: onClose })}
        >
          {mutation.isPending ? 'Eliminando…' : 'Eliminar'}
        </Button>
      </div>
    </Dialog>
  );
}
