import { Area, AreaChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from 'recharts';
import type { MetricPoint, ResourceMetrics } from '../../types/api';
import { formatKbps, formatPercent } from '../../lib/format';
import { formatUtcDateTime, formatUtcTime, toEpochMs } from '../../lib/time';
import { ChartFrame } from './ChartFrame';
import { tooltipStyle, useChartTheme, type ChartTheme } from './chartTheme';

export type ResourceKind = 'memory' | 'network' | 'disk';

const SERIES: Record<ResourceKind, { keys: Array<{ key: keyof ResourceMetrics; name: string; color: (t: ChartTheme) => string }>; unit: 'percent' | 'kbps'; label: string }> = {
  memory: { keys: [{ key: 'mem_usage', name: 'Mémoire utilisée', color: (t) => t.indigo }], unit: 'percent', label: 'Historique de la mémoire utilisée (%)' },
  network: {
    keys: [
      { key: 'net_rx', name: 'Réseau reçu (rx)', color: (t) => t.blue },
      { key: 'net_tx', name: 'Réseau émis (tx)', color: (t) => t.cyan },
    ],
    unit: 'kbps',
    label: 'Historique du débit réseau reçu et émis (KB/s)',
  },
  disk: {
    keys: [
      { key: 'disk_read', name: 'Lecture disque', color: (t) => t.blue },
      { key: 'disk_write', name: 'Écriture disque', color: (t) => t.amber },
    ],
    unit: 'kbps',
    label: 'Historique des débits disque en lecture et écriture (KB/s)',
  },
};

export function ResourceHistoryChart({ points, kind, height = 220 }: { points: MetricPoint[]; kind: ResourceKind; height?: number }) {
  const t = useChartTheme();
  const cfg = SERIES[kind];
  const rows = points.map((p) => ({ ...p, t: toEpochMs(p.timestamp) }));
  const fmt = cfg.unit === 'percent' ? (v: number) => formatPercent(v) : (v: number) => formatKbps(v);

  return (
    <ChartFrame label={cfg.label} height={height}>
      <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: cfg.unit === 'percent' ? -12 : 0 }}>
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
        <YAxis
          domain={cfg.unit === 'percent' ? [0, 100] : [0, 'auto']}
          tick={{ fill: t.text }}
          stroke={t.axis}
          unit={cfg.unit === 'percent' ? '%' : ''}
          width={cfg.unit === 'percent' ? 60 : 56}
        />
        <Tooltip {...tooltipStyle(t)} labelFormatter={(v) => formatUtcDateTime(new Date(Number(v)).toISOString())} formatter={(v, name) => [fmt(Number(v)), name]} />
        <Legend wrapperStyle={{ color: t.text }} />
        {cfg.keys.map((s) => (
          <Area
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.name}
            stroke={s.color(t)}
            fill={s.color(t)}
            fillOpacity={0.12}
            strokeWidth={1.75}
            isAnimationActive={false}
          />
        ))}
      </AreaChart>
    </ChartFrame>
  );
}
