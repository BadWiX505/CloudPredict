import type { ApiErrorEnvelope } from '../types/api';

/**
 * Catégories d'erreurs comprises par l'interface.
 *
 * Distinction des 503 :
 * - `model_unavailable` : 503 dont le corps JSON CloudPredict porte
 *   `error.code === "model_unavailable"` (backend joignable, modèle absent/invalide).
 * - `service_unavailable` : tout autre 503 avec une enveloppe JSON CloudPredict.
 * - `backend_unavailable` : erreur réseau, ou réponse 5xx SANS enveloppe JSON
 *   CloudPredict (ex. proxy Vite quand FastAPI est arrêté, 502/504, ECONNREFUSED),
 *   ou réponse 2xx non JSON (ex. page HTML servie à la place de l'API).
 */
export type ApiErrorKind =
  | 'backend_unavailable'
  | 'model_unavailable'
  | 'service_unavailable'
  | 'validation'
  | 'not_found'
  | 'aborted'
  | 'unknown';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly code: string | null;
  readonly details: unknown;

  constructor(
    kind: ApiErrorKind,
    message: string,
    opts: { status?: number | null; code?: string | null; details?: unknown } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = opts.status ?? null;
    this.code = opts.code ?? null;
    this.details = opts.details;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

export function isEnvelope(body: unknown): body is ApiErrorEnvelope {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false;
  const err = (body as { error: unknown }).error;
  return (
    typeof err === 'object' &&
    err !== null &&
    typeof (err as { code?: unknown }).code === 'string' &&
    typeof (err as { message?: unknown }).message === 'string'
  );
}

/** Message lisible d'un 422 FastAPI natif (`{ detail: [...] }`), si présent. */
function fastApiDetail(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('detail' in body)) return null;
  const detail = (body as { detail: unknown }).detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => {
        if (typeof d !== 'object' || d === null) return String(d);
        const loc = Array.isArray((d as { loc?: unknown }).loc)
          ? ((d as { loc: unknown[] }).loc.join('.') + ' : ')
          : '';
        return loc + String((d as { msg?: unknown }).msg ?? '');
      })
      .join(' ; ');
  }
  return null;
}

/**
 * Classe une réponse HTTP non-OK (ou 2xx illisible) en ApiError.
 * `body` vaut `undefined` si le corps n'est pas du JSON.
 */
export function classifyHttpError(status: number, body: unknown): ApiError {
  const envelope = isEnvelope(body) ? body.error : null;

  if (status >= 200 && status < 300) {
    return new ApiError(
      'backend_unavailable',
      "Réponse inattendue : le backend CloudPredict n'a pas renvoyé de JSON.",
      { status },
    );
  }

  if (status >= 500 && !envelope) {
    return new ApiError(
      'backend_unavailable',
      'Backend CloudPredict injoignable (aucune réponse JSON du service).',
      { status },
    );
  }

  if (status === 503 && envelope) {
    if (envelope.code === 'model_unavailable') {
      return new ApiError('model_unavailable', envelope.message, {
        status,
        code: envelope.code,
        details: envelope.details,
      });
    }
    return new ApiError('service_unavailable', envelope.message, {
      status,
      code: envelope.code,
      details: envelope.details,
    });
  }

  if (status === 422) {
    return new ApiError(
      'validation',
      envelope?.message ?? fastApiDetail(body) ?? 'Entrée invalide.',
      { status, code: envelope?.code ?? 'validation_error', details: envelope?.details ?? body },
    );
  }

  if (status === 404) {
    return new ApiError('not_found', envelope?.message ?? 'Ressource introuvable.', {
      status,
      code: envelope?.code ?? 'not_found',
      details: envelope?.details,
    });
  }

  return new ApiError('unknown', envelope?.message ?? `Erreur HTTP ${status}.`, {
    status,
    code: envelope?.code ?? null,
    details: envelope?.details,
  });
}

export function toApiError(e: unknown): ApiError {
  if (isApiError(e)) return e;
  if (e instanceof DOMException && e.name === 'AbortError') {
    return new ApiError('aborted', 'Requête annulée.');
  }
  if (e instanceof TypeError) {
    // fetch() lève TypeError en cas d'échec réseau.
    return new ApiError('backend_unavailable', 'Backend CloudPredict injoignable (erreur réseau).');
  }
  return new ApiError('unknown', e instanceof Error ? e.message : 'Erreur inconnue.');
}
