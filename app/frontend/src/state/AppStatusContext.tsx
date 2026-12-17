import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../services/api';
import { ApiError, toApiError } from '../services/errors';
import type { HealthResponse } from '../types/api';

export type BackendStatus = 'checking' | 'online' | 'offline';
export type ModelStatus = 'checking' | 'loaded' | 'unavailable' | 'unknown';

interface AppStatusValue {
  backend: BackendStatus;
  model: ModelStatus;
  modelDetail: string | null;
  health: HealthResponse | null;
  error: ApiError | null;
  lastChecked: Date | null;
  refresh: () => void;
}

const AppStatusContext = createContext<AppStatusValue | null>(null);

export function AppStatusProvider({ children, pollMs = 15_000 }: { children: ReactNode; pollMs?: number }) {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [backend, setBackend] = useState<BackendStatus>('checking');
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    api
      .health(controller.signal)
      .then((h) => {
        if (controller.signal.aborted) return;
        setHealth(h);
        setError(null);
        setBackend('online');
      })
      .catch((e: unknown) => {
        const err = toApiError(e);
        if (controller.signal.aborted || err.kind === 'aborted') return;
        setHealth(null);
        setError(err);
        setBackend('offline');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLastChecked(new Date());
      });
  }, []);

  useEffect(() => {
    refresh();
    if (pollMs <= 0) return () => inFlight.current?.abort();
    const id = window.setInterval(refresh, pollMs);
    return () => {
      window.clearInterval(id);
      inFlight.current?.abort();
    };
  }, [refresh, pollMs]);

  const value = useMemo<AppStatusValue>(() => {
    let model: ModelStatus = 'checking';
    if (backend === 'offline') model = 'unknown';
    else if (health) model = health.model.available ? 'loaded' : 'unavailable';
    return {
      backend,
      model,
      modelDetail: health?.model.detail ?? null,
      health,
      error,
      lastChecked,
      refresh,
    };
  }, [backend, health, error, lastChecked, refresh]);

  return <AppStatusContext.Provider value={value}>{children}</AppStatusContext.Provider>;
}

export function useAppStatus(): AppStatusValue {
  const ctx = useContext(AppStatusContext);
  if (!ctx) throw new Error('useAppStatus doit être utilisé dans AppStatusProvider');
  return ctx;
}
