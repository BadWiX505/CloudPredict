import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { formatPercent } from '../../lib/format';
import { ChartFrame } from './ChartFrame';
import { tooltipStyle, useChartTheme } from './chartTheme';

export interface ScenarioPoint {
  label: string;
  measured: number | null;
  forecast: number | null;
  variant?: number | null;
}

/**
 * Historique récent saisi (t−15 … t) et, si disponibles, la prévision de
 * référence et la prévision de la variante What-if à t+5.
 */
export function ScenarioHistoryChart({ data, showVariant }: { data: ScenarioPoint[]; showVariant?: boolean }) {
  const t = useChartTheme();
  return (
    <ChartFrame
      label="Historique CPU récent du scénario et prévision à +5 minutes"
      height={240}
      caption="Trait plein : mesures saisies ou générées (simulées). Pointillés : réponse du modèle."
    >
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={t.grid} vertical={false} />
        <XAxis dataKey="label" tick={{ fill: t.text }} stroke={t.axis} />
        <YAxis domain={[0, 100]} tick={{ fill: t.text }} stroke={t.axis} unit="%" />
        <Tooltip {...tooltipStyle(t)} formatter={(v, name) => [formatPercent(Number(v)), name]} />
        <Legend wrapperStyle={{ color: t.text }} />
        <Line type="monotone" dataKey="measured" name="CPU mesuré" stroke={t.blue} strokeWidth={2} dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />
        <Line type="linear" dataKey="forecast" name="Prévision (référence)" stroke={t.cyan} strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />
        {showVariant && (
          <Line type="linear" dataKey="variant" name="Prévision (variante)" stroke={t.amber} strokeWidth={2.5} strokeDasharray="2 3" dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />
        )}
      </LineChart>
    </ChartFrame>
  );
}
