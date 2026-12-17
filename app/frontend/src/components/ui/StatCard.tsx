import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import type { Tone } from './Badge';

const ICON_TONE: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  info: 'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-300',
  cyan: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-500/10 dark:text-cyan-300',
  success: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300',
  warning: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300',
  danger: 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300',
};

interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: Tone;
  /** Valeur absente : affichée en grisé. */
  muted?: boolean;
  /** Texte long (nom, type) : retour à la ligne au lieu de tronquer. */
  wrap?: boolean;
}

export function StatCard({ label, value, hint, icon, tone = 'info', muted, wrap }: StatCardProps) {
  return (
    <div className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {icon && (
        <div aria-hidden="true" className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', ICON_TONE[tone])}>
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <p
          className={cn(
            'mt-1 text-2xl font-semibold tabular-nums',
            wrap ? 'break-words' : 'truncate',
            muted ? 'text-base text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-white',
          )}
        >
          {value}
        </p>
        {hint && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
      </div>
    </div>
  );
}
