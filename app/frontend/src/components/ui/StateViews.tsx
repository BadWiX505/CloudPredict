import type { ReactNode } from 'react';
import { BrainCircuit, CircleAlert, Inbox, LoaderCircle, RefreshCw, SearchX, ServerOff, TriangleAlert } from 'lucide-react';
import type { ApiError } from '../../services/errors';
import { cn } from '../../lib/cn';
import { Button } from './Button';

interface StateBoxProps {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  tone?: 'neutral' | 'warning' | 'danger';
  compact?: boolean;
  role?: 'status' | 'alert';
}

function StateBox({ icon, title, children, action, tone = 'neutral', compact, role = 'status' }: StateBoxProps) {
  return (
    <div
      role={role}
      className={cn(
        'flex flex-col items-center justify-center rounded-lg border border-dashed text-center',
        compact ? 'gap-1.5 px-4 py-6' : 'gap-2 px-6 py-10',
        tone === 'neutral' && 'border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400',
        tone === 'warning' && 'border-amber-300 bg-amber-50/50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/5 dark:text-amber-300',
        tone === 'danger' && 'border-red-300 bg-red-50/50 text-red-700 dark:border-red-500/40 dark:bg-red-500/5 dark:text-red-300',
      )}
    >
      <div aria-hidden="true">{icon}</div>
      <p className="text-sm font-semibold">{title}</p>
      {children && <div className="max-w-md text-xs leading-relaxed opacity-90">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = 'Chargement…', compact }: { label?: string; compact?: boolean }) {
  return (
    <StateBox compact={compact} icon={<LoaderCircle className="size-6 animate-spin text-blue-500" />} title={label} />
  );
}

export function EmptyState({ title, children, action, compact }: { title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <StateBox compact={compact} icon={<Inbox className="size-6" />} title={title} action={action}>
      {children}
    </StateBox>
  );
}

export function BackendUnavailableState({ onRetry, children, compact }: { onRetry?: () => void; children?: ReactNode; compact?: boolean }) {
  return (
    <StateBox
      compact={compact}
      tone="danger"
      icon={<ServerOff className="size-6" />}
      title="Backend indisponible"
      action={
        onRetry && (
          <Button size="sm" onClick={onRetry} icon={<RefreshCw aria-hidden="true" className="size-3.5" />}>
            Réessayer
          </Button>
        )
      }
    >
      {children ?? "L'API CloudPredict ne répond pas. Démarrez le backend FastAPI puis réessayez. Aucune donnée n'est inventée en son absence."}
    </StateBox>
  );
}

export function ModelUnavailableState({ children, compact }: { children?: ReactNode; compact?: boolean }) {
  return (
    <StateBox compact={compact} tone="warning" icon={<BrainCircuit className="size-6" />} title="Modèle indisponible">
      {children ?? "Le modèle de régression n'est pas chargé par le backend : aucune prévision ne peut être calculée."}
    </StateBox>
  );
}

export function ErrorState({ title = 'Erreur', message, onRetry, compact }: { title?: string; message: string; onRetry?: () => void; compact?: boolean }) {
  return (
    <StateBox
      compact={compact}
      role="alert"
      tone="danger"
      icon={<CircleAlert className="size-6" />}
      title={title}
      action={
        onRetry && (
          <Button size="sm" onClick={onRetry} icon={<RefreshCw aria-hidden="true" className="size-3.5" />}>
            Réessayer
          </Button>
        )
      }
    >
      {message}
    </StateBox>
  );
}

/** Choisit l'état à afficher selon la catégorie de l'erreur API. */
export function ApiErrorState({ error, onRetry, compact, modelMessage }: { error: ApiError; onRetry?: () => void; compact?: boolean; modelMessage?: ReactNode }) {
  switch (error.kind) {
    case 'backend_unavailable':
      return <BackendUnavailableState onRetry={onRetry} compact={compact} />;
    case 'model_unavailable':
      return (
        <ModelUnavailableState compact={compact}>
          {modelMessage ?? error.message}
        </ModelUnavailableState>
      );
    case 'service_unavailable':
      return (
        <StateBox compact={compact} tone="warning" icon={<TriangleAlert className="size-6" />} title="Service indisponible" action={onRetry && <Button size="sm" onClick={onRetry}>Réessayer</Button>}>
          {error.message}
        </StateBox>
      );
    case 'not_found':
      return (
        <StateBox compact={compact} icon={<SearchX className="size-6" />} title="Introuvable">
          {error.message}
        </StateBox>
      );
    case 'validation':
      return <ErrorState compact={compact} title="Entrée invalide" message={error.message} />;
    default:
      return <ErrorState compact={compact} message={error.message} onRetry={onRetry} />;
  }
}

/** Bandeau compact (ex. au-dessus d'un formulaire). */
export function InlineNotice({ tone = 'info', icon, children }: { tone?: 'info' | 'warning' | 'danger'; icon?: ReactNode; children: ReactNode }) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed',
        tone === 'info' && 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200',
        tone === 'warning' && 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
        tone === 'danger' && 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200',
      )}
    >
      {icon && <span aria-hidden="true" className="mt-px shrink-0">{icon}</span>}
      <div>{children}</div>
    </div>
  );
}
