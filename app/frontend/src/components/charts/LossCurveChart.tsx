import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import { formatNumber } from '../../lib/format';
import { ChartFrame } from './ChartFrame';
import { tooltipStyle, useChartTheme } from './chartTheme';

export function LossCurveChart({ loss }: { loss: number[] }) {
  const t = useChartTheme();
  const data = loss.map((v, i) => ({ iteration: i + 1, loss: v }));
  return (
    <ChartFrame label="Courbe de perte de l'entraînement fournie avec le modèle" height={240}>
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={t.grid} vertical={false} />
        <XAxis dataKey="iteration" tick={{ fill: t.text }} stroke={t.axis} label={{ value: 'Itération', fill: t.text, fontSize: 11, position: 'insideBottomRight', offset: -2 }} />
        <YAxis tick={{ fill: t.text }} stroke={t.axis} width={64} />
        <Tooltip {...tooltipStyle(t)} formatter={(v) => [formatNumber(Number(v), 4), 'Perte']} labelFormatter={(v) => `Itération ${v}`} />
        <Line type="monotone" dataKey="loss" stroke={t.blue} strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ChartFrame>
  );
}
