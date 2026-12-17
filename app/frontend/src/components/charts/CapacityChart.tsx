import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartFrame } from './ChartFrame';
import { tooltipStyle, useChartTheme } from './chartTheme';

export interface CapacityDatum {
  name: string;
  current: number;
  suggested: number;
}

export function CapacityChart({ data }: { data: CapacityDatum[] }) {
  const t = useChartTheme();
  return (
    <ChartFrame
      label="Nombre d'instances actuel et suggéré par VM (simulation)"
      height={280}
      caption="Capacité suggérée simulée : aucune ressource cloud n'est provisionnée."
    >
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={t.grid} vertical={false} />
        <XAxis dataKey="name" tick={{ fill: t.text }} stroke={t.axis} interval={0} angle={-30} textAnchor="end" height={56} />
        <YAxis allowDecimals={false} tick={{ fill: t.text }} stroke={t.axis} />
        <Tooltip {...tooltipStyle(t)} cursor={{ fill: t.grid, opacity: 0.4 }} />
        <Legend wrapperStyle={{ color: t.text }} />
        <Bar dataKey="current" name="Instances actuelles" fill={t.blue} radius={[3, 3, 0, 0]} maxBarSize={26} />
        <Bar dataKey="suggested" name="Instances suggérées" fill={t.cyan} radius={[3, 3, 0, 0]} maxBarSize={26} />
      </BarChart>
    </ChartFrame>
  );
}
