import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, toApiError } from '../services/errors';

export interface AsyncState<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
}

/**
 * Lance `fn` quand `deps` changent. La requête précédente est annulée et
 * sa réponse ignorée : aucune donnée obsolète n'est affichée après un
 * changement de VM ou un reset.
 */
export function useAsync<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  deps: ReadonlyArray<unknown>,
  enabled = true,
): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setData(null);
    fnRef
      .current(controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setData(d);
      })
      .catch((e: unknown) => {
        const err = toApiError(e);
        if (!controller.signal.aborted && err.kind !== 'aborted') setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [...deps, enabled, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, loading, reload };
}

export interface ActionState<A, T> {
  run: (args: A) => Promise<T | null>;
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reset: () => void;
}

/**
 * Action déclenchée par l'utilisateur (POST). Un nouvel appel annule le
 * précédent ; seule la dernière réponse est retenue.
 */
export function useApiAction<A, T>(fn: (args: A, signal: AbortSignal) => Promise<T>): ActionState<A, T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => () => controllerRef.current?.abort(), []);

  const run = useCallback(async (args: A) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const result = await fnRef.current(args, controller.signal);
      if (controller.signal.aborted) return null;
      setData(result);
      return result;
    } catch (e) {
      const err = toApiError(e);
      if (!controller.signal.aborted && err.kind !== 'aborted') setError(err);
      return null;
    } finally {
      if (controllerRef.current === controller) setLoading(false);
    }
  }, []);

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    setData(null);
    setError(null);
    setLoading(false);
  }, []);

  return { run, data, error, loading, reset };
}
