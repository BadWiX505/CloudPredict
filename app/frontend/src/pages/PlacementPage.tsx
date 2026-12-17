import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CircleCheck, Clock, Compass, PackagePlus, Server } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { SimulatedTag } from '../components/ui/SimulatedTag';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { NumberField, parseNumber } from '../components/ui/Fields';
import { ApiErrorState, EmptyState, InlineNotice } from '../components/ui/StateViews';
import { useApiAction } from '../hooks/useAsync';
import { api } from '../services/api';
import { useAppStatus } from '../state/AppStatusContext';
import { useSimulation } from '../state/SimulationContext';
import { formatGib, formatPercent, formatVcpu, MISSING } from '../lib/format';
import { forecastUnavailableLabel, predictedCpu } from '../lib/status';
import { formatUtcDateTime } from '../lib/time';
import type { PlacementCandidate, PlacementRequest, VmSummary } from '../types/api';

interface Row {
  vm_id: string;
  name: string;
  vcpus: number;
  current_cpu: number;
  predicted_cpu: number | null;
  predictedLabel: string;
  memory_available_gib: number;
  margin: number | null;
  fit: 'recommended' | 'alternative' | 'insufficient' | null;
  reason?: string;
}

/** Ligne affichée avant toute recommandation : capacités issues de l'inventaire. */
function rowFromVm(vm: VmSummary): Row {
  const p = predictedCpu(vm.forecast);
  return {
    vm_id: vm.id,
    name: vm.name,
    vcpus: vm.vcpus,
    current_cpu: vm.current.cpu_usage,
    predicted_cpu: p,
    predictedLabel: p === null ? forecastUnavailableLabel(vm.forecast) : formatPercent(p),
    memory_available_gib: vm.memory_gib * (1 - vm.current.mem_usage / 100),
    // Marge calculée par le backend uniquement (étape 4) : rien n'est estimé ici.
    margin: null,
    fit: null,
  };
}

function rowFromCandidate(c: PlacementCandidate, fit: Row['fit']): Row {
  return {
    vm_id: c.vm_id,
    name: c.name,
    vcpus: c.vcpus,
    current_cpu: c.current_cpu,
    predicted_cpu: c.predicted_cpu,
    predictedLabel: c.predicted_cpu === null ? 'Modèle indisponible' : formatPercent(c.predicted_cpu),
    memory_available_gib: c.memory_available_gib,
    margin: c.predicted_cpu_margin_vcpus,
    fit,
    reason: c.reason,
  };
}

const FIT_BADGE: Record<NonNullable<Row['fit']>, { label: string; tone: 'success' | 'info' | 'danger' }> = {
  recommended: { label: 'Recommandée', tone: 'success' },
  alternative: { label: 'Alternative', tone: 'info' },
  insufficient: { label: 'Insuffisante', tone: 'danger' },
};

