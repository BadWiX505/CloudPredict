# CloudPredict — application

Tableau de bord qui prédit l'utilisation CPU d'une VM **5 minutes dans le futur** et illustre comment cette prévision peut guider le monitoring, le placement d'une charge et l'autoscaling.

> Toutes les VMs, mesures et décisions d'infrastructure sont **simulées**. Aucun provisionnement cloud n'est effectué.

État : **étape 4 — placement et autoscaling**.
- Le backend charge `model.json`, reproduit le prétraitement des notebooks et calcule les prévisions avec NumPy.
- Le placement et l'autoscaling s'appuient sur ces prévisions ; ce sont des décisions **simulées**.
- **Aucun artefact n'est encore livré** : tant qu'il manque, les prévisions restent « Modèle indisponible » et le placement comme l'autoscaling répondent `503 model_unavailable`.

Ce README sera complété à l'étape 5 (parcours de démonstration).

## Prérequis

- Node.js ≥ 20 (testé avec Node 26) et npm
- Python ≥ 3.11 (testé avec CPython 3.12)

> Sous Windows, utilisez le CPython officiel (`py -3.12`). Un `python` MSYS2/MinGW ne trouve pas les wheels de NumPy et pydantic-core.

## Démarrer le backend

Windows PowerShell :

```powershell
cd app/backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn cloudpredict.main:app --reload --port 8000
```

Bash (Linux/macOS) :

```bash
cd app/backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
uvicorn cloudpredict.main:app --reload --port 8000
```

Documentation OpenAPI interactive : http://127.0.0.1:8000/api/docs (schéma : `/api/openapi.json`).

Tests : `python -m pip install -r requirements-dev.txt` puis `python -m pytest`.

### Configuration de la simulation

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `CLOUDPREDICT_SEED` | `42` | Graine NumPy : même graine → mêmes séries |
| `CLOUDPREDICT_DAYS` | `2` | Durée simulée (576 points de 5 min) |
| `CLOUDPREDICT_START` | `2024-03-01T00:00:00Z` | Premier timestamp simulé (UTC) |
| `CLOUDPREDICT_CORS_ORIGINS` | ports 5173 / 4173 en local | Origines autorisées si le frontend appelle le backend sans proxy |
| `CLOUDPREDICT_MODEL_PATH` | `app/backend/models/model.json` | Artefact du modèle (voir ci-dessous) |

### Modèle

Le contrat de l'artefact (proposition à confirmer avec l'équipe ML), les deux formats acceptés et les vérifications effectuées sont décrits dans [`backend/models/README.md`](backend/models/README.md).

- **Sans artefact, ou avec un artefact invalide :** le backend reste disponible. `/api/health` indique `missing` ou `invalid` avec la raison. Les routes de consultation et de replay renvoient les mesures avec `forecast.prediction = null`. `POST /api/predict` répond `503 model_unavailable`.
- **Format natif du notebook d'entraînement :** `polynomial_regression.json` est accepté s'il déclare aussi `feature_names` et `prediction_horizon_minutes`.
- **Nouvel artefact :** redémarrez le serveur pour le charger.

Exemple PowerShell : `$env:CLOUDPREDICT_SEED = "7"`. Exemple Bash : `export CLOUDPREDICT_SEED=7`.

## Démarrer le frontend

Windows PowerShell :

```powershell
cd app/frontend
npm ci
npm run dev
```

Bash :

```bash
cd app/frontend
npm ci
npm run dev
```

Ouvrir http://localhost:5173 (avec le backend démarré dans un autre terminal).

## Scripts

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Serveur de développement Vite (port 5173) |
| `npm run build` | Typecheck TypeScript (`tsc -b`) puis build de production dans `dist/` |
| `npm run preview` | Sert le build (port 4173) |
| `npm test` | Tests Vitest (navigation, états, classification des erreurs, validations) |

## Accès à l'API

Le navigateur appelle toujours `/api/...`. En `dev` et en `preview`, Vite redirige `/api` vers le backend FastAPI.

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api` | Préfixe des routes appelées par le navigateur |
| `VITE_BACKEND_URL` | `http://127.0.0.1:8000` | Cible du proxy Vite |

