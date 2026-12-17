import type {
  AutoscalingRequest,
  AutoscalingResponse,
  HealthResponse,
  ModelInfoResponse,
  PlacementRequest,
  PlacementResponse,
  PredictRequest,
  PredictResponse,
  ScenarioGenerateRequest,
  ScenarioGenerateResponse,
  SimulationStepRequest,
  SimulationStepResponse,
  VmDetailResponse,
  VmHistoryResponse,
  VmListResponse,
} from '../types/api';
import { classifyHttpError, toApiError } from './errors';

/** Préfixe des routes, `/api` par défaut (redirigé par le proxy Vite). */
export const API_BASE_URL: string = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  signal?: AbortSignal;
  query?: Record<string, string | number | null | undefined>;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const base = API_BASE_URL.replace(/\/$/, '');
  let url = `${base}${path}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== null && v !== undefined) params.set(k, String(v));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }
  return url;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? 'GET',
      headers: opts.body !== undefined ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (e) {
    throw toApiError(e);
  }

  const contentType = res.headers.get('content-type') ?? '';
  let body: unknown = undefined;
  if (contentType.includes('application/json')) {
    try {
      body = await res.json();
    } catch {
      body = undefined;
    }
  }

  if (!res.ok || body === undefined) {
    throw classifyHttpError(res.status, body);
  }
  return body as T;
}

export const api = {
  health: (signal?: AbortSignal) => request<HealthResponse>('/health', { signal }),

  model: (signal?: AbortSignal) => request<ModelInfoResponse>('/model', { signal }),

  listVms: (cursor: number | null, signal?: AbortSignal) =>
    request<VmListResponse>('/vms', { query: { cursor }, signal }),

  getVm: (id: string, cursor: number | null, signal?: AbortSignal) =>
    request<VmDetailResponse>(`/vms/${encodeURIComponent(id)}`, { query: { cursor }, signal }),

  vmHistory: (id: string, cursor: number | null, signal?: AbortSignal) =>
    request<VmHistoryResponse>(`/vms/${encodeURIComponent(id)}/history`, { query: { cursor }, signal }),

  predict: (body: PredictRequest, signal?: AbortSignal) =>
    request<PredictResponse>('/predict', { method: 'POST', body, signal }),

  generateScenario: (body: ScenarioGenerateRequest, signal?: AbortSignal) =>
    request<ScenarioGenerateResponse>('/scenarios/generate', { method: 'POST', body, signal }),

  recommendPlacement: (body: PlacementRequest, signal?: AbortSignal) =>
    request<PlacementResponse>('/placement/recommend', { method: 'POST', body, signal }),

  recommendAutoscaling: (body: AutoscalingRequest, signal?: AbortSignal) =>
    request<AutoscalingResponse>('/autoscaling/recommend', { method: 'POST', body, signal }),

  simulationStep: (body: SimulationStepRequest, signal?: AbortSignal) =>
    request<SimulationStepResponse>('/simulation/step', { method: 'POST', body, signal }),
};

export type Api = typeof api;
