// Gráficos y formato de moneda de la interfaz (viz/).
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AnimatedNumber } from '../src/viz/AnimatedNumber.js';
import { BarChart } from '../src/viz/BarChart.js';
import { formatCop } from '../src/viz/currency.js';
import { DonutChart } from '../src/viz/DonutChart.js';

describe('formatCop', () => {
  it.each([
    [0, '$ 0 cop'],
    [100, '$ 1 cop'],
    [41_600_000, '$ 416.000 cop'],
    [123_456_789_00, '$ 123.456.789 cop'],
    [125_050, '$ 1.250,50 cop'],
    [5, '$ 0,05 cop'],
    [-5_000, '-$ 50 cop'],
  ])('%i céntimos → %s', (cents, expected) => {
    expect(formatCop(cents)).toBe(expected);
  });

  it('puede omitir el sufijo', () => {
    expect(formatCop(41_600_000, { suffix: false })).toBe('$ 416.000');
  });
});

describe('AnimatedNumber', () => {
  it('ofrece a los lectores de pantalla el valor final desde el primer momento', () => {
    render(<AnimatedNumber value={41_600_000} format={formatCop} />);
    expect(screen.getByText('$ 416.000 cop', { selector: '.sr-only' })).toBeTruthy();
  });

  it('la cifra visible está oculta a los lectores de pantalla', () => {
    const { container } = render(<AnimatedNumber value={1000} format={formatCop} />);
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('DonutChart', () => {
  it('describe el gráfico y dibuja un tramo por cada valor positivo', () => {
    const { container } = render(
      <DonutChart
        title="Se ha gastado el 40 %"
        segments={[
          { label: 'Gastado', value: 40, color: '#818cf8' },
          { label: 'Disponible', value: 60, color: '#34d399' },
          { label: 'Vacío', value: 0, color: '#fbbf24' },
        ]}
        center={<span>40 %</span>}
      />,
    );
    expect(screen.getByRole('img', { name: 'Se ha gastado el 40 %' })).toBeTruthy();
    // Una pista de fondo más los dos tramos con valor.
    expect(container.querySelectorAll('circle')).toHaveLength(3);
    expect(screen.getByText('40 %')).toBeTruthy();
  });

  it('sin datos solo dibuja la pista', () => {
    const { container } = render(<DonutChart title="Sin gastos" segments={[]} />);
    expect(container.querySelectorAll('circle')).toHaveLength(1);
  });
});

describe('BarChart', () => {
  const bars = [
    { key: 'b-1', label: 'Comida', value: 98_500, max: 200_000, color: '#818cf8', valueLabel: '$ 985', description: 'Comida: gastado $ 985 cop de $ 2.000 cop' },
    { key: 'b-2', label: 'Ropa', value: 120_000, max: 100_000, color: '#34d399', valueLabel: '$ 1.200', description: 'Ropa: gastado $ 1.200 cop de $ 1.000 cop' },
  ];

  it('es una lista con una descripción textual por barra', () => {
    render(<BarChart title="Gasto por presupuesto" bars={bars} />);
    const list = screen.getByRole('list', { name: 'Gasto por presupuesto' });
    expect(list.querySelectorAll('li')).toHaveLength(2);
    expect(screen.getByText('Comida: gastado $ 985 cop de $ 2.000 cop')).toBeTruthy();
  });

  it('marca en rojo el porcentaje de la barra que supera su límite', () => {
    render(<BarChart title="Gasto por presupuesto" bars={bars} />);
    expect(screen.getByText(/120 %/).className).toContain('text-rose-300');
    expect(screen.getByText('49 %').className).not.toContain('text-rose-300');
  });

  it('dibuja un solo eje con marcas y las barras dentro del mismo área', () => {
    const { container } = render(<BarChart title="Gasto por presupuesto" bars={bars} />);
    for (const tick of ['0 %', '25 %', '50 %', '75 %', '100 %']) {
      expect(screen.getAllByText(tick).length).toBeGreaterThan(0);
    }
    // Las dos barras comparten la misma lista (un único gráfico), no son columnas sueltas.
    expect(container.querySelectorAll('ul')).toHaveLength(1);
    expect(screen.getByText('Comida')).toBeTruthy();
  });
});
