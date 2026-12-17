import { BrainCircuit, PlugZap } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppStatus } from '../../state/AppStatusContext';
import { useSimulation } from '../../state/SimulationContext';
import { formatUtcDateTime } from '../../lib/time';
import { Button } from '../ui/Button';
import { InlineNotice } from '../ui/StateViews';

/**
 * Bandeau global, visible sur toutes les pages :
 * - backend perdu après un premier chargement → affichage figé signalé ;
 * - modèle absent ou rejeté → aucune prévision, recommandations bloquées ;
 * - modèle chargé avec réserves (ex. convention horaire à confirmer).
 */
export function ModelBanner() {
  const { backend, health, refresh } = useAppStatus();
  const { snapshot } = useSimulation();

  if (backend === 'offline') {
    // Sans instantané, chaque page affiche déjà son propre état « Backend indisponible ».
    if (!snapshot) return null;
    return (
      <InlineNotice tone="danger" icon={<PlugZap className="size-4" />}>
        <strong>Backend indisponible :</strong> affichage figé sur la dernière observation reçue ({formatUtcDateTime(snapshot.timestamp)}). Le replay et
        les calculs sont désactivés jusqu'au retour du backend (nouvelle vérification toutes les 15 s).{' '}
        <Button size="sm" variant="ghost" onClick={refresh} className="ml-1 align-middle">
          Réessayer maintenant
        </Button>
      </InlineNotice>
    );
  }
  if (backend !== 'online' || !health) return null;
  const { status, detail } = health.model;

  if (status === 'loaded') {
    if (!detail) return null;
    return (
      <InlineNotice tone="info" icon={<BrainCircuit className="size-4" />}>
        <strong>Modèle chargé avec réserves :</strong> {detail}{' '}
        <Link to="/model" className="font-medium underline underline-offset-2">
          Voir Model Information
        </Link>
      </InlineNotice>
    );
  }

  return (
    <InlineNotice tone="warning" icon={<BrainCircuit className="size-4" />}>
      <strong>{status === 'invalid' ? 'Modèle rejeté' : 'Modèle non fourni'} :</strong>{' '}
      aucune prévision n'est calculée ; les valeurs prédites restent « — » et les recommandations qui en dépendent sont
      bloquées. Les mesures simulées restent consultables.
      {detail && <span className="mt-1 block opacity-90">Détail : {detail}</span>}{' '}
      <Link to="/model" className="font-medium underline underline-offset-2">
        Voir le contrat attendu
      </Link>
    </InlineNotice>
  );
}
