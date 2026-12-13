import { MotionConfig, motion } from 'motion/react';
import { useState, type KeyboardEvent } from 'react';

import { useConfig, useLogout, useMe, useSessionExpiry, useStatus, type AuthUser } from './api/index.js';
import { AuthScreen } from './components/AuthScreen.js';
import { ExpensesHome } from './components/ExpensesHome.js';
import { Button } from './components/ui/index.js';
import { SummaryPanel } from './components/SummaryPanel.js';

type TabId = 'expenses' | 'summary';

/** Los dos botones de la cabecera. Categorías y presupuestos se gestionan desde la tarjeta Presupuestos. */
const TABS: { id: TabId; label: string }[] = [
  { id: 'expenses', label: 'Gastos' },
  { id: 'summary', label: 'Resumen' },
];

function PanelContent({ tab }: { tab: TabId }) {
  return tab === 'expenses' ? <ExpensesHome /> : <SummaryPanel />;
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
  const [current, setCurrent] = useState<TabId>('expenses');

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;
    event.preventDefault();
    const tab = TABS[next];
    if (tab === undefined) return;
    setCurrent(tab.id);
    document.getElementById(`tab-${tab.id}`)?.focus();
  };

  const noticeBase = 'rounded-md border px-4 py-3 text-sm font-medium';
  const noticeError = `${noticeBase} border-red-800 bg-red-950/60 text-red-200`;

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <header className="mb-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <h1
              lang="en"
              className="bg-gradient-to-r from-white to-indigo-300 bg-clip-text text-2xl font-bold tracking-tight text-transparent sm:text-3xl"
            >
              Daily Expense Tracker
            </h1>
            <div>
              <div role="tablist" aria-label="Secciones" className="flex rounded-full bg-slate-900 p-1 ring-1 ring-slate-700">
                {TABS.map((tab, index) => {
                  const active = current === tab.id;
                  return (
                    <button
                      key={tab.id}
                      id={`tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-controls={active ? `panel-${tab.id}` : undefined}
                      tabIndex={active ? 0 : -1}
                      className={`relative rounded-full px-5 py-1.5 text-sm font-medium transition-colors ${
                        active ? 'text-white' : 'text-slate-300 hover:text-white'
                      }`}
                      onClick={() => {
                        setCurrent(tab.id);
                      }}
                      onKeyDown={(e) => {
                        onKeyDown(e, index);
                      }}
                    >
                      {active && (
                        <motion.span
                          layoutId="main-section-pill"
                          className="absolute inset-0 rounded-full bg-indigo-600"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        />
                      )}
                      <span className="relative">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 text-sm text-slate-300">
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
          <section
            id={`panel-${current}`}
            role="tabpanel"
            aria-labelledby={`tab-${current}`}
            className="rounded-md"
          >
            <PanelContent tab={current} />
          </section>
        </main>
      </div>
    </MotionConfig>
  );
}
