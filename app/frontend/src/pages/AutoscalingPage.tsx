import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Check, Clock, Equal, RotateCcw, ScrollText, SlidersHorizontal } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { SimulatedTag } from '../components/ui/SimulatedTag';
import { Card } from '../components/ui/Card';
import { Badge, type Tone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { NumberField } from '../components/ui/Fields';
import { ApiErrorState, EmptyState, InlineNotice } from '../components/ui/StateViews';
import { CapacityChart } from '../components/charts/CapacityChart';
import { useApiAction } from '../hooks/useAsync';
import { api } from '../services/api';
import { useAppStatus } from '../state/AppStatusContext';
import { useSimulation } from '../state/SimulationContext';
import { formatPercent } from '../lib/format';
import { formatUtcDateTime } from '../lib/time';
import { validateScaling, type ScalingForm } from '../lib/autoscaling';
import type { AutoscalingLogEntry, AutoscalingRequest, ScalingAction } from '../types/api';

const ACTION_META: Record<ScalingAction, { label: string; tone: Tone; icon: typeof ArrowUp }> = {
  scale_up: { label: 'Augmenter', tone: 'warning', icon: ArrowUp },
  scale_down: { label: 'Réduire', tone: 'cyan', icon: ArrowDown },
  maintain: { label: 'Maintenir', tone: 'success', icon: Equal },
};

function ActionBadge({ action }: { action: ScalingAction }) {
  const m = ACTION_META[action];
  const Icon = m.icon;
  return (
    <Badge tone={m.tone} icon={<Icon aria-hidden="true" className="size-3" />}>
      {m.label}
    </Badge>
  );
}

export function AutoscalingPage() {
  const { backend } = useAppStatus();
  const sim = useSimulation();
  const online = backend === 'online';
  const [form, setForm] = useState<ScalingForm>({ high: '75', low: '25', min: '1', max: '5' });
  const [submitted, setSubmitted] = useState(false);
  const [journal, setJournal] = useState<AutoscalingLogEntry[]>([]);
  /**
   * Capacité simulée détenue par CE navigateur (aucun état serveur) : vide =
   * valeurs initiales de l'inventaire ; sinon envoyée en `current_instances`.
   */
  const [instances, setInstances] = useState<Record<string, number>>({});
  const [appliedAt, setAppliedAt] = useState<string | null>(null);

  const recommend = useApiAction((req: AutoscalingRequest, signal) => api.recommendAutoscaling(req, signal));
  const resetRecommend = recommend.reset;

  // Reset du replay : la capacité simulée et la recommandation en cours (ou
  // reçue) appartiennent à l'ancienne simulation et sont abandonnées.
  useEffect(() => {
    resetRecommend();
    setInstances({});
    setAppliedAt(null);
  }, [sim.epoch, resetRecommend]);
  const res = recommend.data;
  const { errors, values } = validateScaling(form);
  const shown = submitted ? errors : {};

  // Journal de session : chaque réponse ajoute ses entrées (dédoublonnées).
  useEffect(() => {
    if (!res) return;
    setJournal((prev) => {
      const key = (e: AutoscalingLogEntry) => `${e.timestamp}|${e.vm_id}|${e.action}|${e.to_instances}`;
      const seen = new Set(prev.map(key));
      return [...res.log.filter((e) => !seen.has(key(e))), ...prev].slice(0, 200);
    });
  }, [res]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!values) return;
    setAppliedAt(null);
    const hasOverrides = Object.keys(instances).length > 0;
    void recommend.run({ ...values, cursor: sim.cursor, ...(hasOverrides ? { current_instances: instances } : {}) });
  };

  const set = (k: keyof ScalingForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const applied = res !== null && appliedAt === res.timestamp;
  const applyRecommendations = () => {
    if (!res) return;
    setInstances(Object.fromEntries(res.decisions.map((d) => [d.vm_id, d.recommended_instances])));
    setAppliedAt(res.timestamp);
  };
  const resetInstances = () => {
    setInstances({});
    setAppliedAt(null);
    resetRecommend();
  };
  const customCapacity = Object.keys(instances).length > 0;
  const staleNote =
    res && sim.snapshot && res.timestamp !== sim.snapshot.timestamp
      ? `Calculées pour l'observation du ${formatUtcDateTime(res.timestamp)} ; le replay est maintenant au ${formatUtcDateTime(sim.snapshot.timestamp)}. Relancez le calcul.`
      : null;

  return (
    <>
      <PageHeader
        title="Autoscaling"
        description="Recommandations de mise à l'échelle fondées sur le CPU prédit à +5 minutes : +1 instance au-dessus du seuil haut, −1 sous le seuil bas, maintien entre les deux."
        badges={<SimulatedTag label="Capacité simulée" />}
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Politique" description="Seuils sur le CPU prédit et bornes d'instances" actions={<SlidersHorizontal aria-hidden="true" className="size-4 text-slate-400" />}>
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <NumberField id="high" label="Seuil haut" unit="%" value={form.high} onChange={set('high')} min={0} max={100} error={shown.high} />
              <NumberField id="low" label="Seuil bas" unit="%" value={form.low} onChange={set('low')} min={0} max={100} error={shown.low} />
              <NumberField id="min" label="Instances min." value={form.min} onChange={set('min')} min={1} step={1} error={shown.min} />
              <NumberField id="max" label="Instances max." value={form.max} onChange={set('max')} min={1} step={1} error={shown.max} />
            </div>
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={!online || !sim.snapshot || recommend.loading}
              disabledReason={!online ? 'Backend indisponible : recommandations impossibles.' : !sim.snapshot ? 'Simulation non chargée.' : undefined}
            >
              {recommend.loading ? 'Calcul…' : 'Calculer les recommandations'}
            </Button>
            {!online && <p className="text-xs text-red-600 dark:text-red-400">Backend indisponible : aucune recommandation ne peut être calculée.</p>}
            <p className="text-xs text-slate-500 dark:text-slate-400">Contraintes : 0 ≤ seuil bas &lt; seuil haut ≤ 100 et 1 ≤ min ≤ max.</p>
            <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Capacité simulée : {customCapacity ? 'modifiée dans cette session (recommandations appliquées).' : "valeurs initiales de l'inventaire."} Aucune
                ressource réelle n'est provisionnée.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={applyRecommendations}
                  disabled={!res || applied || recommend.loading}
                  disabledReason={!res ? 'Calculez des recommandations avant de les appliquer.' : applied ? 'Déjà appliquées : relancez le calcul.' : undefined}
                  icon={<Check aria-hidden="true" className="size-3.5" />}
                >
                  Appliquer (simulation)
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={resetInstances}
                  disabled={!customCapacity}
                  disabledReason="La capacité est déjà celle de l'inventaire."
                  icon={<RotateCcw aria-hidden="true" className="size-3.5" />}
                >
                  Capacité initiale
                </Button>
              </div>
            </div>
          </form>
        </Card>

        <Card className="xl:col-span-2" title="Capacité actuelle vs suggérée" description="Nombre d'instances par VM (simulation)">
          {res && !recommend.error && (applied || staleNote) && (
            <div className="mb-3">
              {applied ? (
                <InlineNotice tone="info" icon={<Check className="size-4" />}>
                  Recommandations appliquées à la capacité simulée. Relancez le calcul pour obtenir la décision suivante.
                </InlineNotice>
              ) : (
                <InlineNotice tone="warning" icon={<Clock className="size-4" />}>
                  {staleNote}
                </InlineNotice>
              )}
            </div>
          )}
          {recommend.error ? (
            <ApiErrorState error={recommend.error} compact modelMessage="Le modèle est indisponible : les recommandations reposent sur le CPU prédit." />
          ) : res ? (
            <CapacityChart data={res.decisions.map((d) => ({ name: d.name, current: d.current_instances, suggested: d.recommended_instances }))} />
          ) : (
            <EmptyState compact title="Aucune recommandation">
              {online ? 'Réglez la politique puis lancez le calcul.' : 'Backend indisponible : aucune recommandation ne peut être calculée.'}
            </EmptyState>
          )}
        </Card>
      </div>

      <Card className="mt-6" title="Recommandations par VM" description={res ? `Calculées pour l'observation du ${formatUtcDateTime(res.timestamp)}` : undefined} bodyClassName="p-0">
        {!res ? (
          <div className="p-5">
            <EmptyState compact title="Aucune décision">Les actions apparaîtront après le calcul.</EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <caption className="sr-only">Recommandations d'autoscaling par VM</caption>
              <thead>
                <tr>
                  <th scope="col">VM</th>
                  <th scope="col">CPU actuel</th>
                  <th scope="col">CPU prédit</th>
                  <th scope="col">Instances</th>
                  <th scope="col">Action</th>
                  <th scope="col">Raison</th>
                </tr>
              </thead>
              <tbody>
                {res.decisions.map((d) => (
                  <tr key={d.vm_id}>
                    <th scope="row" className="!normal-case !tracking-normal text-sm font-medium text-slate-900 dark:text-slate-100">
                      {d.name}
                    </th>
                    <td>{formatPercent(d.current_cpu)}</td>
                    <td className={d.predicted_cpu === null ? 'text-slate-400' : undefined}>{d.predicted_cpu === null ? 'Modèle indisponible' : formatPercent(d.predicted_cpu)}</td>
                    <td>
                      {d.current_instances} → <strong>{d.recommended_instances}</strong>
                    </td>
                    <td>
                      <ActionBadge action={d.action} />
                      {d.limit_reached && <Badge className="ml-1" tone="neutral">Borne atteinte</Badge>}
                    </td>
                    <td className="text-xs text-slate-600 dark:text-slate-400">{d.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        className="mt-6"
        title="Journal des recommandations"
        description="Horodatage de l'observation, prévision et recommandation (session courante)"
        actions={
          journal.length > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => setJournal([])}>
              Vider
            </Button>
          ) : (
            <ScrollText aria-hidden="true" className="size-4 text-slate-400" />
          )
        }
      >
        {journal.length === 0 ? (
          <EmptyState compact title="Journal vide" />
        ) : (
          <ol className="max-h-80 space-y-2 overflow-y-auto pr-1" aria-label="Journal des recommandations">
            {journal.map((e) => (
              <li key={`${e.timestamp}-${e.vm_id}-${e.action}-${e.to_instances}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 pb-2 text-sm last:border-0 dark:border-slate-800">
                <time dateTime={e.timestamp} className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {formatUtcDateTime(e.timestamp)}
                </time>
                <span className="font-medium">{e.name}</span>
                <span className="text-xs text-slate-600 dark:text-slate-400">prédit {e.predicted_cpu === null ? 'indisponible' : formatPercent(e.predicted_cpu)}</span>
                <ActionBadge action={e.action} />
                <span className="text-xs tabular-nums">
                  {e.from_instances} → {e.to_instances}
                </span>
                <span className="w-full text-xs text-slate-500 dark:text-slate-400">{e.reason}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </>
  );
}
