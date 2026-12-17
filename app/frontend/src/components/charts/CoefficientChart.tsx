import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import { formatSigned } from '../../lib/format';
import { ChartFrame } from './ChartFrame';
import { tooltipStyle, useChartTheme } from './chartTheme';

/** Barres horizontales divergentes autour de zéro (coefficients positifs / négatifs). */
export function CoefficientChart({ features, weights, standardized }: { features: string[]; weights: number[]; standardized: boolean }) {
  const t = useChartTheme();
  const data = features.map((f, i) => ({ feature: f, weight: weights[i] }));
  const maxAbs = Math.max(1e-9, ...data.map((d) => Math.abs(d.weight)));
  const bound = Number((maxAbs * 1.1).toPrecision(2));

  return (
    <ChartFrame
      label="Coefficients du modèle par feature, positifs à droite et négatifs à gauche de zéro"
      height={Math.max(220, data.length * 30 + 40)}
      caption={
        standardized
          ? 'Coefficients appliqués aux features standardisées : leurs amplitudes sont comparables.'
          : "Coefficients appliqués aux features brutes : leur amplitude dépend de l'unité de chaque feature."
      }
    >
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 0, left: 16 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={t.grid} horizontal={false} />
        <XAxis type="number" domain={[-bound, bound]} tick={{ fill: t.text }} stroke={t.axis} />
        <YAxis type="category" dataKey="feature" width={96} tick={{ fill: t.text, fontSize: 12 }} stroke={t.axis} />
        <Tooltip {...tooltipStyle(t)} cursor={{ fill: t.grid, opacity: 0.4 }} formatter={(v) => [formatSigned(Number(v)), 'Coefficient']} />
        <ReferenceLine x={0} stroke={t.axis} />
        <Bar dataKey="weight" name="Coefficient" maxBarSize={18} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.feature} fill={d.weight >= 0 ? t.blue : t.amber} />
          ))}
        </Bar>
      </BarChart>
    </ChartFrame>
  );
}
