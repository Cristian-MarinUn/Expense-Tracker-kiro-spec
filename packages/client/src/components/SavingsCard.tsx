// Tarjeta «Ahorro»: solo el espacio del boceto, con barras horizontales vacías y el aviso
// «Próximamente». No hay datos ni API de ahorro, así que no se muestra ninguna cifra.

import { Reveal } from '../viz/Reveal.js';

const SKELETON_WIDTHS = ['72%', '48%', '60%'] as const;

export function SavingsCard() {
  return (
    <Reveal delay={0.15}>
      <section
        aria-labelledby="savings-title"
        className="mb-4 rounded-2xl border border-slate-700/70 bg-slate-900/70 p-5 shadow-lg shadow-black/20 ring-1 ring-white/5"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="savings-title" className="m-0 text-sm font-medium text-slate-300">
            Ahorro
          </h2>
          <span className="rounded-full bg-indigo-950 px-3 py-1 text-xs font-medium text-indigo-200 ring-1 ring-indigo-800">
            Próximamente
          </span>
        </div>
        <div aria-hidden="true" className="space-y-3">
          {SKELETON_WIDTHS.map((width) => (
            <div key={width} className="flex items-center gap-3">
              <div className="h-3 w-16 rounded bg-slate-800" />
              <div className="h-3 flex-1 overflow-hidden rounded-full border border-dashed border-slate-700 bg-slate-900">
                <div className="h-full animate-pulse rounded-full bg-slate-800" style={{ width }} />
              </div>
            </div>
          ))}
        </div>
        <p className="m-0 mt-4 text-sm text-slate-400">
          Las metas de ahorro llegarán más adelante. Todavía no hay nada que registrar aquí.
        </p>
      </section>
    </Reveal>
  );
}
