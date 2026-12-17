import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRightLeft, Cpu, TrendingUp, TriangleAlert } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { SimulatedTag } from '../components/ui/SimulatedTag';
import { StatCard } from '../components/ui/StatCard';
import { Card } from '../components/ui/Card';
import { RiskBadge } from '../components/ui/Badge';
import { SelectField } from '../components/ui/Fields';
import { ApiErrorState, EmptyState, InlineNotice, LoadingState } from '../components/ui/StateViews';
import { SimulationGate } from '../components/simulation/SimulationGate';
import { ReplayControls } from '../components/simulation/ReplayControls';
import { CpuForecastChart } from '../components/charts/CpuForecastChart';
import { ResourceHistoryChart } from '../components/charts/ResourceHistoryChart';
import { useAsync } from '../hooks/useAsync';
import { api } from '../services/api';
import { useSettings } from '../state/SettingsContext';
import { useSimulation } from '../state/SimulationContext';
import { formatPercent, formatPoints } from '../lib/format';
import { forecastUnavailableLabel, riskFromCpu } from '../lib/status';
import { formatUtcDateTime, toEpochMs } from '../lib/time';
import type { MetricPoint, VmListResponse, VmSummary } from '../types/api';

/** Fenêtre affichée : 24 h de points à 5 minutes. */
const MAX_HISTORY_POINTS = 288;

/**
 * Historique d'une VM : chargé une fois par (VM, reset), puis complété par
 * les observations reçues via le replay — aucune requête redondante.
 */
function useVmHistory(vm: VmSummary) {
  const sim = useSimulation();
  const { data, error, loading, reload } = useAsync(
    (signal) => api.vmHistory(vm.id, sim.cursor, signal),
    // Le curseur n'est volontairement pas une dépendance : les nouveaux
    // points arrivent par le replay.
    [vm.id, sim.epoch],
  );
  const [points, setPoints] = useState<MetricPoint[]>([]);

  useEffect(() => {
    setPoints(data && data.vm_id === vm.id ? data.points : []);
  }, [data, vm.id]);

  // Ajoute l'observation courante si elle est plus récente que le dernier point.
  useEffect(() => {
    if (!data || data.vm_id !== vm.id) return;
    setPoints((prev) => {
      const last = prev[prev.length - 1];
      if (!last || toEpochMs(last.timestamp) >= toEpochMs(vm.current.timestamp)) return prev;
      const next = [...prev, vm.current];
      return next.length > MAX_HISTORY_POINTS ? next.slice(-MAX_HISTORY_POINTS) : next;
    });
  }, [data, vm.id, vm.current]);

  return { points, error, loading, reload };
}

