import { useTheme } from '../../state/ThemeContext';

export interface ChartTheme {
  grid: string;
  axis: string;
  text: string;
  tooltipBg: string;
  tooltipBorder: string;
  /** Accent principal (historique, actuel). */
  blue: string;
  /** Accent secondaire (prévision). */
  cyan: string;
  indigo: string;
  green: string;
  amber: string;
  red: string;
  muted: string;
}

const LIGHT: ChartTheme = {
  grid: '#e2e8f0',
  axis: '#94a3b8',
  text: '#475569',
  tooltipBg: '#ffffff',
  tooltipBorder: '#e2e8f0',
  blue: '#2563eb',
  cyan: '#0891b2',
  indigo: '#6366f1',
  green: '#059669',
  amber: '#d97706',
  red: '#dc2626',
  muted: '#94a3b8',
};

const DARK: ChartTheme = {
  grid: '#1e293b',
  axis: '#475569',
  text: '#94a3b8',
  tooltipBg: '#0f172a',
  tooltipBorder: '#334155',
  blue: '#60a5fa',
  cyan: '#22d3ee',
  indigo: '#a5b4fc',
  green: '#34d399',
  amber: '#fbbf24',
  red: '#f87171',
  muted: '#64748b',
};

export function useChartTheme(): ChartTheme {
  return useTheme().theme === 'dark' ? DARK : LIGHT;
}

export function tooltipStyle(t: ChartTheme) {
  return {
    contentStyle: {
      background: t.tooltipBg,
      border: `1px solid ${t.tooltipBorder}`,
      borderRadius: 8,
      fontSize: 12,
      color: t.text,
    },
    labelStyle: { color: t.text, fontWeight: 600 },
  };
}
