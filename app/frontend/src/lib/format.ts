/** Valeur affichée pour toute donnée absente (prévision incluse). */
export const MISSING = '—';

function isNum(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function formatPercent(v: number | null | undefined, digits = 1): string {
  return isNum(v) ? `${v.toFixed(digits)} %` : MISSING;
}

/** Variation en points de pourcentage, signée. */
export function formatPoints(v: number | null | undefined, digits = 1): string {
  if (!isNum(v)) return MISSING;
  const sign = v > 0 ? '+' : v < 0 ? '−' : '±';
  return `${sign}${Math.abs(v).toFixed(digits)} pp`;
}

export function formatNumber(v: number | null | undefined, digits = 2): string {
  return isNum(v) ? v.toFixed(digits) : MISSING;
}

export function formatKbps(v: number | null | undefined): string {
  if (!isNum(v)) return MISSING;
  if (Math.abs(v) >= 1024) return `${(v / 1024).toFixed(2)} MB/s`;
  return `${v.toFixed(1)} KB/s`;
}

export function formatGib(v: number | null | undefined, digits = 1): string {
  return isNum(v) ? `${v.toFixed(digits)} GiB` : MISSING;
}

export function formatVcpu(v: number | null | undefined, digits = 2): string {
  return isNum(v) ? `${v.toFixed(digits)} vCPU` : MISSING;
}

export function formatSigned(v: number | null | undefined, digits = 4): string {
  if (!isNum(v)) return MISSING;
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`;
}
