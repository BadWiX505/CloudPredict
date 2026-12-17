import { useNavigate, Link } from 'react-router-dom';
import { BellRing, Cpu, Gauge, Server, TrendingUp, TriangleAlert } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { SimulatedTag } from '../components/ui/SimulatedTag';
import { StatCard } from '../components/ui/StatCard';
import { Card } from '../components/ui/Card';
import { RiskBadge } from '../components/ui/Badge';
import { EmptyState, ModelUnavailableState } from '../components/ui/StateViews';
import { SimulationGate } from '../components/simulation/SimulationGate';
import { ReplayControls } from '../components/simulation/ReplayControls';
import { CpuComparisonChart } from '../components/charts/CpuComparisonChart';
import { useSettings } from '../state/SettingsContext';
import { formatGib, formatPercent, MISSING } from '../lib/format';
import { aggregatePredicted, forecastUnavailableLabel, mean, predictedCpu, riskFromCpu, type Aggregate } from '../lib/status';
import type { VmListResponse, VmSummary } from '../types/api';

function aggregateDisplay(agg: Aggregate): { value: string; hint: string; muted: boolean } {
  switch (agg.kind) {
    case 'complete':
      return { value: formatPercent(agg.value), hint: 'Moyenne des prévisions à +5 min', muted: false };
    case 'partial':
      return { value: MISSING, hint: `Prévisions partielles (${agg.available}/${agg.total}) : moyenne non calculée`, muted: true };
    case 'model_unavailable':
      return { value: 'Modèle indisponible', hint: 'Aucune prévision disponible', muted: true };
    default:
      return { value: MISSING, hint: 'Aucune VM', muted: true };
  }
}

function OverviewContent({ snapshot }: { snapshot: VmListResponse }) {
  const { alertThreshold } = useSettings();
  const navigate = useNavigate();
  const vms = snapshot.vms;

  const currentAvg = mean(vms.map((v) => v.current.cpu_usage));
  const predictedAgg = aggregatePredicted(vms.map((v) => v.forecast));
  const predicted = aggregateDisplay(predictedAgg);

  const riskCount =
    predictedAgg.kind === 'complete'
      ? String(vms.filter((v) => (predictedCpu(v.forecast) ?? -1) >= alertThreshold).length)
      : predictedAgg.kind === 'model_unavailable'
        ? 'Modèle indisponible'
        : MISSING;

  const alerts = vms
    .map((vm) => ({ vm, cpu: predictedCpu(vm.forecast) }))
    .filter((a): a is { vm: VmSummary; cpu: number } => a.cpu !== null && riskFromCpu(a.cpu, alertThreshold) !== 'ok')
    .sort((a, b) => b.cpu - a.cpu);

  const openVm = (id: string) => navigate(`/monitoring/${encodeURIComponent(id)}`);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="VMs simulées" value={vms.length} hint="Inventaire du replay" icon={<Server className="size-5" />} />
        <StatCard label="CPU moyen actuel" value={formatPercent(currentAvg)} hint="Dernière observation" icon={<Cpu className="size-5" />} />
        <StatCard label="CPU moyen prédit (+5 min)" value={predicted.value} hint={predicted.hint} muted={predicted.muted} tone="cyan" icon={<TrendingUp className="size-5" />} />
        <StatCard
          label="VMs à risque"
          value={riskCount}
          hint={`CPU prédit ≥ seuil de ${alertThreshold} %`}
          muted={predictedAgg.kind !== 'complete'}
          tone="danger"
          icon={<TriangleAlert className="size-5" />}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="CPU actuel vs prédit par VM" description="Mesures simulées et prévisions du modèle à +5 min" actions={<ReplayControls />}>
          <CpuComparisonChart
            threshold={alertThreshold}
            data={vms.map((v) => ({ name: v.name, current: v.current.cpu_usage, predicted: predictedCpu(v.forecast) }))}
          />
        </Card>

        <Card title="Alertes" description="Triées par CPU prédit décroissant" actions={<BellRing aria-hidden="true" className="size-4 text-slate-400" />}>
          {predictedAgg.kind === 'model_unavailable' ? (
            <ModelUnavailableState compact>Les alertes reposent sur les prévisions : elles ne peuvent pas être calculées.</ModelUnavailableState>
          ) : alerts.length === 0 ? (
            <EmptyState compact title="Aucune alerte">
              Aucune VM n'approche le seuil de {alertThreshold} %{predictedAgg.kind === 'partial' ? ' parmi celles qui ont une prévision' : ''}.
            </EmptyState>
          ) : (
            <ul className="space-y-2" aria-label="Alertes de CPU prédit">
              {alerts.map(({ vm, cpu }) => {
                const status = riskFromCpu(cpu, alertThreshold);
                return (
                  <li key={vm.id}>
                    <Link
                      to={`/monitoring/${encodeURIComponent(vm.id)}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{vm.name}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Prédit {formatPercent(cpu)} · actuel {formatPercent(vm.current.cpu_usage)}
                        </span>
                      </span>
                      <RiskBadge status={status} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {predictedAgg.kind === 'partial' && (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              {predictedAgg.total - predictedAgg.available} VM(s) sans prévision ne sont pas évaluées.
            </p>
          )}
        </Card>
      </div>

      <Card title="Inventaire des VMs" description="Cliquez sur une ligne pour ouvrir la VM dans VM Monitoring" actions={<Gauge aria-hidden="true" className="size-4 text-slate-400" />} bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="table-base">
            <caption className="sr-only">Inventaire des VMs simulées avec CPU actuel et prédit</caption>
            <thead>
              <tr>
                <th scope="col">VM</th>
                <th scope="col">vCPU</th>
                <th scope="col">Mémoire provisionnée</th>
                <th scope="col">CPU actuel</th>
                <th scope="col">Mémoire utilisée</th>
                <th scope="col">CPU prédit (+5 min)</th>
                <th scope="col">Statut prédit</th>
              </tr>
            </thead>
            <tbody>
              {vms.map((vm) => {
                const p = predictedCpu(vm.forecast);
                return (
                  <tr
                    key={vm.id}
                    onClick={() => openVm(vm.id)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td>
                      <Link
                        to={`/monitoring/${encodeURIComponent(vm.id)}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-medium text-blue-700 hover:underline dark:text-blue-300"
                      >
                        {vm.name}
                      </Link>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">{vm.profile}</span>
                    </td>
                    <td>{vm.vcpus}</td>
                    <td>{formatGib(vm.memory_gib)}</td>
                    <td>{formatPercent(vm.current.cpu_usage)}</td>
                    <td>{formatPercent(vm.current.mem_usage)}</td>
                    <td>{p !== null ? formatPercent(p) : <span className="text-slate-400">{forecastUnavailableLabel(vm.forecast)}</span>}</td>
                    <td>
                      <RiskBadge status={riskFromCpu(p, alertThreshold)} label={p === null ? forecastUnavailableLabel(vm.forecast) : undefined} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function OverviewPage() {
  return (
    <>
      <PageHeader
        title="Overview"
        description="État courant du parc de VMs simulées et prévision de l'utilisation CPU à +5 minutes."
        badges={<SimulatedTag />}
      />
      <SimulationGate>{(snapshot) => <OverviewContent snapshot={snapshot} />}</SimulationGate>
    </>
  );
}
