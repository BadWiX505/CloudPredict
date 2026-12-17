import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import { formatPercent } from '../../lib/format';
import { ChartFrame } from './ChartFrame';
import { tooltipStyle, useChartTheme } from './chartTheme';

export interface CpuComparisonDatum {
  name: string;
  current: number;
  /** null si la prévision est absente : aucune barre n'est dessinée. */
  predicted: number | null;
}

export function CpuComparisonChart({ data, threshold }: { data: CpuComparisonDatum[]; threshold: number }) {
  const t = useChartTheme();
  return (
    <ChartFrame
      label="Comparaison du CPU actuel et du CPU prédit à +5 minutes pour chaque VM"
      height={300}
      caption="Une barre « prédit » absente signifie qu'aucune prévision n'est disponible pour cette VM."
    >
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }} barGap={2}>
        <CartesianGrid strokeDasharray="3 3" stroke={t.grid} vertical={false} />
        <XAxis dataKey="name" tick={{ fill: t.text }} stroke={t.axis} interval={0} angle={-30} textAnchor="end" height={56} />
        <YAxis domain={[0, 100]} tick={{ fill: t.text }} stroke={t.axis} unit="%" />
        <Tooltip
          {...tooltipStyle(t)}
          cursor={{ fill: t.grid, opacity: 0.4 }}
          formatter={(v, name) => [v === null || v === undefined ? 'Indisponible' : formatPercent(Number(v)), name]}
        />
        <Legend wrapperStyle={{ color: t.text }} />
        <ReferenceLine y={threshold} stroke={t.red} strokeDasharray="4 4" label={{ value: `Seuil ${threshold} %`, fill: t.red, fontSize: 11, position: 'insideTopRight' }} />
        <Bar dataKey="current" name="CPU actuel" fill={t.blue} radius={[3, 3, 0, 0]} maxBarSize={28} />
        <Bar dataKey="predicted" name="CPU prédit (+5 min)" fill={t.cyan} radius={[3, 3, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ChartFrame>
  );
}
