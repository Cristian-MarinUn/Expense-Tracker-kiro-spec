// Pantalla principal de la pestaña Gastos, con la estructura del boceto: formulario, dinero
// restante, presupuestos, ahorro y el botón «Ver gastos», que abre el listado completo.

import { AnimatePresence } from 'motion/react';
import { useState } from 'react';

import { ExpenseListView } from './ExpenseListView.js';
import { ExpensesOverview } from './ExpensesOverview.js';
import { SavingsCard } from './SavingsCard.js';
import { SubmitExpenseCard } from './SubmitExpenseCard.js';
import { Button, Dialog } from './ui/index.js';

export function ExpensesHome() {
  const [viewing, setViewing] = useState(false);
  return (
    <div className="space-y-4">
      <SubmitExpenseCard />
      <ExpensesOverview />
      <SavingsCard />
      <div className="pt-2 text-center">
        <Button className="px-8" onClick={() => setViewing(true)}>
          Ver gastos
        </Button>
      </div>
      <AnimatePresence>
        {viewing && (
          <Dialog key="list" title="Gastos registrados" size="lg" onClose={() => setViewing(false)}>
            <ExpenseListView />
          </Dialog>
        )}
      </AnimatePresence>
    </div>
  );
}
