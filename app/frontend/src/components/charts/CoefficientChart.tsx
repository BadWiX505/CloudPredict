import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import { formatSigned } from '../../lib/format';
import { ChartFrame } from './ChartFrame';
import { tooltipStyle, useChartTheme } from './chartTheme';

/**
 * Barres horizontales divergentes autour de zéro (coefficients positifs / négatifs).
 * Au-delà de `maxBars` termes (ex. modèle polynomial), seuls les plus grands
 * |w| sont tracés ; la table des coefficients reste complète.
 */
export function CoefficientChart({
  features,
  weights,
  standardized,
  maxBars = 20,
}: {
  features: string[];
  weights: number[];
  standardized: boolean;
  maxBars?: number;
}) {
  const t = useChartTheme();
  const all = features.map((f, i) => ({ feature: f, weight: weights[i] }));
  const truncated = all.length > maxBars;
  const data = truncated ? [...all].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, maxBars) : all;
  const maxAbs = Math.max(1e-9, ...data.map((d) => Math.abs(d.weight)));
  const bound = Number((maxAbs * 1.1).toPrecision(2));
  const longest = Math.max(0, ...data.map((d) => d.feature.length));
  const axisWidth = Math.min(220, Math.max(96, longest * 7));

  const scale = standardized
    ? 'Coefficients appliqués aux features standardisées : leurs amplitudes sont comparables.'
    : "Coefficients appliqués aux features brutes : leur amplitude dépend de l'unité de chaque feature.";

  return (
    <ChartFrame
      label="Coefficients du modèle par feature, positifs à droite et négatifs à gauche de zéro"
      height={Math.max(220, data.length * 30 + 40)}
      caption={truncated ? `${scale} Seuls les ${maxBars} plus grands |w| sur ${all.length} termes sont tracés ; voir la table complète.` : scale}
    >
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 0, left: 16 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={t.grid} horizontal={false} />
        <XAxis type="number" domain={[-bound, bound]} ticks={[-bound, -bound / 2, 0, bound / 2, bound]} tickFormatter={(v: number) => String(Number(v.toPrecision(2)))} tick={{ fill: t.text }} stroke={t.axis} />
        <YAxis type="category" dataKey="feature" width={axisWidth} tick={{ fill: t.text, fontSize: 12 }} stroke={t.axis} />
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
