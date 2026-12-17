/**
 * Contrats proposés entre le frontend et le backend FastAPI de CloudPredict.
 *
 * Conventions :
 * - Tous les timestamps sont des chaînes ISO 8601 en UTC, suffixées par `Z`
 *   (ex. `2024-03-01T14:05:00Z`). Aucune heure locale implicite.
 * - Utilisations (CPU, mémoire) en pourcentage [0, 100] ; débits disque/réseau en KB/s.
 * - Toutes les données d'inventaire et de replay sont SIMULÉES (`simulated: true`).
 * - Une prévision absente est représentée par `forecast.prediction === null`
 *   accompagnée d'un `status` explicite ; le frontend n'en invente jamais.
 * - Erreurs : enveloppe JSON `{ "error": { "code", "message", "details?" } }`.
 */

/** Chaîne ISO 8601 en UTC (suffixe `Z`). */
export type IsoUtc = string;

export interface ResourceMetrics {
  /** Utilisation CPU, % */
  cpu_usage: number;
  /** Utilisation mémoire, % de la mémoire provisionnée */
  mem_usage: number;
  /** Débit de lecture disque, KB/s */
  disk_read: number;
  /** Débit d'écriture disque, KB/s */
  disk_write: number;
  /** Débit réseau reçu, KB/s */
  net_rx: number;
  /** Débit réseau émis, KB/s */
  net_tx: number;
}

export interface MetricPoint extends ResourceMetrics {
  timestamp: IsoUtc;
}

export interface CpuMeasurement {
  timestamp: IsoUtc;
  cpu_usage: number;
}

// ---------------------------------------------------------------------------
// Prévisions
// ---------------------------------------------------------------------------

export type PredictionStatus =
  | 'available'
  | 'model_unavailable'
  | 'insufficient_history'
  | 'error';

export interface Prediction {
  /** Sortie brute `bias + dot(weights, features_prepared)`, non bornée. */
  raw_prediction: number;
  /** Prévision bornée à [0, 100]. */
  predicted_cpu: number;
  /** Vrai si `raw_prediction` a été bornée. */
  clipped: boolean;
  /** Timestamp de l'observation utilisée (t). */
  source_timestamp: IsoUtc;
  /** Timestamp de la prévision (t + horizon). */
  target_timestamp: IsoUtc;
  horizon_minutes: number;
}

export interface PredictionState {
  status: PredictionStatus;
  prediction: Prediction | null;
  detail?: string | null;
}

// ---------------------------------------------------------------------------
// Santé
// ---------------------------------------------------------------------------

export type ModelLoadStatus = 'loaded' | 'missing' | 'invalid';

export interface HealthResponse {
  status: 'ok';
  /** Version du backend CloudPredict. */
  version?: string;
  model: {
    available: boolean;
    status: ModelLoadStatus;
    name?: string | null;
    detail?: string | null;
  };
  simulation?: {
    seed: number;
    vm_count: number;
    initial_cursor: number;
    /** Premier curseur utilisable (3 retards CPU nécessaires). */
    min_cursor?: number;
    max_cursor: number;
    interval_minutes: number;
  } | null;
}

// ---------------------------------------------------------------------------
// Inventaire, historique et replay
// ---------------------------------------------------------------------------

export interface VmSummary {
  id: string;
  name: string;
  /** Profil de charge simulé (ex. « web », « batch »). */
  profile: string;
  vcpus: number;
  memory_gib: number;
  /** Nombre d'instances simulées actuellement allouées (autoscaling). */
  instances: number;
  current: MetricPoint;
  forecast: PredictionState;
}

export interface VmListResponse {
  simulated: true;
  seed: number;
  cursor: number;
  timestamp: IsoUtc;
  has_next: boolean;
  vms: VmSummary[];
}

export type VmDetailResponse = VmSummary & { simulated: true; cursor: number };

export interface VmHistoryResponse {
  simulated: true;
  vm_id: string;
  cursor: number;
  interval_minutes: number;
  /** Points en ordre chronologique strict, pas de 5 minutes. */
  points: MetricPoint[];
}

export interface SimulationStepRequest {
  /** Curseur détenu par le client (aucun curseur global côté serveur). */
  cursor: number | null;
}

export interface SimulationStepResponse {
  simulated: true;
  cursor: number;
  timestamp: IsoUtc;
  has_next: boolean;
  vms: Array<{ vm_id: string; point: MetricPoint; forecast: PredictionState }>;
}

// ---------------------------------------------------------------------------
// Prédiction et scénarios
// ---------------------------------------------------------------------------

export interface PredictRequest {
  /** Timestamp UTC de l'observation courante (t). */
  timestamp: IsoUtc;
  metrics: ResourceMetrics;
  /** Mesures CPU passées à t−5, t−10 et t−15 min (timestamps UTC explicites). */
  cpu_history: CpuMeasurement[];
}

export interface PredictResponse extends Prediction {
  /** Vecteur de features (ordre de `feature_names`) avant standardisation, si renvoyé. */
  features?: Record<string, number> | null;
}

