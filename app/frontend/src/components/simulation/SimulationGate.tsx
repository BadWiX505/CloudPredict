import type { ReactNode } from 'react';
import { useAppStatus } from '../../state/AppStatusContext';
import { useSimulation } from '../../state/SimulationContext';
import type { VmListResponse } from '../../types/api';
import { ApiErrorState, BackendUnavailableState, EmptyState, LoadingState } from '../ui/StateViews';

/**
 * Affiche l'état adapté tant que l'inventaire simulé n'est pas disponible,
 * puis rend `children` avec l'instantané courant.
 */
export function SimulationGate({ children }: { children: (snapshot: VmListResponse) => ReactNode }) {
  const { backend, refresh } = useAppStatus();
  const sim = useSimulation();

  if (sim.snapshot) {
    if (sim.snapshot.vms.length === 0) return <EmptyState title="Aucune VM simulée">L'inventaire renvoyé par le backend est vide.</EmptyState>;
    return <>{children(sim.snapshot)}</>;
  }
  if (backend === 'checking') return <LoadingState label="Connexion au backend…" />;
  if (backend === 'offline') return <BackendUnavailableState onRetry={refresh} />;
  if (sim.error) return <ApiErrorState error={sim.error} onRetry={sim.reload} />;
  return <LoadingState label="Chargement de l'inventaire simulé…" />;
}
