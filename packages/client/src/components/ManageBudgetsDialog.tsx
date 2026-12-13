// Ventana «editar» de la tarjeta Presupuestos: tres secciones internas. «Presupuestos» lista TODOS
// los vigentes con Editar y Eliminar; «Categorías» y «Todos los periodos» reutilizan las vistas de
// gestión completas que ya existían (categorías; presupuestos de cualquier periodo y alertas).

import { AnimatePresence } from 'motion/react';
import { useId, useState, type KeyboardEvent } from 'react';
import type { Budget, Money } from '@expense-tracker/shared';

import type { BudgetProgress } from '../api/index.js';
import { formatCop } from '../viz/currency.js';
import { BudgetEditDialog, DeleteBudgetDialog } from './BudgetDialogs.js';
import { BudgetManagerView } from './BudgetManagerView.js';
import { CategoryManagerView } from './CategoryManagerView.js';
import { Button, Dialog, EMPTY_CLASS } from './ui/index.js';

type SectionId = 'budgets' | 'categories' | 'all';

const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'budgets', label: 'Presupuestos' },
  { id: 'categories', label: 'Categorías' },
  { id: 'all', label: 'Todos los periodos' },
];

export interface ManageBudgetsDialogProps {
  today: string;
  items: BudgetProgress[];
  monthSpent: ReadonlyMap<string, Money>;
  nameOf: (categoryId: string) => string;
  /** Con los presupuestos desactivados solo se ofrece la gestión de categorías. */
  budgetsEnabled: boolean;
  onClose: () => void;
}

export function ManageBudgetsDialog({ today, items, monthSpent, nameOf, budgetsEnabled, onClose }: ManageBudgetsDialogProps) {
  const uid = useId();
  const sections = budgetsEnabled ? SECTIONS : SECTIONS.filter((s) => s.id === 'categories');
  const [section, setSection] = useState<SectionId>(budgetsEnabled ? 'budgets' : 'categories');
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Budget | null>(null);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % sections.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + sections.length) % sections.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = sections.length - 1;
    else return;
    event.preventDefault();
    const target = sections[next];
    if (target === undefined) return;
    setSection(target.id);
    document.getElementById(`${uid}-tab-${target.id}`)?.focus();
  }

  return (
    <>
      <Dialog title={budgetsEnabled ? 'Gestionar presupuestos y categorías' : 'Gestionar categorías'} size="lg" onClose={onClose}>
        <div role="tablist" aria-label="Qué quieres gestionar" className="mb-4 flex flex-wrap gap-1 border-b border-slate-700">
          {sections.map((s, index) => (
            <button
              key={s.id}
              id={`${uid}-tab-${s.id}`}
              type="button"
              role="tab"
              aria-selected={section === s.id}
              aria-controls={section === s.id ? `${uid}-panel-${s.id}` : undefined}
              tabIndex={section === s.id ? 0 : -1}
              onClick={() => setSection(s.id)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
                section === s.id
                  ? 'border-indigo-400 text-indigo-300'
                  : 'border-transparent text-slate-300 hover:border-slate-400 hover:text-slate-100'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div id={`${uid}-panel-${section}`} role="tabpanel" aria-labelledby={`${uid}-tab-${section}`}>
          {section === 'budgets' && (
            items.length === 0 ? (
              <p className={EMPTY_CLASS}>Aún no hay presupuestos vigentes. Usa «+ añadir» en la tarjeta para crear el primero.</p>
            ) : (
              <ul aria-label="Presupuestos vigentes" className="m-0 max-h-80 list-none space-y-2 overflow-y-auto p-0">
                {items.map(({ budget, spent }) => {
                  const name = nameOf(budget.categoryId);
                  const remaining = budget.limit - spent;
                  return (
                    <li
                      key={budget.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-slate-700 bg-slate-800/40 px-4 py-3 text-sm"
                    >
                      <span className="min-w-0 flex-1 truncate font-medium text-slate-100">{name}</span>
                      <span className="tabular-nums text-slate-300">Límite {formatCop(budget.limit)}</span>
                      <span className={`tabular-nums ${remaining < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                        Restante {formatCop(remaining)}
                      </span>
                      <span className="flex gap-1">
                        <Button variant="ghost" size="sm" aria-label={`Editar presupuesto de ${name}`} onClick={() => setEditing(budget.categoryId)}>
                          Editar
                        </Button>
                        <Button variant="dangerGhost" size="sm" aria-label={`Eliminar presupuesto de ${name}`} onClick={() => setDeleting(budget)}>
                          Eliminar
                        </Button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )
          )}
          {section === 'categories' && <CategoryManagerView />}
          {section === 'all' && <BudgetManagerView />}
        </div>
      </Dialog>

      <AnimatePresence>
        {editing !== null && (
          <BudgetEditDialog
            key="edit"
            today={today}
            items={items}
            monthSpent={monthSpent}
            initialCategoryId={editing}
            onClose={() => setEditing(null)}
          />
        )}
        {deleting && (
          <DeleteBudgetDialog
            key="delete"
            budget={deleting}
            categoryName={nameOf(deleting.categoryId)}
            onClose={() => setDeleting(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
