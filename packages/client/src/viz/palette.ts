// Colores de las series de los gráficos: tonos claros sobre fondo oscuro (contraste ≥ 4,5:1 sobre slate-900).

export const SERIES_COLORS = [
  '#818cf8', // indigo-400
  '#34d399', // emerald-400
  '#fbbf24', // amber-400
  '#f472b6', // pink-400 (el rosa rojizo queda reservado para «superado»)
  '#38bdf8', // sky-400
  '#c084fc', // violet-400
] as const;

export function seriesColor(index: number): string {
  return SERIES_COLORS[index % SERIES_COLORS.length] ?? '#818cf8';
}
