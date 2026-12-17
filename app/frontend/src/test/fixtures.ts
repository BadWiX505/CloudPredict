/**
 * Fixtures UNIQUEMENT pour les tests : elles simulent des réponses du backend
 * afin de vérifier l'affichage. Elles ne sont jamais importées par l'application.
 */
import { vi } from 'vitest';
import type {
  HealthResponse,
  MetricPoint,
  PredictionState,
  SimulationStepResponse,
  VmHistoryResponse,
  VmListResponse,
  VmSummary,
} from '../types/api';

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export function point(timestamp: string, cpu: number): MetricPoint {
  return { timestamp, cpu_usage: cpu, mem_usage: 40, disk_read: 10, disk_write: 5, net_rx: 3, net_tx: 2 };
}

const T = '2024-03-01T10:00:00Z';

export function forecastAvailable(predicted: number): PredictionState {
  return {
    status: 'available',
    prediction: { raw_prediction: predicted, predicted_cpu: predicted, clipped: false, source_timestamp: T, target_timestamp: '2024-03-01T10:05:00Z', horizon_minutes: 5 },
  };
}

export const FORECAST_MODEL_UNAVAILABLE: PredictionState = { status: 'model_unavailable', prediction: null, detail: 'model.json absent' };

export function vm(id: string, name: string, cpu: number, forecast: PredictionState): VmSummary {
  return { id, name, profile: 'web', vcpus: 4, memory_gib: 8, instances: 2, current: point(T, cpu), forecast };
}

export function health(modelAvailable: boolean): HealthResponse {
  return {
    status: 'ok',
    version: 'test',
    model: {
      available: modelAvailable,
      status: modelAvailable ? 'loaded' : 'missing',
      name: modelAvailable ? 'test-fixture' : null,
      detail: modelAvailable ? null : 'model.json absent',
    },
    simulation: { seed: 42, vm_count: 2, initial_cursor: 3, min_cursor: 3, max_cursor: 100, interval_minutes: 5 },
  };
}

/** Réponse de /api/simulation/step pour l'observation suivant `cursor`. */
export function stepResponse(cursor: number, vms: Array<{ id: string; cpu: number; forecast: PredictionState }>, hasNext = true): SimulationStepResponse {
  const next = cursor + 1;
  const timestamp = new Date(Date.parse(T) + (next - 3) * 5 * 60_000).toISOString().replace('.000Z', 'Z');
  return {
    simulated: true,
    cursor: next,
    timestamp,
    has_next: hasNext,
    vms: vms.map((v) => ({ vm_id: v.id, point: point(timestamp, v.cpu), forecast: v.forecast })),
  };
}

/** Promesse résolue à la demande (réponse backend retardée). */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

export function vmList(vms: VmSummary[]): VmListResponse {
  return { simulated: true, seed: 42, cursor: 3, timestamp: T, has_next: true, vms };
}

export function history(vmId: string): VmHistoryResponse {
  return {
    simulated: true,
    vm_id: vmId,
    cursor: 3,
    interval_minutes: 5,
    points: [point('2024-03-01T09:45:00Z', 20), point('2024-03-01T09:50:00Z', 22), point('2024-03-01T09:55:00Z', 25), point(T, 30)],
  };
}

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;

/** Remplace fetch par un routeur de fixtures ; toute route inconnue → 404 JSON. */
export function mockBackend(routes: Record<string, Handler>) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, 'http://localhost');
    const handler = routes[`${init?.method ?? 'GET'} ${url.pathname}`];
    if (!handler) return jsonResponse({ error: { code: 'not_found', message: `Route ${url.pathname} inconnue` } }, 404);
    return handler(url, init);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** Backend arrêté : fetch échoue comme lors d'une erreur réseau. */
export function mockBackendDown() {
  const fn = vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
