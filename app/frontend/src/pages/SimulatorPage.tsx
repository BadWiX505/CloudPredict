import { useMemo, useState, type FormEvent } from 'react';
import { Cpu, GitCompare, HardDrive, Info, MemoryStick, Network, Sparkles, Wand2 } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { SimulatedTag } from '../components/ui/SimulatedTag';
import { Card } from '../components/ui/Card';
import { Badge, RiskBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { FieldWrapper, NumberField, SelectField } from '../components/ui/Fields';
import { ApiErrorState, EmptyState, InlineNotice } from '../components/ui/StateViews';
import { StatCard } from '../components/ui/StatCard';
import { ScenarioHistoryChart, type ScenarioPoint } from '../components/charts/ScenarioHistoryChart';
import { useApiAction } from '../hooks/useAsync';
import { api } from '../services/api';
import { useAppStatus } from '../state/AppStatusContext';
import { useSettings } from '../state/SettingsContext';
import { SCENARIOS } from '../lib/scenarios';
import { formatKbps, formatNumber, formatPercent, formatPoints } from '../lib/format';
import { riskFromCpu } from '../lib/status';
import { formatUtcDateTime, formatUtcTime, nowFloor5Utc, shiftMinutes, utcInputToIso } from '../lib/time';
import {
  FIELD_META,
  FORM_LABELS,
  changedFields,
  emptyForm,
  formFromScenario,
  formsEqual,
  validateForm,
  type FormKey,
  type SimulatorForm,
} from '../lib/simulatorForm';
import type { PredictRequest, PredictResponse, ScenarioGenerateResponse, ScenarioId } from '../types/api';

interface Snapshot {
  form: SimulatorForm;
  result: PredictResponse;
}

const METRIC_KEYS = ['cpu_usage', 'mem_usage', 'disk_read', 'disk_write', 'net_rx', 'net_tx'] as const;

function PredictionSummary({ title, snap, threshold, accent }: { title: string; snap: Snapshot; threshold: number; accent: 'cyan' | 'amber' }) {
  const p = snap.result;
  const current = Number(snap.form.cpu_usage);
  return (
    <div className={accent === 'cyan' ? 'rounded-lg border border-cyan-200 p-4 dark:border-cyan-500/30' : 'rounded-lg border border-amber-200 p-4 dark:border-amber-500/30'}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</p>
        <RiskBadge status={riskFromCpu(p.predicted_cpu, threshold)} />
      </div>
      <p className="mt-2 text-3xl font-semibold tabular-nums">{formatPercent(p.predicted_cpu)}</p>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
        <dt>Prévue pour</dt>
        <dd className="tabular-nums">{formatUtcDateTime(p.target_timestamp)}</dd>
        <dt>Variation</dt>
        <dd className="tabular-nums">{formatPoints(p.predicted_cpu - current)}</dd>
        <dt>Sortie brute</dt>
        <dd className="tabular-nums">{formatNumber(p.raw_prediction, 3)}</dd>
        <dt>Bornage [0, 100]</dt>
        <dd>{p.clipped ? 'Appliqué' : 'Non nécessaire'}</dd>
      </dl>
    </div>
  );
}

export function SimulatorPage() {
  const { backend } = useAppStatus();
  const { alertThreshold } = useSettings();
  const online = backend === 'online';

  const [scenario, setScenario] = useState<ScenarioId>('custom');
  const [seed, setSeed] = useState('');
  const [form, setForm] = useState<SimulatorForm>(() => emptyForm(nowFloor5Utc()));
  const [submitted, setSubmitted] = useState(false);
  const [whatIf, setWhatIf] = useState(false);
  const [reference, setReference] = useState<Snapshot | null>(null);
  const [variant, setVariant] = useState<Snapshot | null>(null);

  const generate = useApiAction((args: { scenario: Exclude<ScenarioId, 'custom'>; seed: number | null }, signal) =>
    api.generateScenario({ scenario: args.scenario, seed: args.seed }, signal),
  );
  const predict = useApiAction((req: PredictRequest, signal) => api.predict(req, signal));

  const { errors, request } = useMemo(() => validateForm(form), [form]);
  const shownErrors = submitted ? errors : {};

  const update = (key: FormKey, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (scenario !== 'custom') setScenario('custom');
  };

  const onGenerate = async () => {
    if (scenario === 'custom') return;
    const s = seed.trim() === '' ? null : Number(seed);
    const res: ScenarioGenerateResponse | null = await generate.run({ scenario, seed: Number.isInteger(s) ? s : null });
    if (res) {
      setForm(formFromScenario(res));
      setSubmitted(false);
    }
  };

  const onPredict = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!request) return;
    const snapForm = { ...form };
    const result = await predict.run(request);
    if (!result) return;
    if (whatIf && reference) setVariant({ form: snapForm, result });
    else {
      setReference({ form: snapForm, result });
      setVariant(null);
    }
  };

  const toggleWhatIf = () => {
    setWhatIf((w) => !w);
    setVariant(null);
  };

  const latest = whatIf && variant ? variant : reference;
  const stale = latest !== null && !formsEqual(latest.form, form);

  // Historique récent tracé à partir des saisies valides (aucune valeur inventée).
  const chartData: ScenarioPoint[] = useMemo(() => {
    const val = (k: FormKey) => (form[k].trim() === '' || !Number.isFinite(Number(form[k])) ? null : Number(form[k]));
    const ts = utcInputToIso(form.timestamp);
    const lbl = (m: number) => (ts ? formatUtcTime(shiftMinutes(ts, m)) : `t${m >= 0 ? '+' : '−'}${Math.abs(m)}`);
    const rows: ScenarioPoint[] = [
      { label: lbl(-15), measured: val('cpu_lag_15'), forecast: null, variant: null },
      { label: lbl(-10), measured: val('cpu_lag_10'), forecast: null, variant: null },
      { label: lbl(-5), measured: val('cpu_lag_5'), forecast: null, variant: null },
      { label: lbl(0), measured: val('cpu_usage'), forecast: null, variant: null },
    ];
    // Les prévisions ne sont tracées que si elles correspondent aux entrées affichées.
    if (reference && !stale) {
      const showVariant = whatIf && variant !== null;
      // Chaque prévision part du CPU (t) de SES propres entrées.
      const refCpu = Number(reference.form.cpu_usage);
      rows[3].forecast = showVariant && Number.isFinite(refCpu) ? refCpu : rows[3].measured;
      if (showVariant) rows[3].variant = rows[3].measured;
      rows.push({
        label: `${lbl(5)} (prévu)`,
        measured: null,
        forecast: reference.result.predicted_cpu,
        variant: showVariant ? variant.result.predicted_cpu : null,
      });
    }
    return rows;
  }, [form, reference, variant, whatIf, stale]);

  const hasAnyMeasure = chartData.some((r) => r.measured !== null);
  const changed = reference && variant ? changedFields(reference.form, variant.form) : [];
  const delta = reference && variant ? variant.result.predicted_cpu - reference.result.predicted_cpu : null;

  return (
    <>
      <PageHeader
        title="Workload Simulator"
        description="Composez une charge (scénario simulé ou saisie manuelle) et interrogez le modèle sur le CPU attendu à +5 minutes."
        badges={<SimulatedTag />}
        actions={
          <Button variant={whatIf ? 'primary' : 'secondary'} onClick={toggleWhatIf} aria-pressed={whatIf} icon={<GitCompare aria-hidden="true" className="size-4" />}>
            Mode What-if {whatIf ? 'activé' : 'désactivé'}
          </Button>
        }
      />

      {whatIf && (
        <div className="mb-6">
          <InlineNotice tone="warning" icon={<Info className="size-4" />}>
            <strong>Réponses hypothétiques du modèle, sans conclusion causale.</strong> Le mode What-if fige une prédiction de référence et la compare à une
            nouvelle prédiction indépendante obtenue avec des entrées modifiées. L'écart décrit le comportement du modèle, pas l'effet réel d'un changement sur une VM.
          </InlineNotice>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-2">
          <Card title="Scénario" description="Les valeurs des scénarios prédéfinis sont générées par le backend (simulation).">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                id="scenario"
                label="Type de charge"
                value={scenario}
                onChange={(v) => setScenario(v)}
                options={SCENARIOS.map((s) => ({ value: s.id, label: s.label }))}
                hint={SCENARIOS.find((s) => s.id === scenario)?.description}
                className="sm:col-span-2"
              />
              <NumberField id="seed" label="Graine (facultative)" value={seed} onChange={setSeed} step={1} min={0} hint="Même graine → mêmes valeurs." disabled={scenario === 'custom'} />
              <div className="flex items-end">
                <Button
                  className="w-full"
                  onClick={() => void onGenerate()}
                  disabled={scenario === 'custom' || !online || generate.loading}
                  disabledReason={scenario === 'custom' ? 'Saisissez les valeurs manuellement.' : !online ? 'Backend indisponible : génération impossible.' : undefined}
                  icon={<Wand2 aria-hidden="true" className="size-4" />}
                >
                  {generate.loading ? 'Génération…' : 'Générer les valeurs'}
                </Button>
              </div>
            </div>
            {scenario !== 'custom' && !online && (
              <p className="mt-3 text-xs text-red-600 dark:text-red-400">Backend indisponible : la génération de scénarios est désactivée.</p>
            )}
            {generate.error && (
              <div className="mt-4">
                <ApiErrorState error={generate.error} compact />
              </div>
            )}
          </Card>

          <Card title="Mesures" description="Utilisations en %, débits en KB/s. L'horodatage est saisi en UTC.">
            <form onSubmit={(e) => void onPredict(e)} noValidate className="space-y-5">
              <FieldWrapper
                id="timestamp"
                label={FORM_LABELS.timestamp}
                error={shownErrors.timestamp}
                hint="Heure UTC explicite (convention d'entraînement), utilisée pour hour_sin/hour_cos et les lags."
              >
                <input
                  id="timestamp"
                  type="datetime-local"
                  step={300}
                  value={form.timestamp}
                  onChange={(e) => update('timestamp', e.target.value)}
                  aria-invalid={shownErrors.timestamp ? true : undefined}
                  aria-describedby={shownErrors.timestamp ? 'timestamp-error' : 'timestamp-hint'}
                  className="input-base"
                />
              </FieldWrapper>

              <fieldset>
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Métriques courantes (t)</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {METRIC_KEYS.map((k) => (
                    <NumberField
                      key={k}
                      id={k}
                      label={FIELD_META[k].label}
                      unit={FIELD_META[k].unit}
                      value={form[k]}
                      onChange={(v) => update(k, v)}
                      min={0}
                      max={FIELD_META[k].unit === '%' ? 100 : undefined}
                      error={shownErrors[k]}
                    />
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Mesures CPU passées</legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(['cpu_lag_5', 'cpu_lag_10', 'cpu_lag_15'] as const).map((k) => (
                    <NumberField key={k} id={k} label={FIELD_META[k].label} unit="%" value={form[k]} onChange={(v) => update(k, v)} min={0} max={100} error={shownErrors[k]} />
                  ))}
                </div>
              </fieldset>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!online || predict.loading}
                  disabledReason={!online ? 'Backend indisponible : prédiction impossible.' : undefined}
                  icon={<Sparkles aria-hidden="true" className="size-4" />}
                >
                  {predict.loading ? 'Prédiction…' : whatIf && reference ? 'Prédire la variante' : 'Prédire'}
                </Button>
                {whatIf && reference && (
                  <Button onClick={() => setForm({ ...reference.form })}>Restaurer les entrées de référence</Button>
                )}
                {!online && <span className="text-xs text-red-600 dark:text-red-400">Backend indisponible : aucune prédiction possible.</span>}
              </div>
              {submitted && Object.keys(errors).length > 0 && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  Corrigez les {Object.keys(errors).length} champ(s) signalé(s) : aucune valeur manquante n'est complétée automatiquement.
                </p>
              )}
            </form>
          </Card>
        </div>

        <div className="space-y-6 xl:col-span-3">
          <Card title="Charge actuelle" description="Valeurs saisies ou générées (simulées)">
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
              <StatCard label="CPU" value={formatPercent(form.cpu_usage === '' ? null : Number(form.cpu_usage))} icon={<Cpu className="size-5" />} />
              <StatCard label="Mémoire" value={formatPercent(form.mem_usage === '' ? null : Number(form.mem_usage))} tone="neutral" icon={<MemoryStick className="size-5" />} />
              <StatCard
                label="Réseau rx / tx"
                value={<span className="text-base">{formatKbps(form.net_rx === '' ? null : Number(form.net_rx))} / {formatKbps(form.net_tx === '' ? null : Number(form.net_tx))}</span>}
                tone="cyan"
                icon={<Network className="size-5" />}
              />
              <StatCard
                label="Disque r / w"
                value={<span className="text-base">{formatKbps(form.disk_read === '' ? null : Number(form.disk_read))} / {formatKbps(form.disk_write === '' ? null : Number(form.disk_write))}</span>}
                tone="neutral"
                icon={<HardDrive className="size-5" />}
              />
            </div>
          </Card>

          <Card title="Historique récent et prévision">
            {hasAnyMeasure ? (
              <ScenarioHistoryChart data={chartData} showVariant={whatIf && variant !== null} />
            ) : (
              <EmptyState compact title="Aucune mesure saisie">Générez un scénario ou saisissez les mesures pour afficher l'historique.</EmptyState>
            )}
          </Card>

          <Card
            title={whatIf ? 'Comparaison What-if' : 'Prévision'}
            description={whatIf ? 'Référence figée vs nouvelle prédiction indépendante' : 'Réponse du modèle pour les entrées soumises'}
            actions={whatIf ? <Badge tone="warning">Hypothétique</Badge> : undefined}
          >
            {predict.error ? (
              <ApiErrorState error={predict.error} compact modelMessage="Le modèle n'est pas chargé : la prédiction ne peut pas être calculée." />
            ) : !reference ? (
              <EmptyState compact title="Aucune prévision">
                {online ? 'Soumettez des mesures valides pour obtenir une prévision du modèle.' : 'Backend indisponible : aucune prévision ne peut être obtenue.'}
              </EmptyState>
            ) : (
              <div className="space-y-4">
                {stale && (
                  <InlineNotice tone="info" icon={<Info className="size-4" />}>
                    Les entrées ont changé depuis la dernière prédiction : {whatIf ? 'soumettez-les pour obtenir une variante.' : 'soumettez-les à nouveau.'}
                  </InlineNotice>
                )}
                <div className={whatIf ? 'grid gap-4 md:grid-cols-2' : ''}>
                  <PredictionSummary title={whatIf ? 'Référence' : 'Prévision à +5 min'} snap={reference} threshold={alertThreshold} accent="cyan" />
                  {whatIf &&
                    (variant ? (
                      <PredictionSummary title="Variante" snap={variant} threshold={alertThreshold} accent="amber" />
                    ) : (
                      <EmptyState compact title="Pas encore de variante">Modifiez les entrées puis cliquez sur « Prédire la variante ».</EmptyState>
                    ))}
                </div>
                {whatIf && variant && (
                  <div className="rounded-lg bg-slate-50 p-4 text-sm dark:bg-slate-800/50">
                    <p>
                      Écart de la variante par rapport à la référence : <strong className="tabular-nums">{formatPoints(delta)}</strong>
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Entrées modifiées : {changed.length ? changed.map((k) => `${FORM_LABELS[k]} (${reference.form[k] || '—'} → ${variant.form[k] || '—'})`).join(' ; ') : 'aucune'}.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => { setReference(variant); setVariant(null); }}>
                        Utiliser la variante comme référence
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

