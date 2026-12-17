import { BrainCircuit, Menu, Moon, PlayCircle, Sun } from 'lucide-react';
import { useAppStatus, type ModelStatus } from '../../state/AppStatusContext';
import { useSimulation } from '../../state/SimulationContext';
import { useTheme } from '../../state/ThemeContext';
import { formatUtcDateTime } from '../../lib/time';
import { Badge, type Tone } from '../ui/Badge';

const MODEL_LABEL: Record<ModelStatus, { text: string; tone: Tone }> = {
  checking: { text: 'Vérification…', tone: 'neutral' },
  loaded: { text: 'Chargé', tone: 'success' },
  unavailable: { text: 'Indisponible', tone: 'warning' },
  unknown: { text: 'Inconnu (backend hors ligne)', tone: 'neutral' },
};

function useSimulationLabel(): { text: string; tone: Tone } {
  const { backend } = useAppStatus();
  const sim = useSimulation();
  if (backend === 'checking') return { text: 'Connexion…', tone: 'neutral' };
  if (backend === 'offline') return { text: 'Hors ligne', tone: 'danger' };
  if (sim.error && !sim.snapshot) return { text: 'Erreur', tone: 'danger' };
  if (!sim.snapshot) return { text: 'Chargement…', tone: 'neutral' };
  if (sim.playing) return { text: `Lecture ×${sim.speed}`, tone: 'success' };
  if (!sim.hasNext) return { text: 'Fin du replay', tone: 'warning' };
  return { text: 'En pause', tone: 'info' };
}

export function TopBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { model, modelDetail } = useAppStatus();
  const { snapshot } = useSimulation();
  const { theme, toggleTheme } = useTheme();
  const simLabel = useSimulationLabel();
  const modelLabel = MODEL_LABEL[model];

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/85 backdrop-blur dark:border-slate-800 dark:bg-slate-900/85">
      <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Ouvrir le menu de navigation"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Menu aria-hidden="true" className="size-5" />
        </button>
        <p className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">CloudPredict</p>

        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <div className="hidden items-center gap-1.5 sm:flex" aria-live="polite">
            <PlayCircle aria-hidden="true" className="size-4 text-slate-400" />
            <span className="text-xs text-slate-500 dark:text-slate-400">Simulation</span>
            <Badge tone={simLabel.tone}>{simLabel.text}</Badge>
            {snapshot && (
              <span className="hidden text-xs tabular-nums text-slate-500 xl:inline dark:text-slate-400">{formatUtcDateTime(snapshot.timestamp)}</span>
            )}
          </div>
          <div className="flex items-center gap-1.5" aria-live="polite" title={modelDetail ?? undefined}>
            <BrainCircuit aria-hidden="true" className="size-4 text-slate-400" />
            <span className="hidden text-xs text-slate-500 sm:inline dark:text-slate-400">Modèle</span>
            <Badge tone={modelLabel.tone}>
              <span className="sm:hidden">Modèle : </span>
              {modelLabel.text}
            </Badge>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun aria-hidden="true" className="size-4.5" /> : <Moon aria-hidden="true" className="size-4.5" />}
          </button>
        </div>
      </div>
      {/* Statut de la simulation sur petit écran */}
      <div className="flex items-center gap-2 border-t border-slate-100 px-4 py-1.5 sm:hidden dark:border-slate-800">
        <span className="text-xs text-slate-500 dark:text-slate-400">Simulation</span>
        <Badge tone={simLabel.tone}>{simLabel.text}</Badge>
      </div>
    </header>
  );
}