export function PlacementPage() {
  const { backend } = useAppStatus();
  const sim = useSimulation();
  const online = backend === 'online';
  const [cpu, setCpu] = useState('2');
  const [mem, setMem] = useState('4');
  const [submitted, setSubmitted] = useState(false);

  const recommend = useApiAction((req: PlacementRequest, signal) => api.recommendPlacement(req, signal));
  const res = recommend.data;
  const resetRecommend = recommend.reset;

  // Après un reset du replay, une recommandation (reçue ou en cours) porte sur
  // l'ancienne simulation : elle est abandonnée.
  useEffect(() => resetRecommend(), [sim.epoch, resetRecommend]);

  const staleNote =
    res && sim.snapshot && res.timestamp !== sim.snapshot.timestamp
      ? `Recommandation calculée pour l'observation du ${formatUtcDateTime(res.timestamp)} ; le replay est maintenant au ${formatUtcDateTime(sim.snapshot.timestamp)}. Relancez la recommandation.`
      : null;

  const cpuVal = parseNumber(cpu);
  const memVal = parseNumber(mem);
  const cpuError = cpuVal === null || cpuVal <= 0 ? 'Besoin CPU strictement positif requis.' : null;
  const memError = memVal === null || memVal <= 0 ? 'Besoin mémoire strictement positif requis.' : null;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (cpuError || memError || cpuVal === null || memVal === null) return;
    void recommend.run({ cpu_vcpus: cpuVal, memory_gib: memVal, cursor: sim.cursor });
  };

  const rows: Row[] = useMemo(() => {
    if (res) {
      const fitById = new Map<string, Row['fit']>();
      if (res.recommended) fitById.set(res.recommended.vm_id, 'recommended');
      res.alternatives.forEach((c) => fitById.set(c.vm_id, 'alternative'));
      res.insufficient.forEach((c) => fitById.set(c.vm_id, 'insufficient'));
      return res.candidates.map((c) => rowFromCandidate(c, fitById.get(c.vm_id) ?? null));
    }
    return sim.snapshot?.vms.map(rowFromVm) ?? [];
  }, [res, sim.snapshot]);

  return (
    <>
      <PageHeader
        title="Intelligent Placement"
        description="Recommande la VM la plus adaptée pour accueillir une nouvelle charge à partir de la marge CPU prédite à +5 minutes."
        badges={
          <>
            <Badge tone="info" icon={<Compass aria-hidden="true" className="size-3" />}>Heuristique de placement</Badge>
            <SimulatedTag label="Décision simulée" />
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Besoins estimés de la charge" description="Estimation fournie par l'utilisateur">
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            <NumberField id="need-cpu" label="CPU requis" unit="vCPU" value={cpu} onChange={setCpu} min={0} step={0.25} error={submitted ? cpuError : null} />
            <NumberField id="need-mem" label="Mémoire requise" unit="GiB" value={mem} onChange={setMem} min={0} step={0.5} error={submitted ? memError : null} />
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={!online || !sim.snapshot || recommend.loading}
              disabledReason={!online ? 'Backend indisponible : recommandation impossible.' : !sim.snapshot ? 'Simulation non chargée.' : undefined}
              icon={<Server aria-hidden="true" className="size-4" />}
            >
              {recommend.loading ? 'Calcul…' : 'Recommander une VM'}
            </Button>
            {!online && <p className="text-xs text-red-600 dark:text-red-400">Backend indisponible : la recommandation ne peut pas être calculée.</p>}
            <InlineNotice tone="info">
              Règle : parmi les VMs qui satisfont les besoins CPU et mémoire, choisir la plus grande marge CPU prédite, avec marge = vCPU × (1 − CPU prédit / 100).
            </InlineNotice>
          </form>
        </Card>

        <Card className="xl:col-span-2" title="Recommandation" description="Résultat de l'heuristique (aucun déploiement réel)">
          {staleNote && !recommend.error && (
            <div className="mb-3">
              <InlineNotice tone="warning" icon={<Clock className="size-4" />}>
                {staleNote}
              </InlineNotice>
            </div>
          )}
          {recommend.error ? (
            <ApiErrorState error={recommend.error} compact modelMessage="Le modèle est indisponible : la recommandation ne peut pas être calculée sans prévision." />
          ) : !res ? (
            <EmptyState compact title="Aucune recommandation">
              {online ? 'Renseignez les besoins puis lancez la recommandation.' : 'Backend indisponible : aucune recommandation ne peut être calculée.'}
            </EmptyState>
          ) : res.status === 'recommended' && res.recommended ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <CircleCheck aria-hidden="true" className="mt-0.5 size-5 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="font-semibold">VM recommandée : {res.recommended.name}</p>
                  <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{res.reason}</p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Marge CPU prévue {formatVcpu(res.recommended.predicted_cpu_margin_vcpus)} · mémoire disponible {formatGib(res.recommended.memory_available_gib)}
                  </p>
                </div>
              </div>
              {res.alternatives.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Alternatives</h3>
                  <ul className="space-y-1 text-sm">
                    {res.alternatives.map((c) => (
                      <li key={c.vm_id}>
                        <strong>{c.name}</strong> — {formatVcpu(c.predicted_cpu_margin_vcpus)} de marge · {c.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
              <PackagePlus aria-hidden="true" className="mt-0.5 size-5 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="font-semibold">Aucune VM ne convient</p>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{res.reason}</p>
                {res.additional_capacity && (
                  <p className="mt-1 text-sm">
                    Capacité supplémentaire suggérée : <strong>{formatVcpu(res.additional_capacity.cpu_vcpus)}</strong> et{' '}
                    <strong>{formatGib(res.additional_capacity.memory_gib)}</strong>. {res.additional_capacity.message}
                  </p>
                )}
              </div>
            </div>
          )}
          {res && res.insufficient.length > 0 && (
            <div className="mt-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Capacités insuffisantes</h3>
              <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-300">
                {res.insufficient.map((c) => (
                  <li key={c.vm_id}>
                    <strong>{c.name}</strong> — {c.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      <Card
        className="mt-6"
        title="Capacités des VMs"
        description={res ? 'Candidats évalués par le backend' : 'Inventaire courant — la marge prévue est calculée lors de la recommandation'}
        bodyClassName="p-0"
      >
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState compact title="Aucune VM à afficher">
              {online ? "L'inventaire simulé n'est pas encore chargé." : "Backend indisponible : l'inventaire n'est pas accessible."}
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <caption className="sr-only">Capacités et marges CPU prévues des VMs candidates</caption>
              <thead>
                <tr>
                  <th scope="col">VM</th>
                  <th scope="col">CPU actuel</th>
                  <th scope="col">CPU prédit</th>
                  <th scope="col">Mémoire disponible</th>
                  <th scope="col">vCPU provisionnés</th>
                  <th scope="col">Marge CPU prévue</th>
                  <th scope="col">Évaluation</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.vm_id} className={r.fit === 'recommended' ? 'bg-emerald-50/60 dark:bg-emerald-500/5' : undefined}>
                    <th scope="row" className="!normal-case !tracking-normal text-sm font-medium text-slate-900 dark:text-slate-100">
                      {r.name}
                    </th>
                    <td>{formatPercent(r.current_cpu)}</td>
                    <td className={r.predicted_cpu === null ? 'text-slate-400' : undefined}>{r.predictedLabel}</td>
                    <td>{formatGib(r.memory_available_gib)}</td>
                    <td>{r.vcpus}</td>
                    <td>{r.margin === null ? MISSING : formatVcpu(r.margin)}</td>
                    <td>
                      {r.fit ? <Badge tone={FIT_BADGE[r.fit].tone}>{FIT_BADGE[r.fit].label}</Badge> : <span className="text-slate-400">{MISSING}</span>}
                      {r.reason && r.fit === 'insufficient' && <span className="ml-2 text-xs text-slate-500">{r.reason}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
