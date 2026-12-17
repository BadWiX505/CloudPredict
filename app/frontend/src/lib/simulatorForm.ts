import type { PredictRequest, ScenarioGenerateResponse } from '../types/api';
import { isoToUtcInput, shiftMinutes, toEpochMs, utcInputToIso } from './time';

export const LAG_MINUTES = [5, 10, 15] as const;

export interface SimulatorForm {
  /** Valeur `YYYY-MM-DDTHH:mm`, interprétée explicitement en UTC. */
  timestamp: string;
  cpu_usage: string;
  mem_usage: string;
  disk_read: string;
  disk_write: string;
  net_rx: string;
  net_tx: string;
  cpu_lag_5: string;
  cpu_lag_10: string;
  cpu_lag_15: string;
}

export type FormKey = keyof SimulatorForm;
export type FormErrors = Partial<Record<FormKey, string>>;

export const FIELD_META: Record<Exclude<FormKey, 'timestamp'>, { label: string; unit: '%' | 'KB/s' }> = {
  cpu_usage: { label: 'CPU actuel (t)', unit: '%' },
  mem_usage: { label: 'Mémoire utilisée', unit: '%' },
  disk_read: { label: 'Lecture disque', unit: 'KB/s' },
  disk_write: { label: 'Écriture disque', unit: 'KB/s' },
  net_rx: { label: 'Réseau reçu (rx)', unit: 'KB/s' },
  net_tx: { label: 'Réseau émis (tx)', unit: 'KB/s' },
  cpu_lag_5: { label: 'CPU à t−5 min', unit: '%' },
  cpu_lag_10: { label: 'CPU à t−10 min', unit: '%' },
  cpu_lag_15: { label: 'CPU à t−15 min', unit: '%' },
};

export const FORM_LABELS: Record<FormKey, string> = {
  timestamp: 'Horodatage (UTC)',
  ...Object.fromEntries(Object.entries(FIELD_META).map(([k, v]) => [k, v.label])),
} as Record<FormKey, string>;

export function emptyForm(timestampIso: string): SimulatorForm {
  return {
    timestamp: isoToUtcInput(timestampIso),
    cpu_usage: '',
    mem_usage: '',
    disk_read: '',
    disk_write: '',
    net_rx: '',
    net_tx: '',
    cpu_lag_5: '',
    cpu_lag_10: '',
    cpu_lag_15: '',
  };
}

function num(v: string): number | null {
  if (v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export interface ValidationResult {
  errors: FormErrors;
  request: PredictRequest | null;
}

/**
 * Valide le formulaire et construit la requête `/api/predict`.
 * Les lags sont transmis avec leurs timestamps UTC explicites (t−5, t−10,
 * t−15) : le backend les dérive à partir des timestamps, rien n'est complété
 * silencieusement côté client.
 */
export function validateForm(form: SimulatorForm): ValidationResult {
  const errors: FormErrors = {};
  const ts = utcInputToIso(form.timestamp);
  if (!ts) errors.timestamp = 'Horodatage UTC requis (AAAA-MM-JJ HH:MM).';

  const values: Partial<Record<FormKey, number>> = {};
  for (const [key, meta] of Object.entries(FIELD_META) as Array<[Exclude<FormKey, 'timestamp'>, (typeof FIELD_META)[keyof typeof FIELD_META]]>) {
    const n = num(form[key]);
    if (n === null) {
      errors[key] = form[key].trim() === '' ? 'Valeur requise.' : 'Nombre invalide.';
      continue;
    }
    if (meta.unit === '%' && (n < 0 || n > 100)) {
      errors[key] = 'Doit être compris entre 0 et 100 %.';
      continue;
    }
    if (meta.unit === 'KB/s' && n < 0) {
      errors[key] = 'Doit être positif ou nul.';
      continue;
    }
    values[key] = n;
  }

  if (Object.keys(errors).length > 0 || !ts) return { errors, request: null };

  const v = values as Record<Exclude<FormKey, 'timestamp'>, number>;
  return {
    errors,
    request: {
      timestamp: ts,
      metrics: {
        cpu_usage: v.cpu_usage,
        mem_usage: v.mem_usage,
        disk_read: v.disk_read,
        disk_write: v.disk_write,
        net_rx: v.net_rx,
        net_tx: v.net_tx,
      },
      cpu_history: [
        { timestamp: shiftMinutes(ts, -5), cpu_usage: v.cpu_lag_5 },
        { timestamp: shiftMinutes(ts, -10), cpu_usage: v.cpu_lag_10 },
        { timestamp: shiftMinutes(ts, -15), cpu_usage: v.cpu_lag_15 },
      ],
    },
  };
}

/**
 * Remplit le formulaire depuis un scénario généré par le backend. Un lag
 * absent (aucune mesure exactement à t−5/−10/−15) reste vide.
 */
export function formFromScenario(s: ScenarioGenerateResponse): SimulatorForm {
  const t = toEpochMs(s.timestamp);
  const lag = (m: number) => {
    const hit = s.cpu_history.find((h) => toEpochMs(h.timestamp) === t - m * 60_000);
    return hit ? String(round(hit.cpu_usage)) : '';
  };
  return {
    timestamp: isoToUtcInput(s.timestamp),
    cpu_usage: String(round(s.metrics.cpu_usage)),
    mem_usage: String(round(s.metrics.mem_usage)),
    disk_read: String(round(s.metrics.disk_read)),
    disk_write: String(round(s.metrics.disk_write)),
    net_rx: String(round(s.metrics.net_rx)),
    net_tx: String(round(s.metrics.net_tx)),
    cpu_lag_5: lag(5),
    cpu_lag_10: lag(10),
    cpu_lag_15: lag(15),
  };
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function changedFields(a: SimulatorForm, b: SimulatorForm): FormKey[] {
  return (Object.keys(a) as FormKey[]).filter((k) => a[k] !== b[k]);
}

export function formsEqual(a: SimulatorForm, b: SimulatorForm): boolean {
  return changedFields(a, b).length === 0;
}
