import { BrainCircuit, CircleCheck, CircleX, Clock, FunctionSquare, Hash, Sigma, TriangleAlert } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { StatCard } from '../components/ui/StatCard';
import { ApiErrorState, BackendUnavailableState, EmptyState, InlineNotice, LoadingState, ModelUnavailableState } from '../components/ui/StateViews';
import { CoefficientChart } from '../components/charts/CoefficientChart';
import { LossCurveChart } from '../components/charts/LossCurveChart';
import { useAsync } from '../hooks/useAsync';
import { api } from '../services/api';
import { useAppStatus } from '../state/AppStatusContext';
import { formatNumber, formatSigned } from '../lib/format';
import { EXPECTED_FEATURES, FEATURE_DESCRIPTIONS, TRAINING_TIME_CONVENTION } from '../lib/modelContract';
import type { ModelArtifactInfo, ModelEvaluation, ModelReferenceCheck } from '../types/api';

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const Code = ({ children }: { children: string }) => <code className="font-mono text-xs">{children}</code>;

/** Contrat attendu, affiché quand aucun modèle n'est chargé (proposition à confirmer). */
function ExpectedContract() {
  return (
    <Card title="Contrat attendu (proposition à confirmer)" description="Ce que l'application attend de model.json — ce ne sont pas des données du modèle">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Features, dans l'ordre d'entraînement attendu</h3>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {EXPECTED_FEATURES.map((f) => (
              <li key={f}>
                <Code>{f}</Code> <span className="text-slate-500 dark:text-slate-400">— {FEATURE_DESCRIPTIONS[f]}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="space-y-3 text-sm">
          <p>
            <strong>Format 1 (contrat proposé)</strong> : <Code>name</Code>, <Code>feature_names</Code>, <Code>weights</Code>, <Code>bias</Code>,{' '}
            <Code>prediction_horizon_minutes</Code> (= 5) et, si la standardisation est utilisée, <Code>means</Code> / <Code>stds</Code> dans le même
            ordre.
          </p>
          <p>
            <strong>Format 2 (natif du notebook)</strong> : le fichier <Code>polynomial_regression.json</Code> produit par le notebook d'entraînement (
            <Code>degree</Code>, <Code>weights</Code>, <Code>mean</Code>, <Code>std</Code>, <Code>metrics</Code>), complété par <Code>feature_names</Code> et{' '}
            <Code>prediction_horizon_minutes</Code>.
          </p>
          <p>
            Optionnel mais recommandé : <Code>reference_examples</Code> (entrées + prédiction brute attendue) pour vérifier automatiquement que le
            prétraitement de l'application reproduit celui de l'entraînement.
          </p>
          <p>
            Convention horaire observée dans les notebooks : fuseau <strong>{TRAINING_TIME_CONVENTION.timezone}</strong>, {TRAINING_TIME_CONVENTION.hour_formula}.
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            Métriques d'évaluation (MAE, RMSE, R², courbe de perte, comparaison Scikit-learn) : affichées uniquement si l'équipe ML les fournit.
            Détails : <Code>app/backend/models/README.md</Code>.
          </p>
        </div>
      </div>
    </Card>
  );
}

function EvaluationSection({ evaluation }: { evaluation: ModelEvaluation | null | undefined }) {
  const metrics = [
    { key: 'MAE', value: evaluation?.mae },
    { key: 'RMSE', value: evaluation?.rmse },
    { key: 'R²', value: evaluation?.r2 },
  ].filter((m): m is { key: string; value: number } => isNum(m.value));
  const loss = evaluation?.loss_curve?.filter(isNum) ?? [];
  const sk = evaluation?.sklearn_comparison;
  const skRows = sk
    ? [
        { key: 'MAE', ours: evaluation?.mae, theirs: sk.mae },
        { key: 'RMSE', ours: evaluation?.rmse, theirs: sk.rmse },
        { key: 'R²', ours: evaluation?.r2, theirs: sk.r2 },
      ].filter((r) => isNum(r.ours) || isNum(r.theirs))
    : [];

  const nothing = metrics.length === 0 && loss.length === 0 && skRows.length === 0;

  return (
    <Card title="Évaluation" description={evaluation?.dataset ? `Jeu d'évaluation : ${evaluation.dataset}` : "Uniquement les résultats fournis avec l'artefact"}>
      {nothing ? (
        <EmptyState compact title="Aucune donnée d'évaluation fournie">
          L'artefact ne contient ni métriques ni courbe de perte. Rien n'est estimé ou affiché à leur place.
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {metrics.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-3">
              {metrics.map((m) => (
                <StatCard key={m.key} label={m.key} value={formatNumber(m.value, 4)} tone="neutral" />
              ))}
            </div>
          )}
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-semibold">Courbe de perte</h3>
              {loss.length > 1 ? <LossCurveChart loss={loss} /> : <p className="text-sm text-slate-500">Non fournie.</p>}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Comparaison Scikit-learn</h3>
              {skRows.length > 0 ? (
                <table className="table-base">
                  <caption className="sr-only">Comparaison des métriques avec Scikit-learn</caption>
                  <thead>
                    <tr>
                      <th scope="col">Métrique</th>
                      <th scope="col">From scratch</th>
                      <th scope="col">Scikit-learn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {skRows.map((r) => (
                      <tr key={r.key}>
                        <th scope="row" className="!normal-case">{r.key}</th>
                        <td>{isNum(r.ours) ? formatNumber(r.ours, 4) : 'Non fourni'}</td>
                        <td>{isNum(r.theirs) ? formatNumber(r.theirs, 4) : 'Non fourni'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-sm text-slate-500">Non fournie.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

/** Contrôle automatique sur les exemples de référence de l'équipe ML. */
function ReferenceCheck({ check }: { check: ModelReferenceCheck | null | undefined }) {
  if (!check) {
    return (
      <InlineNotice tone="warning" icon={<TriangleAlert className="size-4" />}>
        Aucun exemple de référence (<Code>reference_examples</Code>) dans l'artefact : la concordance du prétraitement avec l'entraînement n'a pas pu
        être vérifiée automatiquement. Les prévisions restent à valider avec l'équipe ML.
      </InlineNotice>
    );
  }
  const passed = check.passed === true;
  return (
    <InlineNotice tone={passed ? 'info' : 'danger'} icon={passed ? <CircleCheck className="size-4" /> : <CircleX className="size-4" />}>
      <strong>{passed ? 'Exemples de référence reproduits' : 'Exemples de référence NON reproduits'}</strong> —{' '}
      {isNum(check.count) ? `${check.count} exemple(s)` : 'exemples'}, écart max {isNum(check.max_abs_error) ? formatNumber(check.max_abs_error, 6) : '—'}{' '}
      (tolérance {isNum(check.tolerance) ? formatNumber(check.tolerance, 6) : '—'}).
    </InlineNotice>
  );
}

function ModelDetails({ model, detail }: { model: ModelArtifactInfo; detail: string | null | undefined }) {
  const std = model.standardization;
  const standardized = !!std?.enabled;
  const time = model.time_convention ?? null;
  const degree = model.polynomial_degree ?? 1;
  const inputs = model.input_features ?? model.feature_names;
  const warnings = model.warnings ?? [];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard wrap label="Nom" value={<span className="text-base">{model.name}</span>} icon={<BrainCircuit className="size-5" />} />
        <StatCard
          wrap
          label="Type"
          value={<span className="text-base">{model.model_type}</span>}
          hint={model.source_format ? `Format : ${model.source_format}` : undefined}
          tone="neutral"
          icon={<FunctionSquare className="size-5" />}
        />
        <StatCard label="Horizon" value={`${model.prediction_horizon_minutes} min`} tone="cyan" icon={<Clock className="size-5" />} />
        <StatCard
          label="Features d'entrée"
          value={inputs.length}
          hint={degree > 1 ? `Degré ${degree} : ${model.feature_names.length} termes pondérés` : undefined}
          tone="neutral"
          icon={<Hash className="size-5" />}
        />
      </div>

      <div className="space-y-3">
        <ReferenceCheck check={model.reference_check} />
        {warnings.map((w) => (
          <InlineNotice key={w} tone="warning" icon={<TriangleAlert className="size-4" />}>
            {w}
          </InlineNotice>
        ))}
        {warnings.length === 0 && detail && (
          <InlineNotice tone="warning" icon={<TriangleAlert className="size-4" />}>
            {detail}
          </InlineNotice>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Formule de prédiction" actions={<Sigma aria-hidden="true" className="size-4 text-slate-400" />}>
          <div className="space-y-3 text-sm">
            <p className="rounded-lg bg-slate-50 p-3 font-mono text-xs dark:bg-slate-800/60">
              {degree > 1 ? (
                <>
                  φ(x) = monômes de degré 1 à {degree} des features d'entrée
                  <br />ŷ = b + Σⱼ wⱼ · φ′ⱼ{standardized ? '   avec   φ′ⱼ = (φⱼ(x) − μⱼ) / σⱼ' : '   avec   φ′ⱼ = φⱼ(x)'}
                </>
              ) : (
                <>ŷ = b + Σᵢ wᵢ · x′ᵢ{standardized ? '   avec   x′ᵢ = (xᵢ − μᵢ) / σᵢ' : '   avec   x′ᵢ = xᵢ'}</>
              )}
              <br />
              CPU prédit = min(100, max(0, ŷ))
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-slate-500">Biais (b)</dt>
              <dd className="font-mono tabular-nums">{formatSigned(model.bias, 6)}</dd>
              <dt className="text-slate-500">Standardisation</dt>
              <dd>{standardized ? <Badge tone="info">Activée (z-score)</Badge> : <Badge>Non appliquée</Badge>}</dd>
              <dt className="text-slate-500">Convention horaire</dt>
              <dd>
                {time ? `${time.timezone} — ${time.hour_formula}` : <span className="text-slate-500">Non précisée</span>}
                {time?.source && <span className="block text-xs text-slate-500 dark:text-slate-400">Source : {time.source}</span>}
              </dd>
              <dt className="text-slate-500">Features d'entrée</dt>
              <dd className="flex flex-wrap gap-1">
                {inputs.map((f) => (
                  <code key={f} className="rounded bg-slate-100 px-1 font-mono text-xs dark:bg-slate-800">
                    {f}
                  </code>
                ))}
              </dd>
            </dl>
          </div>
        </Card>
        <Card title="Coefficients" description="Positifs à droite (bleu), négatifs à gauche (ambre)">
          <CoefficientChart features={model.feature_names} weights={model.weights} standardized={standardized} />
        </Card>
      </div>

      <Card title="Table des coefficients" description={degree > 1 ? `${model.feature_names.length} termes polynomiaux` : undefined} bodyClassName="p-0">
        <div className="max-h-[32rem] overflow-auto">
          <table className="table-base">
            <caption className="sr-only">Coefficients et paramètres de standardisation par terme</caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">{degree > 1 ? 'Terme' : 'Feature'}</th>
                <th scope="col">Coefficient (w)</th>
                {standardized && <th scope="col">Moyenne (μ)</th>}
                {standardized && <th scope="col">Écart-type (σ)</th>}
              </tr>
            </thead>
            <tbody>
              {model.feature_names.map((f, i) => (
                <tr key={f}>
                  <td className="text-slate-500">{i + 1}</td>
                  <th scope="row" className="!normal-case !tracking-normal">
                    <code className="font-mono text-xs text-slate-900 dark:text-slate-100">{f}</code>
                    {FEATURE_DESCRIPTIONS[f] && <span className="ml-2 text-xs font-normal text-slate-500">{FEATURE_DESCRIPTIONS[f]}</span>}
                  </th>
                  <td className={model.weights[i] >= 0 ? 'font-mono text-blue-700 dark:text-blue-300' : 'font-mono text-amber-700 dark:text-amber-300'}>
                    {formatSigned(model.weights[i], 6)}
                  </td>
                  {standardized && <td className="font-mono">{formatNumber(std?.means?.[i], 4)}</td>}
                  {standardized && <td className="font-mono">{formatNumber(std?.stds?.[i], 4)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <EvaluationSection evaluation={model.evaluation} />
    </div>
  );
}

export function ModelInfoPage() {
  const { backend, health, refresh } = useAppStatus();
  // Rechargé si le backend change de modèle (statut ou nom).
  const modelKey = health ? `${health.model.status}|${health.model.name ?? ''}` : backend;
  const { data, error, loading, reload } = useAsync((signal) => api.model(signal), [modelKey], backend === 'online');

  let content;
  if (backend === 'checking') content = <LoadingState label="Connexion au backend…" />;
  else if (backend === 'offline')
    content = (
      <div className="space-y-6">
        <BackendUnavailableState onRetry={refresh} />
        <ExpectedContract />
      </div>
    );
  else if (loading) content = <LoadingState label="Chargement des métadonnées du modèle…" />;
  else if (error)
    content = (
      <div className="space-y-6">
        <ApiErrorState error={error} onRetry={reload} />
        {error.kind === 'model_unavailable' && <ExpectedContract />}
      </div>
    );
  else if (data && data.available && data.model) content = <ModelDetails model={data.model} detail={data.detail} />;
  else
    content = (
      <div className="space-y-6">
        <ModelUnavailableState>
          {data?.status === 'invalid' ? 'Le fichier du modèle a été rejeté : ' : ''}
          {data?.detail ?? "Aucun artefact model.json n'est chargé par le backend. Les prévisions restent indisponibles dans toute l'application."}
        </ModelUnavailableState>
        <ExpectedContract />
      </div>
    );

  const loadedType = data?.available && data.model ? data.model.model_type : null;

  return (
    <>
      <PageHeader
        title="Model Information"
        description="Modèle de régression entraîné from scratch par l'équipe ML : contrat, coefficients et évaluation fournie. Prévision du CPU à +5 minutes."
        badges={loadedType ? <Badge tone="info">{loadedType}</Badge> : <Badge>Aucun modèle chargé</Badge>}
      />
      {content}
    </>
  );
}
