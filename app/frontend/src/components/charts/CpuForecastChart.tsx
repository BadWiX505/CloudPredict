import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts';
import type { MetricPoint, Prediction } from '../../types/api';
import { formatPercent } from '../../lib/format';
import { formatUtcDateTime, formatUtcTime, toEpochMs } from '../../lib/time';
import { ChartFrame } from './ChartFrame';
import { tooltipStyle, useChartTheme } from './chartTheme';

interface Row {
  t: number;
  history: number | null;
  forecast: number | null;
}

/**
 * Historique CPU (trait continu) + segment de prévision (pointillés, autre
 * couleur) reliant la dernière mesure au point prédit à +5 min.
 * Sans prévision, seul l'historique est tracé.
 */
export function CpuForecastChart({ points, prediction, threshold, label = 'Historique du CPU et prévision à +5 minutes' }: { points: MetricPoint[]; prediction: Prediction | null; threshold?: number; label?: string }) {
  const t = useChartTheme();
  const rows: Row[] = points.map((p) => ({ t: toEpochMs(p.timestamp), history: p.cpu_usage, forecast: null }));
  if (prediction && rows.length > 0) {
    const last = rows[rows.length - 1];
    last.forecast = last.history;
    rows.push({ t: toEpochMs(prediction.target_timestamp), history: null, forecast: prediction.predicted_cpu });
  }

  return (
    <ChartFrame
      label={label}
      caption={
        prediction
          ? 'Trait plein : mesures simulées. Pointillés : prévision du modèle à +5 min. Heures en UTC.'
          : 'Trait plein : mesures simulées. Aucune prévision disponible. Heures en UTC.'
      }
    >
      <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={t.grid} vertical={false} />
        <XAxis
          dataKey="t"
          type="number"
          scale="time"
          domain={['dataMin', 'dataMax']}
          tickFormatter={(v: number) => formatUtcTime(new Date(v).toISOString())}
          tick={{ fill: t.text }}
          stroke={t.axis}
        />
        <YAxis domain={[0, 100]} tick={{ fill: t.text }} stroke={t.axis} unit="%" />
        <Tooltip
          {...tooltipStyle(t)}
          labelFormatter={(v) => formatUtcDateTime(new Date(Number(v)).toISOString())}
          formatter={(v, name) => [formatPercent(Number(v)), name]}
        />
        <Legend wrapperStyle={{ color: t.text }} />
        {threshold !== undefined && (
          <ReferenceLine y={threshold} stroke={t.red} strokeDasharray="4 4" label={{ value: `Seuil ${threshold} %`, fill: t.red, fontSize: 11, position: 'insideTopLeft' }} />
        )}
        <Line type="monotone" dataKey="history" name="CPU mesuré" stroke={t.blue} strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
        {prediction && (
          <Line
            type="linear"
            dataKey="forecast"
            name="Prévision +5 min"
            stroke={t.cyan}
            strokeWidth={2.5}
            strokeDasharray="6 4"
            dot={{ r: 3, fill: t.cyan }}
            connectNulls={false}
            isAnimationActive={false}
          />
        )}
      </LineChart>
    </ChartFrame>
  );
}
