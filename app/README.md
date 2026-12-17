# CloudPredict — application

Tableau de bord qui prédit l'utilisation CPU d'une VM **5 minutes dans le futur** et illustre comment cette prévision peut guider le monitoring, le placement d'une charge et l'autoscaling.

> Toutes les VMs, mesures et décisions d'infrastructure sont **simulées**. Aucun provisionnement cloud n'est effectué.

État : **étape 2 — backend et simulation**.
- Le frontend (étape 1) et le backend FastAPI (`app/backend/`) fonctionnent ensemble.
- L'inventaire, l'historique, le replay et les scénarios sont servis.
- L'inférence (étape 3), le placement et l'autoscaling (étape 4) ne sont pas encore implémentés. Leurs routes répondent `501 not_implemented`, et les prévisions restent « Modèle indisponible ».

Ce README sera complété à l'étape 5 (configuration du modèle, parcours de démonstration).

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
| `GET /api/model` | ✅ partiel | Indique l'absence de modèle (`available: false`). Les métadonnées arrivent à l'étape 3 |
| `GET /api/vms?cursor=` | ✅ | Inventaire de 10 VMs simulées au curseur, prévision absente avec son statut |
| `GET /api/vms/{id}?cursor=` | ✅ | État et capacités d'une VM (404 si inconnue) |
| `GET /api/vms/{id}/history?cursor=&limit=` | ✅ | Historique chronologique, pas de 5 min, 72 points par défaut |
| `POST /api/simulation/step` | ✅ | `{"cursor": n}` → observation `n+1` de chaque VM (409 en fin de replay) |
| `POST /api/scenarios/generate` | ✅ | `{"scenario": "batch", "seed": 7}` → métriques et CPU à t−15/−10/−5 |
| `POST /api/predict` | ⏳ 501 | Étape 3 |
| `POST /api/placement/recommend` | ⏳ 501 | Étape 4 |
| `POST /api/autoscaling/recommend` | ⏳ 501 | Étape 4 |

Le curseur est l'index de l'observation courante, entre `min_cursor = 3` (trois lags disponibles) et `max_cursor`. Sans curseur, le replay part du début (`initial_cursor = 36`, soit 3 h d'historique). Reset revient à appeler `GET /api/vms` sans curseur.

Exemple :

```bash
curl -X POST http://127.0.0.1:8000/api/simulation/step -H "Content-Type: application/json" -d '{"cursor": 36}'
```

## Arborescence du backend

```
app/backend/
├── cloudpredict/
│   ├── main.py         create_app() : FastAPI, CORS, erreurs JSON, routes
│   ├── config.py       Settings (variables d'environnement)
│   ├── errors.py       ApiError + enveloppe {"error": {...}}
│   ├── deps.py         accès aux services
│   ├── routes/         health, vms, simulation, scenarios, pending (routes 501)
│   ├── schemas/        contrats Pydantic (documentés dans OpenAPI)
│   ├── simulation/     profils de VMs, générateur NumPy, store, scénarios
│   └── inference/      service de prévision unique (sans modèle à l'étape 2)
├── tests/              pytest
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
