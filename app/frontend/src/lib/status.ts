import type { PredictionState } from '../types/api';

export type RiskStatus = 'ok' | 'warning' | 'critical' | 'unknown';

/** Marge sous le seuil d'alerte à partir de laquelle on passe en « vigilance ». */
export const WARNING_MARGIN = 15;

export function riskFromCpu(cpu: number | null | undefined, threshold: number): RiskStatus {
  if (typeof cpu !== 'number' || !Number.isFinite(cpu)) return 'unknown';
  if (cpu >= threshold) return 'critical';
  if (cpu >= threshold - WARNING_MARGIN) return 'warning';
  return 'ok';
}

export const RISK_LABEL: Record<RiskStatus, string> = {
  ok: 'Normal',
  warning: 'Vigilance',
  critical: 'À risque',
  unknown: 'Indisponible',
};

export function predictedCpu(f: PredictionState | null | undefined): number | null {
  return f?.status === 'available' && f.prediction ? f.prediction.predicted_cpu : null;
}

export function forecastUnavailableLabel(f: PredictionState | null | undefined): string {
  switch (f?.status) {
    case 'model_unavailable':
      return 'Modèle indisponible';
    case 'insufficient_history':
      return 'Historique insuffisant';
    case 'error':
      return 'Erreur de prévision';
    default:
      return '—';
  }
}

export type Aggregate =
  | { kind: 'empty' }
  | { kind: 'model_unavailable' }
  | { kind: 'partial'; available: number; total: number }
  | { kind: 'complete'; value: number };

/**
 * Moyenne des CPU prédits. Une prévision absente n'est jamais remplacée :
 * si une seule VM n'a pas de prévision, l'agrégat n'est pas calculé.
 */
export function aggregatePredicted(forecasts: Array<PredictionState | null | undefined>): Aggregate {
  if (forecasts.length === 0) return { kind: 'empty' };
  const values = forecasts.map(predictedCpu);
  const available = values.filter((v): v is number => v !== null);
  if (available.length === 0) return { kind: 'model_unavailable' };
  if (available.length < values.length) return { kind: 'partial', available: available.length, total: values.length };
  return { kind: 'complete', value: available.reduce((a, b) => a + b, 0) / available.length };
}

export function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
