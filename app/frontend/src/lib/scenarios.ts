import type { ScenarioId } from '../types/api';

/** Libellés uniquement : les valeurs des scénarios sont générées par le backend. */
export const SCENARIOS: Array<{ id: ScenarioId; label: string; description: string }> = [
  { id: 'normal', label: 'Normal', description: 'Charge stable et modérée.' },
  { id: 'web_growth', label: 'Trafic web croissant', description: 'Hausse progressive du CPU et du réseau.' },
  { id: 'sudden_spike', label: 'Pic soudain', description: 'Montée brutale du CPU sur la dernière mesure.' },
  { id: 'batch', label: 'Traitement batch', description: 'CPU élevé et écritures disque soutenues.' },
  { id: 'database', label: 'Base de données intensive', description: 'Mémoire et lectures disque élevées.' },
  { id: 'network', label: 'Réseau intensif', description: 'Débits réseau rx/tx élevés.' },
  { id: 'idle', label: 'VM inactive', description: 'Ressources quasi inutilisées.' },
  { id: 'custom', label: 'Personnalisé', description: 'Toutes les valeurs sont saisies manuellement.' },
];

export function scenarioLabel(id: ScenarioId): string {
  return SCENARIOS.find((s) => s.id === id)?.label ?? id;
}
