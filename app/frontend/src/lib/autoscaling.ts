import { parseNumber } from '../components/ui/Fields';
import type { AutoscalingRequest } from '../types/api';

export interface ScalingForm {
  high: string;
  low: string;
  min: string;
  max: string;
}

/** Valide 0 ≤ seuil bas < seuil haut ≤ 100 et 1 ≤ min ≤ max (entiers). */
export function validateScaling(f: ScalingForm): { errors: Partial<Record<keyof ScalingForm, string>>; values: Omit<AutoscalingRequest, 'cursor'> | null } {
  const errors: Partial<Record<keyof ScalingForm, string>> = {};
  const high = parseNumber(f.high);
  const low = parseNumber(f.low);
  const min = parseNumber(f.min);
  const max = parseNumber(f.max);

  if (low === null || low < 0 || low > 100) errors.low = 'Seuil bas entre 0 et 100 %.';
  if (high === null || high < 0 || high > 100) errors.high = 'Seuil haut entre 0 et 100 %.';
  if (!errors.low && !errors.high && low !== null && high !== null && low >= high) errors.low = 'Le seuil bas doit être strictement inférieur au seuil haut.';
  if (min === null || !Number.isInteger(min) || min < 1) errors.min = 'Entier ≥ 1 requis.';
  if (max === null || !Number.isInteger(max) || max < 1) errors.max = 'Entier ≥ 1 requis.';
  if (!errors.min && !errors.max && min !== null && max !== null && min > max) errors.max = 'Le maximum doit être ≥ au minimum.';

  if (Object.keys(errors).length || high === null || low === null || min === null || max === null) return { errors, values: null };
  return { errors, values: { high_threshold: high, low_threshold: low, min_instances: min, max_instances: max } };
}
