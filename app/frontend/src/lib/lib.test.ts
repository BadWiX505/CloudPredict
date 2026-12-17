import { describe, expect, it } from 'vitest';
import { formatPercent, formatPoints, MISSING } from './format';
import { aggregatePredicted, riskFromCpu } from './status';
import { formatUtcDateTime, isoToUtcInput, shiftMinutes, utcInputToIso } from './time';
import { emptyForm, formFromScenario, validateForm } from './simulatorForm';
import { validateScaling } from './autoscaling';
import { FORECAST_MODEL_UNAVAILABLE, forecastAvailable } from '../test/fixtures';

describe('format', () => {
  it('affiche « — » pour une valeur absente', () => {
    expect(formatPercent(null)).toBe(MISSING);
    expect(formatPercent(Number.NaN)).toBe(MISSING);
    expect(formatPoints(undefined)).toBe(MISSING);
  });
  it('signe les variations en points', () => {
    expect(formatPoints(3.25)).toBe('+3.3 pp');
    expect(formatPoints(-2)).toBe('−2.0 pp');
  });
});

describe('agrégats de prévision', () => {
  it('ne calcule pas de moyenne si le modèle est indisponible', () => {
    expect(aggregatePredicted([FORECAST_MODEL_UNAVAILABLE, FORECAST_MODEL_UNAVAILABLE]).kind).toBe('model_unavailable');
  });
  it('ne complète pas une prévision absente (agrégat partiel)', () => {
    expect(aggregatePredicted([forecastAvailable(50), FORECAST_MODEL_UNAVAILABLE])).toEqual({ kind: 'partial', available: 1, total: 2 });
  });
  it('moyenne complète quand toutes les prévisions existent', () => {
    expect(aggregatePredicted([forecastAvailable(40), forecastAvailable(60)])).toEqual({ kind: 'complete', value: 50 });
  });
  it('statut de risque', () => {
    expect(riskFromCpu(null, 80)).toBe('unknown');
    expect(riskFromCpu(85, 80)).toBe('critical');
    expect(riskFromCpu(70, 80)).toBe('warning');
    expect(riskFromCpu(10, 80)).toBe('ok');
  });
});

describe('temps UTC', () => {
  it("interprète la saisie comme de l'UTC explicite, indépendamment du fuseau local", () => {
    expect(utcInputToIso('2024-03-01T23:55')).toBe('2024-03-01T23:55:00Z');
    expect(utcInputToIso('2024-03-01 23:55')).toBeNull();
    expect(isoToUtcInput('2024-03-01T23:55:00Z')).toBe('2024-03-01T23:55');
  });
  it('décale en minutes à travers minuit', () => {
    expect(shiftMinutes('2024-03-02T00:05:00Z', -15)).toBe('2024-03-01T23:50:00Z');
  });
  it('affiche en UTC', () => {
    expect(formatUtcDateTime('2024-03-01T14:05:00Z')).toBe('2024-03-01 14:05 UTC');
  });
});

describe('formulaire du simulateur', () => {
  const filled = {
    ...emptyForm('2024-03-01T10:00:00Z'),
    cpu_usage: '42',
    mem_usage: '55',
    disk_read: '10',
    disk_write: '20',
    net_rx: '5',
    net_tx: '6',
    cpu_lag_5: '40',
    cpu_lag_10: '38',
    cpu_lag_15: '35',
  };

  it('construit la requête avec des lags horodatés en UTC (t−5, t−10, t−15)', () => {
    const { request, errors } = validateForm(filled);
    expect(errors).toEqual({});
    expect(request?.timestamp).toBe('2024-03-01T10:00:00Z');
    expect(request?.cpu_history).toEqual([
      { timestamp: '2024-03-01T09:55:00Z', cpu_usage: 40 },
      { timestamp: '2024-03-01T09:50:00Z', cpu_usage: 38 },
      { timestamp: '2024-03-01T09:45:00Z', cpu_usage: 35 },
    ]);
  });

  it('rejette un lag absent sans le remplacer', () => {
    const { request, errors } = validateForm({ ...filled, cpu_lag_10: '' });
    expect(request).toBeNull();
    expect(errors.cpu_lag_10).toBe('Valeur requise.');
  });

  it('rejette les pourcentages hors bornes et les débits négatifs', () => {
    const { errors } = validateForm({ ...filled, cpu_usage: '120', net_rx: '-1' });
    expect(errors.cpu_usage).toBeDefined();
    expect(errors.net_rx).toBeDefined();
  });

  it("laisse vide un lag que le scénario ne fournit pas à l'instant exact", () => {
    const f = formFromScenario({
      simulated: true,
      scenario: 'normal',
      seed: 1,
      timestamp: '2024-03-01T10:00:00Z',
      metrics: { cpu_usage: 1, mem_usage: 2, disk_read: 3, disk_write: 4, net_rx: 5, net_tx: 6 },
      cpu_history: [
        { timestamp: '2024-03-01T09:55:00Z', cpu_usage: 7 },
        { timestamp: '2024-03-01T09:45:00Z', cpu_usage: 9 },
      ],
    });
    expect(f.cpu_lag_5).toBe('7');
    expect(f.cpu_lag_10).toBe('');
    expect(f.cpu_lag_15).toBe('9');
  });
});

describe('validation autoscaling', () => {
  it('accepte 0 ≤ bas < haut ≤ 100 et 1 ≤ min ≤ max', () => {
    expect(validateScaling({ high: '75', low: '25', min: '1', max: '5' }).values).toEqual({ high_threshold: 75, low_threshold: 25, min_instances: 1, max_instances: 5 });
  });
  it('refuse bas ≥ haut, min > max, min < 1 et seuil > 100', () => {
    expect(validateScaling({ high: '50', low: '50', min: '1', max: '5' }).errors.low).toBeDefined();
    expect(validateScaling({ high: '75', low: '25', min: '4', max: '3' }).errors.max).toBeDefined();
    expect(validateScaling({ high: '75', low: '25', min: '0', max: '3' }).errors.min).toBeDefined();
    expect(validateScaling({ high: '101', low: '25', min: '1', max: '3' }).errors.high).toBeDefined();
  });
});
