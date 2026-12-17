import { Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { SPEEDS, useSimulation, type Speed } from '../../state/SimulationContext';
import { useAppStatus } from '../../state/AppStatusContext';
import { formatUtcDateTime } from '../../lib/time';
import { Button } from '../ui/Button';

/** Contrôles du replay (curseur détenu par ce navigateur, transmis au backend). */
export function ReplayControls() {
  const sim = useSimulation();
  const { backend } = useAppStatus();
  const reason = backend !== 'online' ? 'Backend indisponible : le replay ne peut pas avancer.' : !sim.snapshot ? 'Simulation non chargée.' : undefined;
  const disabled = !sim.canControl;
  const endReason = !sim.hasNext ? 'Fin du replay : utilisez Reset.' : undefined;

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Contrôles du replay de simulation">
      {sim.playing ? (
        <Button size="sm" variant="primary" onClick={sim.pause} icon={<Pause aria-hidden="true" className="size-3.5" />}>
          Pause
        </Button>
      ) : (
        <Button
          size="sm"
          variant="primary"
          onClick={sim.play}
          disabled={disabled || !sim.hasNext}
          disabledReason={reason ?? endReason}
          icon={<Play aria-hidden="true" className="size-3.5" />}
        >
          Lecture
        </Button>
      )}
      <Button
        size="sm"
        onClick={() => void sim.stepOnce()}
        disabled={disabled || sim.playing || sim.stepping || !sim.hasNext}
        disabledReason={reason ?? (sim.playing ? 'Mettez en pause pour avancer pas à pas.' : endReason)}
        icon={<StepForward aria-hidden="true" className="size-3.5" />}
      >
        Observation suivante
      </Button>
      <Button size="sm" onClick={sim.reset} disabled={backend !== 'online'} disabledReason={reason} icon={<RotateCcw aria-hidden="true" className="size-3.5" />}>
        Reset
      </Button>
      <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
        <span>Vitesse</span>
        <select
          value={sim.speed}
          onChange={(e) => sim.setSpeed(Number(e.target.value) as Speed)}
          disabled={disabled}
          className="input-base h-8 w-auto py-0 text-xs"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              ×{s}
            </option>
          ))}
        </select>
      </label>
      <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400" aria-live="polite">
        {sim.snapshot ? `Observation : ${formatUtcDateTime(sim.snapshot.timestamp)}` : reason ?? ''}
        {sim.stepping ? ' · requête en cours…' : ''}
        {sim.snapshot && !sim.hasNext ? ' · fin du replay' : ''}
      </span>
      {sim.snapshot && sim.error && (
        <span role="alert" className="basis-full text-xs text-red-700 dark:text-red-300">
          Replay interrompu : {sim.error.message}
        </span>
      )}
    </div>
  );
}