export type ScenarioId =
  | 'normal'
  | 'web_growth'
  | 'sudden_spike'
  | 'batch'
  | 'database'
  | 'network'
  | 'idle'
  | 'custom';

export interface ScenarioGenerateRequest {
  scenario: Exclude<ScenarioId, 'custom'>;
  seed?: number | null;
}

export interface ScenarioGenerateResponse {
  simulated: true;
  scenario: ScenarioId;
  seed: number;
  timestamp: IsoUtc;
  metrics: ResourceMetrics;
  cpu_history: CpuMeasurement[];
}

// ---------------------------------------------------------------------------
// Placement
// ---------------------------------------------------------------------------

export interface PlacementRequest {
  cpu_vcpus: number;
  memory_gib: number;
  cursor: number | null;
}

export interface PlacementCandidate {
  vm_id: string;
  name: string;
  vcpus: number;
  memory_gib: number;
  current_cpu: number;
  predicted_cpu: number | null;
  memory_available_gib: number;
  /** vcpus × (1 − CPU_prédit / 100) */
  predicted_cpu_margin_vcpus: number | null;
  fits_cpu: boolean;
  fits_memory: boolean;
  reason: string;
}

export interface PlacementResponse {
  simulated: true;
  /** Curseur et timestamp UTC de l'observation utilisée. */
  cursor: number;
  timestamp: IsoUtc;
  heuristic: string;
  status: 'recommended' | 'no_capacity';
  recommended: PlacementCandidate | null;
  reason: string;
  alternatives: PlacementCandidate[];
  insufficient: PlacementCandidate[];
  candidates: PlacementCandidate[];
  additional_capacity?: {
    cpu_vcpus: number;
    memory_gib: number;
    message: string;
  } | null;
}

// ---------------------------------------------------------------------------
// Autoscaling
// ---------------------------------------------------------------------------

export type ScalingAction = 'scale_up' | 'scale_down' | 'maintain';

export interface AutoscalingRequest {
  high_threshold: number;
  low_threshold: number;
  min_instances: number;
  max_instances: number;
  cursor: number | null;
  /**
   * Instances simulées actuellement allouées, détenues par le client (après
   * application de recommandations). Absent = valeurs initiales de l'inventaire.
   */
  current_instances?: Record<string, number> | null;
}

export interface AutoscalingDecision {
  vm_id: string;
  name: string;
  current_cpu: number;
  predicted_cpu: number | null;
  current_instances: number;
  recommended_instances: number;
  action: ScalingAction;
  reason: string;
  limit_reached: boolean;
}

export interface AutoscalingLogEntry {
  timestamp: IsoUtc;
  vm_id: string;
  name: string;
  predicted_cpu: number | null;
  action: ScalingAction;
  from_instances: number;
  to_instances: number;
  reason: string;
}

export interface AutoscalingResponse {
  simulated: true;
  timestamp: IsoUtc;
  decisions: AutoscalingDecision[];
  log: AutoscalingLogEntry[];
}

// ---------------------------------------------------------------------------
// Modèle
// ---------------------------------------------------------------------------

export interface ModelEvaluation {
  /** Description du jeu d'évaluation fourni par l'équipe ML. */
  dataset?: string | null;
  mae?: number | null;
  rmse?: number | null;
  r2?: number | null;
  /** Perte par epoch/itération de l'entraînement from scratch. */
  loss_curve?: number[] | null;
  /** Mêmes métriques obtenues avec Scikit-learn, si fournies. */
  sklearn_comparison?: {
    mae?: number | null;
    rmse?: number | null;
    r2?: number | null;
  } | null;
}

/** Résultat de la vérification sur les exemples de référence de l'équipe ML. */
export type ModelReferenceCheck = Record<string, unknown>;

export interface ModelArtifactInfo {
  name: string;
  model_type: string;
  prediction_horizon_minutes: number;
  /** Termes associés aux poids (= features d'entrée si degré 1). */
  feature_names: string[];
  /** Features d'entrée dans l'ordre d'entraînement. */
  input_features?: string[] | null;
  polynomial_degree?: number;
  weights: number[];
  bias: number;
  standardization: {
    enabled: boolean;
    means?: number[] | null;
    stds?: number[] | null;
  } | null;
  time_convention?: {
    timezone: string;
    hour_formula: string;
    hour_includes_minutes?: boolean | null;
    /** « artefact » ou convention par défaut à confirmer. */
    source?: string | null;
  } | null;
  evaluation?: ModelEvaluation | null;
  /** Format du fichier chargé (contrat proposé ou format natif du notebook). */
  source_format?: string | null;
  warnings?: string[];
  reference_check?: ModelReferenceCheck | null;
}

export interface ModelInfoResponse {
  available: boolean;
  status: ModelLoadStatus;
  detail?: string | null;
  model: ModelArtifactInfo | null;
}

// ---------------------------------------------------------------------------
// Erreurs
// ---------------------------------------------------------------------------

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
