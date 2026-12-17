import type { ReactElement, ReactNode } from 'react';
import { ResponsiveContainer } from 'recharts';

/** Conteneur accessible : le graphique est décrit par `label` et une légende textuelle. */
export function ChartFrame({ label, height = 280, children, caption }: { label: string; height?: number; children: ReactElement; caption?: ReactNode }) {
  return (
    <figure aria-label={label} className="w-full">
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {children}
        </ResponsiveContainer>
      </div>
      {caption && <figcaption className="mt-2 text-xs text-slate-500 dark:text-slate-400">{caption}</figcaption>}
    </figure>
  );
}