Voir `frontend/.env.example`. Copier ce fichier en `.env.local` pour le modifier (ce fichier n'est pas versionné).

## Conventions du contrat API (proposées)

- Timestamps au format ISO 8601 **UTC** (suffixe `Z`). L'heure saisie dans le simulateur est interprétée en UTC, comme à l'entraînement (`hour = heure_UTC + minute/60`).
- Erreurs : `{ "error": { "code", "message", "details?" } }`.
  - `503` + `code = "model_unavailable"` → « Modèle indisponible ».
  - Autre `503` JSON → « Service indisponible ».
  - Erreur réseau ou `5xx` sans enveloppe JSON (proxy, backend arrêté) → « Backend indisponible ».
- Le curseur du replay est détenu par chaque navigateur et transmis dans les requêtes. Il n'existe pas de curseur global côté serveur.

Les types de référence sont dans `frontend/src/types/api.ts` et `backend/cloudpredict/schemas/`.

## Routes

| Route | Statut | Rôle |
| --- | --- | --- |
| `GET /api/health` | ✅ | Disponibilité du backend et du modèle, paramètres de simulation |
| `GET /api/model` | ✅ | Métadonnées, poids, biais, standardisation, évaluation fournie ; ou `available: false` avec la raison |
| `GET /api/vms?cursor=` | ✅ | Inventaire de 10 VMs simulées au curseur, avec prévision (ou prévision absente avec son statut) |
| `GET /api/vms/{id}?cursor=` | ✅ | État et capacités d'une VM (404 si inconnue) |
| `GET /api/vms/{id}/history?cursor=&limit=` | ✅ | Historique chronologique, pas de 5 min, 72 points par défaut |
| `POST /api/simulation/step` | ✅ | `{"cursor": n}` → observation `n+1` de chaque VM (409 en fin de replay) |
| `POST /api/scenarios/generate` | ✅ | `{"scenario": "batch", "seed": 7}` → métriques et CPU à t−15/−10/−5 |
| `POST /api/predict` | ✅ | Métriques, timestamp UTC et CPU à t−5/−10/−15 → `raw_prediction`, `predicted_cpu`, `clipped`, `target_timestamp` (422 entrée invalide, 503 sans modèle) |
| `POST /api/placement/recommend` | ✅ | `{"cpu_vcpus": 2, "memory_gib": 4}` → VM recommandée, alternatives, VMs insuffisantes, capacité supplémentaire (503 sans modèle) |
| `POST /api/autoscaling/recommend` | ✅ | Seuils et bornes → action par VM, raison, journal horodaté (422 si incohérent, 503 sans modèle) |

### Placement (heuristique simulée)

Pour chaque VM, le backend appelle le service d'inférence au curseur donné :

- **marge CPU prédite** = `vCPU × (1 − CPU prédit / 100)` ;
- **mémoire disponible** = `mémoire provisionnée × (1 − mémoire utilisée / 100)`.

Parmi les VMs dont la marge couvre le besoin CPU et la mémoire le besoin mémoire, la **plus grande marge** est recommandée. En cas d'égalité, la VM avec le plus de mémoire disponible l'emporte, puis l'id. Les autres VMs compatibles sont proposées comme alternatives ; les VMs insuffisantes sont listées avec leur raison. Si aucune VM ne convient, la réponse a le statut `no_capacity` et suggère une capacité supplémentaire : une nouvelle VM de taille standard, et ce qui manque à la VM existante la plus proche.

### Autoscaling (capacité suggérée simulée)

| CPU prédit | Action |
| --- | --- |
| au-dessus du seuil haut | +1 instance |
| en dessous du seuil bas | −1 instance |
| entre les seuils (bornes incluses) | maintien |

Le résultat est toujours ramené entre `min_instances` et `max_instances`, avec `limit_reached` et une explication : borne déjà atteinte, ou instances ramenées dans les bornes. Contraintes vérifiées : `0 ≤ seuil bas < seuil haut ≤ 100` et `1 ≤ min ≤ max`. Le nombre d'instances actuel vient de l'inventaire simulé ; le client peut fournir le sien avec `current_instances` (`{"vm-01": 3}`), comme il fournit son curseur. Le journal associe à chaque VM l'horodatage de l'observation, la prévision et la recommandation.

Le curseur est l'index de l'observation courante, entre `min_cursor = 3` (trois lags disponibles) et `max_cursor`. Sans curseur, le replay part du début (`initial_cursor = 36`, soit 3 h d'historique). Reset revient à appeler `GET /api/vms` sans curseur.

Exemples :

```bash
curl -X POST http://127.0.0.1:8000/api/simulation/step -H "Content-Type: application/json" -d '{"cursor": 36}'

curl -X POST http://127.0.0.1:8000/api/predict -H "Content-Type: application/json" -d '{
  "timestamp": "2024-03-01T23:55:00Z",
  "metrics": {"cpu_usage": 42, "mem_usage": 55, "disk_read": 120, "disk_write": 80, "net_rx": 300, "net_tx": 250},
  "cpu_history": [
    {"timestamp": "2024-03-01T23:40:00Z", "cpu_usage": 35},
    {"timestamp": "2024-03-01T23:45:00Z", "cpu_usage": 38},
    {"timestamp": "2024-03-01T23:50:00Z", "cpu_usage": 40}
  ]
}'
```

## Arborescence du backend

```
app/backend/
├── cloudpredict/
│   ├── main.py         create_app() : FastAPI, CORS, erreurs JSON, routes
│   ├── config.py       Settings (variables d'environnement)
│   ├── errors.py       ApiError + enveloppe {"error": {...}}
│   ├── deps.py         accès aux services
│   ├── routes/         health, model, vms, simulation, scenarios, predict, placement, autoscaling
│   ├── schemas/        contrats Pydantic (documentés dans OpenAPI)
│   ├── simulation/     profils de VMs, générateur NumPy, store, scénarios
│   ├── features/       feature engineering (heure UTC, lags, polynôme)
│   ├── cloud/          placement et autoscaling (logique pure, décisions simulées)
│   └── inference/      chargement/validation de model.json + service de prévision unique
├── models/             emplacement par défaut de model.json + contrat (README)
├── tests/              pytest (les artefacts de test sont fictifs et temporaires)
├── requirements.txt    dépendances figées
└── requirements-dev.txt
```

## Arborescence du frontend

```
app/frontend/src/
├── pages/            6 pages + 404
├── layouts/          AppLayout (barre latérale + barre supérieure)
├── components/
│   ├── layout/       Sidebar, TopBar
│   ├── ui/           Card, Badge, Button, Fields, StatCard, StateViews…
│   ├── charts/       graphiques Recharts
│   └── simulation/   ReplayControls, SimulationGate
├── state/            thème, réglages, santé backend/modèle, simulation
├── services/         client API typé + classification des erreurs
├── hooks/            useAsync / useApiAction (annulation, réponses obsolètes ignorées)
├── lib/              formatage, UTC, statuts, validations
├── types/            contrats API
└── test/             setup Vitest + fixtures (tests uniquement)
```
