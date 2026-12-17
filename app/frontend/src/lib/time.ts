/**
 * Helpers de temps. Toutes les dates échangées avec le backend sont en UTC
 * (ISO 8601 suffixé par `Z`) et sont AFFICHÉES en UTC : l'heure locale du
 * navigateur n'intervient jamais, comme pour l'entraînement du modèle.
 */

const pad = (n: number) => String(n).padStart(2, '0');

function parse(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** ISO UTC sans millisecondes : `2024-03-01T14:05:00Z`. */
export function toIsoUtc(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function formatUtcTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = parse(iso);
  return d ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : '—';
}

export function formatUtcDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = parse(iso);
  if (!d) return '—';
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

export function shiftMinutes(iso: string, minutes: number): string {
  const d = parse(iso);
  if (!d) throw new Error(`Timestamp invalide : ${iso}`);
  return toIsoUtc(new Date(d.getTime() + minutes * 60_000));
}

/**
 * Interprète la valeur d'un `<input type="datetime-local">` (`YYYY-MM-DDTHH:mm`)
 * comme une heure UTC explicite. Renvoie null si invalide.
 */
export function utcInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = parse(`${value}:00Z`);
  return d ? toIsoUtc(d) : null;
}

/** Inverse de `utcInputToIso`. */
export function isoToUtcInput(iso: string): string {
  const d = parse(iso);
  if (!d) return '';
  return toIsoUtc(d).slice(0, 16);
}

/** Maintenant, arrondi à la tranche de 5 minutes inférieure, en UTC. */
export function nowFloor5Utc(): string {
  const ms = 5 * 60_000;
  return toIsoUtc(new Date(Math.floor(Date.now() / ms) * ms));
}

export function toEpochMs(iso: string): number {
  return parse(iso)?.getTime() ?? NaN;
}
