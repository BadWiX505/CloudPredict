import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../services/api';
import { ApiError, toApiError } from '../services/errors';
import type { SimulationStepResponse, VmListResponse } from '../types/api';
import { useAppStatus } from './AppStatusContext';

export const SPEEDS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];
/** Délai entre deux observations à vitesse ×1 (ms). */
export const BASE_INTERVAL_MS = 2000;

interface SimulationValue {
  /**
   * Curseur du replay, détenu par CE client et transmis au backend à chaque
   * requête : aucun curseur global n'est partagé entre les sessions.
   * `null` = début du replay (curseur initial choisi par le backend).
   */
  cursor: number | null;
  /** Incrémenté à chaque reset : invalide les réponses en cours. */
  epoch: number;
  /** État courant des VMs (mesures + prévisions) au curseur. */
  snapshot: VmListResponse | null;
  lastStep: SimulationStepResponse | null;
  loading: boolean;
  stepping: boolean;
  error: ApiError | null;
  playing: boolean;
  speed: Speed;
  hasNext: boolean;
  /** Le replay ne peut pas avancer sans backend. */
  canControl: boolean;
  play: () => void;
  pause: () => void;
  reset: () => void;
  stepOnce: () => Promise<void>;
  setSpeed: (s: Speed) => void;
  reload: () => void;
}

const SimulationContext = createContext<SimulationValue | null>(null);

export function SimulationProvider({ children }: { children: ReactNode }) {
  const { backend, health } = useAppStatus();
  const [epoch, setEpoch] = useState(0);
  const [snapshot, setSnapshot] = useState<VmListResponse | null>(null);
  const [lastStep, setLastStep] = useState<SimulationStepResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [stepping, setStepping] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [reloadNonce, setReloadNonce] = useState(0);

  const epochRef = useRef(epoch);
  epochRef.current = epoch;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const stepInFlight = useRef<AbortController | null>(null);
  /** Numéro de chargement déjà satisfait : évite de redemander le même point. */
  const loadedFor = useRef<number>(-1);

  const online = backend === 'online';

  // Chargement de l'état initial (ou après reset / retour du backend).
  useEffect(() => {
    if (!online) return;
    if (loadedFor.current === reloadNonce) return;
    const controller = new AbortController();
    const startEpoch = epochRef.current;
    setLoading(true);
    setError(null);
    api
      .listVms(snapshotRef.current?.cursor ?? null, controller.signal)
      .then((res) => {
        if (controller.signal.aborted || epochRef.current !== startEpoch) return;
        loadedFor.current = reloadNonce;
        // Une observation plus récente a pu arriver entre-temps par le replay :
        // on ne revient jamais en arrière.
        const latest = snapshotRef.current;
        if (latest && latest.cursor > res.cursor) return;
        snapshotRef.current = res;
        setSnapshot(res);
      })
      .catch((e: unknown) => {
        const err = toApiError(e);
        if (controller.signal.aborted || err.kind === 'aborted') return;
        setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [online, reloadNonce]);

  const stepOnce = useCallback(async () => {
    const current = snapshotRef.current;
    if (!online || !current || stepInFlight.current) return; // pas de chevauchement
    const controller = new AbortController();
    stepInFlight.current = controller;
    const startEpoch = epochRef.current;
    setStepping(true);
    try {
      const res = await api.simulationStep({ cursor: current.cursor }, controller.signal);
      if (controller.signal.aborted || epochRef.current !== startEpoch) return;
      const byId = new Map(res.vms.map((v) => [v.vm_id, v]));
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              cursor: res.cursor,
              timestamp: res.timestamp,
              has_next: res.has_next,
              vms: prev.vms.map((vm) => {
                const upd = byId.get(vm.id);
                return upd ? { ...vm, current: upd.point, forecast: upd.forecast } : vm;
              }),
            }
          : prev,
      );
      setLastStep(res);
      setError(null);
      if (!res.has_next) setPlaying(false);
    } catch (e) {
      const err = toApiError(e);
      if (controller.signal.aborted || err.kind === 'aborted') return;
      setError(err);
      setPlaying(false);
    } finally {
      if (stepInFlight.current === controller) stepInFlight.current = null;
      setStepping(false);
    }
  }, [online]);

  // Lecture automatique : l'observation suivante n'est demandée qu'après la
  // réponse précédente (jamais deux requêtes simultanées).
  useEffect(() => {
    if (!playing || stepping || !online || !snapshot?.has_next) return;
    const id = window.setTimeout(() => void stepOnce(), BASE_INTERVAL_MS / speed);
    return () => window.clearTimeout(id);
  }, [playing, stepping, online, snapshot, speed, stepOnce]);

  useEffect(() => {
    if (!online) setPlaying(false);
  }, [online]);

  const reset = useCallback(() => {
    stepInFlight.current?.abort();
    stepInFlight.current = null;
    setPlaying(false);
    setStepping(false);
    setSnapshot(null);
    snapshotRef.current = null;
    setLastStep(null);
    setError(null);
    setEpoch((e) => e + 1);
    setReloadNonce((n) => n + 1);
  }, []);

  const reload = useCallback(() => setReloadNonce((n) => n + 1), []);

  // Si le backend change de modèle (ex. redémarré avec le model.json des
  // collègues), les prévisions affichées ne sont plus valides : on recharge une
  // seule fois l'instantané au MÊME curseur. Si la simulation elle-même change
  // (graine, durée), le curseur n'a plus de sens : reset complet.
  const modelKey = health ? `${health.model.status}|${health.model.name ?? ''}` : null;
  const simKey = health?.simulation ? `${health.simulation.seed}|${health.simulation.max_cursor}` : null;
  const lastKeys = useRef<{ model: string | null; sim: string | null }>({ model: null, sim: null });
  useEffect(() => {
    if (modelKey === null) return;
    const prev = lastKeys.current;
    lastKeys.current = { model: modelKey, sim: simKey };
    if (prev.model === null || !snapshotRef.current) return;
    if (prev.sim !== null && simKey !== null && prev.sim !== simKey) reset();
    else if (prev.model !== modelKey) reload();
  }, [modelKey, simKey, reset, reload]);

  const value = useMemo<SimulationValue>(
    () => ({
      cursor: snapshot?.cursor ?? null,
      epoch,
      snapshot,
      lastStep,
      loading,
      stepping,
      error,
      playing,
      speed,
      hasNext: snapshot?.has_next ?? false,
      canControl: online && snapshot !== null,
      play: () => setPlaying(true),
      pause: () => setPlaying(false),
      reset,
      stepOnce,
      setSpeed,
      reload,
    }),
    [snapshot, epoch, lastStep, loading, stepping, error, playing, speed, online, reset, stepOnce, reload],
  );

  return <SimulationContext.Provider value={value}>{children}</SimulationContext.Provider>;
}

export function useSimulation(): SimulationValue {
  const ctx = useContext(SimulationContext);
  if (!ctx) throw new Error('useSimulation doit être utilisé dans SimulationProvider');
  return ctx;
}
