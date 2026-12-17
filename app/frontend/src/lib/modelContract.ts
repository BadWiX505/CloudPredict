/**
 * Contrat PROPOSÉ du modèle (à confirmer à la réception de `model.json`).
 * Ces informations décrivent ce que le frontend attend ; elles ne sont pas des
 * données du modèle et ne servent jamais à calculer une prévision.
 */
export const EXPECTED_FEATURES = [
  'cpu_usage',
  'disk_read',
  'disk_write',
  'net_rx',
  'net_tx',
  'mem_usage',
  'hour_sin',
  'hour_cos',
  'cpu_lag_5',
  'cpu_lag_10',
  'cpu_lag_15',
] as const;

export const FEATURE_DESCRIPTIONS: Record<string, string> = {
  cpu_usage: 'CPU courant (%)',
  disk_read: 'Lecture disque (KB/s)',
  disk_write: 'Écriture disque (KB/s)',
  net_rx: 'Réseau reçu (KB/s)',
  net_tx: 'Réseau émis (KB/s)',
  mem_usage: 'Mémoire utilisée (%)',
  hour_sin: 'sin(2π·heure/24)',
  hour_cos: 'cos(2π·heure/24)',
  cpu_lag_5: 'CPU à t−5 min (%)',
  cpu_lag_10: 'CPU à t−10 min (%)',
  cpu_lag_15: 'CPU à t−15 min (%)',
};

/** Convention horaire observée dans les notebooks de préparation (à confirmer). */
export const TRAINING_TIME_CONVENTION = {
  timezone: 'UTC',
  hour_formula: 'hour = heure_UTC + minute / 60 ; hour_sin = sin(2π·hour/24) ; hour_cos = cos(2π·hour/24)',
};

export const DEFAULT_HORIZON_MINUTES = 5;