function VmDetail({ vm }: { vm: VmSummary }) {
  const { alertThreshold, setAlertThreshold } = useSettings();
  const { points, error, loading, reload } = useVmHistory(vm);
  const prediction = vm.forecast.status === 'available' ? vm.forecast.prediction : null;
  const predicted = prediction?.predicted_cpu ?? null;
  const delta = predicted !== null ? predicted - vm.current.cpu_usage : null;
  const status = riskFromCpu(predicted, alertThreshold);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="CPU actuel" value={formatPercent(vm.current.cpu_usage)} hint={formatUtcDateTime(vm.current.timestamp)} icon={<Cpu className="size-5" />} />
        <StatCard
          label="Prévision à +5 min"
          value={predicted !== null ? formatPercent(predicted) : forecastUnavailableLabel(vm.forecast)}
          muted={predicted === null}
          hint={prediction ? `${formatUtcDateTime(prediction.target_timestamp)}${prediction.clipped ? ' · bornée à [0, 100]' : ''}` : vm.forecast.detail ?? undefined}
          tone="cyan"
          icon={<TrendingUp className="size-5" />}
        />
        <StatCard label="Variation prévue" value={formatPoints(delta)} muted={delta === null} hint="Prévision − CPU actuel (points de %)" tone="neutral" icon={<ArrowRightLeft className="size-5" />} />
      </div>

      {predicted !== null && predicted > alertThreshold && (
        <InlineNotice tone="danger" icon={<TriangleAlert className="size-4" />}>
          <strong>Alerte :</strong> la prévision ({formatPercent(predicted)}) dépasse le seuil configuré de {alertThreshold} % pour {vm.name}.
        </InlineNotice>
      )}

      <Card
        title="CPU — historique et prévision"
        description="Trait continu : mesures. Pointillés : prévision du modèle."
        actions={
          <div className="flex items-center gap-3">
            <RiskBadge status={status} label={predicted === null ? forecastUnavailableLabel(vm.forecast) : undefined} />
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              Seuil d'alerte
              <input
                type="range"
                min={50}
                max={100}
                step={1}
                value={alertThreshold}
                onChange={(e) => setAlertThreshold(Number(e.target.value))}
                className="w-24 accent-cyan-500"
                aria-valuetext={`${alertThreshold} %`}
              />
              <span className="w-10 tabular-nums">{alertThreshold} %</span>
            </label>
          </div>
        }
      >
        {loading && points.length === 0 ? (
          <LoadingState compact label="Chargement de l'historique…" />
        ) : error ? (
          <ApiErrorState error={error} onRetry={reload} compact />
        ) : points.length === 0 ? (
          <EmptyState compact title="Historique vide" />
        ) : (
          <CpuForecastChart points={points} prediction={prediction} threshold={alertThreshold} />
        )}
      </Card>

      {points.length > 0 && !error && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Mémoire utilisée" description="% de la mémoire provisionnée">
            <ResourceHistoryChart points={points} kind="memory" />
          </Card>
          <Card title="Débit réseau" description="Reçu (rx) / émis (tx), KB/s">
            <ResourceHistoryChart points={points} kind="network" />
          </Card>
          <Card title="Disque" description="Lecture / écriture, KB/s">
            <ResourceHistoryChart points={points} kind="disk" />
          </Card>
        </div>
      )}
    </div>
  );
}

function MonitoringContent({ snapshot }: { snapshot: VmListResponse }) {
  const { vmId } = useParams();
  const navigate = useNavigate();
  const vm = snapshot.vms.find((v) => v.id === vmId);

  useEffect(() => {
    if (!vmId && snapshot.vms.length > 0) navigate(`/monitoring/${encodeURIComponent(snapshot.vms[0].id)}`, { replace: true });
  }, [vmId, snapshot.vms, navigate]);

  return (
    <div className="space-y-6">
      <Card bodyClassName="flex flex-wrap items-end justify-between gap-4 p-4">
        <SelectField
          id="vm-select"
          label="Machine virtuelle"
          className="w-full sm:w-72"
          value={vm?.id ?? ''}
          onChange={(id) => navigate(`/monitoring/${encodeURIComponent(id)}`)}
          options={[
            ...(vm ? [] : [{ value: '', label: 'Sélectionnez une VM' }]),
            ...snapshot.vms.map((v) => ({ value: v.id, label: `${v.name} — ${v.vcpus} vCPU, ${v.memory_gib} GiB` })),
          ]}
        />
        <ReplayControls />
      </Card>

      {vm ? (
        <VmDetail key={vm.id} vm={vm} />
      ) : vmId ? (
        <EmptyState title="VM inconnue">Aucune VM « {vmId} » dans l'inventaire simulé.</EmptyState>
      ) : (
        <LoadingState compact />
      )}
    </div>
  );
}

export function MonitoringPage() {
  return (
    <>
      <PageHeader
        title="VM Monitoring"
        description="Historique des ressources d'une VM simulée et prévision du CPU à +5 minutes. Heures en UTC."
        badges={<SimulatedTag />}
      />
      <SimulationGate>{(snapshot) => <MonitoringContent snapshot={snapshot} />}</SimulationGate>
    </>
  );
}
