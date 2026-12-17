# CloudPredict — application

Tableau de bord qui prédit l'utilisation CPU d'une VM **5 minutes dans le futur** et illustre comment cette prévision peut guider le monitoring, le placement d'une charge et l'autoscaling.

> Toutes les VMs, mesures et décisions d'infrastructure sont **simulées**. Aucun provisionnement cloud n'est effectué.

État : **étape 1 — frontend**. Le backend FastAPI (`app/backend/`) arrive à l'étape 2. En attendant, l'interface affiche explicitement « Backend indisponible » et n'invente aucune donnée ni prévision. Ce README sera complété à l'étape 5 (routes, configuration du modèle, parcours de démonstration).

## Prérequis

- Node.js ≥ 20 (testé avec Node 26) et npm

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

Ouvrir http://localhost:5173.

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

Les types de référence sont dans `frontend/src/types/api.ts`.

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
