import { MotionConfig, motion } from 'motion/react';
import { useState, type KeyboardEvent } from 'react';

import { useConfig, useLogout, useMe, useSessionExpiry, useStatus, type AuthUser } from './api/index.js';
import { AuthScreen } from './components/AuthScreen.js';
import { BudgetManagerView } from './components/BudgetManagerView.js';
import { CategoryManagerView } from './components/CategoryManagerView.js';
import { ExpenseListView } from './components/ExpenseListView.js';
import { ExpensesOverview } from './components/ExpensesOverview.js';
import { Button, EMPTY_CLASS } from './components/ui/index.js';
import { SummaryPanel } from './components/SummaryPanel.js';

type TabId = 'expenses' | 'summary' | 'categories' | 'budgets';

const TABS: { id: TabId; label: string }[] = [
  { id: 'expenses', label: 'Gastos' },
  { id: 'summary', label: 'Resumen' },
  { id: 'categories', label: 'Categorías' },
  { id: 'budgets', label: 'Presupuestos' },
];

type MainSection = 'expenses' | 'income';

const MAIN_SECTIONS: { id: MainSection; label: string }[] = [
  { id: 'expenses', label: 'Gastos' },
  { id: 'income', label: 'Ingresos' },
];

function PanelContent({ tab }: { tab: TabId }) {
  switch (tab) {
    case 'expenses':
      return (
        <>
          <ExpensesOverview />
          <ExpenseListView />
        </>
      );
    case 'summary':
      return <SummaryPanel />;
    case 'categories':
      return <CategoryManagerView />;
    case 'budgets':
      return <BudgetManagerView />;
  }
}

/** Comprueba la sesión: sin ella muestra el acceso; con ella, la aplicación. */
export function App() {
  const me = useMe();
  useSessionExpiry();

  if (me.isPending) {
    return <p className="mx-auto mt-10 max-w-md text-center text-sm text-slate-300">Cargando…</p>;
  }
  if (me.isError) {
    return (
      <p role="alert" className="mx-auto mt-10 max-w-md rounded-md border border-red-800 bg-red-950/60 px-4 py-3 text-sm font-medium text-red-200">
        {me.error.message}
      </p>
    );
  }
  if (me.data === null) return <AuthScreen />;
  return <AppContent user={me.data} />;
}

function AppContent({ user }: { user: AuthUser }) {
  const logout = useLogout();
  const status = useStatus();
  const config = useConfig();
  const [selected, setSelected] = useState<TabId>('expenses');
  const [mainSection, setMainSection] = useState<MainSection>('expenses');

  // Los presupuestos y sus alertas solo se muestran si el servidor los habilita (Req 7).
  // Mientras la configuración no se conoce, se ocultan para evitar un parpadeo.
  const budgetsEnabled = config.data?.budgetsEnabled === true;
  const visibleTabs = TABS.filter((t) => t.id !== 'budgets' || budgetsEnabled);
  const current: TabId = visibleTabs.some((t) => t.id === selected) ? selected : 'expenses';

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % visibleTabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + visibleTabs.length) % visibleTabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = visibleTabs.length - 1;
    else return;
    event.preventDefault();
    const tab = visibleTabs[next];
    if (tab === undefined) return;
    setSelected(tab.id);
    document.getElementById(`tab-${tab.id}`)?.focus();
  };

  const noticeBase = 'rounded-md border px-4 py-3 text-sm font-medium';
  const noticeError = `${noticeBase} border-red-800 bg-red-950/60 text-red-200`;

  return (
    <MotionConfig reducedMotion="user">
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <header className="mb-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h1 className="bg-gradient-to-r from-white to-indigo-300 bg-clip-text text-2xl font-bold tracking-tight text-transparent sm:text-3xl">
            Daily Expense Tracker
          </h1>
          <div role="group" aria-label="Sección principal" className="flex rounded-full bg-slate-900 p-1 ring-1 ring-slate-700">
            {MAIN_SECTIONS.map((section) => {
              const active = mainSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  aria-pressed={active}
                  className={`relative rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                    active ? 'text-white' : 'text-slate-300 hover:text-white'
                  }`}
                  onClick={() => {
                    setMainSection(section.id);
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="main-section-pill"
                      className="absolute inset-0 rounded-full bg-indigo-600"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span className="relative">{section.label}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mb-3 flex items-center justify-end gap-2 text-sm text-slate-300">
          <span className="truncate">{user.email}</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={logout.isPending}
            onClick={() => {
              logout.mutate();
            }}
          >
            Salir
          </Button>
        </div>
        {mainSection === 'expenses' && (
        <nav aria-label="Secciones">
          <div role="tablist" className="flex flex-wrap gap-1 border-b border-slate-700">
            {visibleTabs.map((tab, index) => (
              <button
                key={tab.id}
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={current === tab.id}
                aria-controls={`panel-${tab.id}`}
                tabIndex={current === tab.id ? 0 : -1}
                className={`-mb-px rounded-t-md border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
                  current === tab.id
                    ? 'border-indigo-400 text-indigo-300'
                    : 'border-transparent text-slate-300 hover:border-slate-400 hover:text-slate-100'
                }`}
                onClick={() => {
                  setSelected(tab.id);
                }}
                onKeyDown={(e) => {
                  onKeyDown(e, index);
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </nav>
        )}
      </header>

      <div className="space-y-3 empty:hidden">
        {status.isPending && (
          <p className={`${noticeBase} border-slate-700 bg-slate-900 text-slate-300`}>Cargando…</p>
        )}
        {status.isError && (
          <p role="alert" className={noticeError}>
            {status.error.message}
          </p>
        )}
        {status.data?.dataLoadError && (
          <p
            role="alert"
            className={`${noticeBase} border-amber-700 bg-amber-950/60 text-amber-200 shadow-sm`}
          >
            {status.data.dataLoadError.message}
          </p>
        )}
        {config.isError && (
          <p role="alert" className={noticeError}>
            {config.error.message}
          </p>
        )}
      </div>

      <main className="mt-4 rounded-xl bg-slate-900 p-4 shadow-lg shadow-black/20 ring-1 ring-slate-800 sm:p-6">
        {mainSection === 'expenses' ? (
          <section
            id={`panel-${current}`}
            role="tabpanel"
            aria-labelledby={`tab-${current}`}
            tabIndex={0}
            className="rounded-md"
          >
            <PanelContent tab={current} />
          </section>
        ) : (
          <section aria-label="Ingresos">
            <p className={EMPTY_CLASS}>La sección de ingresos estará disponible próximamente.</p>
          </section>
        )}
      </main>
    </div>
    </MotionConfig>
  );
}
