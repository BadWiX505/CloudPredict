# CloudPredict — application

Tableau de bord qui prédit l'utilisation CPU d'une VM **5 minutes dans le futur** et montre comment cette prévision peut guider le monitoring, le placement d'une charge et l'autoscaling.

> Toutes les VMs, mesures et décisions d'infrastructure sont **simulées** et signalées comme telles dans l'interface (« Données simulées », « Décision simulée », « Capacité simulée »). Aucun compte utilisateur, aucune base de données, aucun entraînement et aucun provisionnement cloud.

**État :**
- L'application est complète : 6 pages raccordées au backend, replay, comparateur What-if, placement et autoscaling.
- **Le modèle de l'équipe ML est intégré** : `backend/models/model.json`, construit à partir de `models/polynomial_regression.json` sans modifier ses poids ni sa standardisation. C'est une régression Ridge from scratch de degré 1 (RMSE test 3,68 ; R² test 0,896).
- Ses prédictions sont **vérifiées** : l'API reproduit à 10⁻¹⁴ près les prédictions brutes calculées par le notebook sur 5 lignes réelles du jeu de test (`reference_check.passed: true`).
- **Limite connue** : les métriques simulées sortent du domaine d'entraînement du modèle. Les prévisions du replay sont donc peu fiables (voir [Résultats de la validation](#résultats-de-la-validation-du-modèle-livré)).

## Sommaire

1. [Prérequis](#prérequis)
2. [Démarrage rapide](#démarrage-rapide)
3. [Configuration (graine, simulation, modèle)](#configuration)
4. [Accès à l'API en développement](#accès-à-lapi-en-développement)
5. [Routes et exemples de requêtes](#routes-et-exemples-de-requêtes)
6. [Vérifier le modèle des collègues](#vérifier-le-modèle-des-collègues)
7. [Parcours de démonstration](#parcours-de-démonstration)
8. [Tests et vérifications](#tests-et-vérifications)
9. [Arborescence](#arborescence)

## Prérequis

| Outil | Version | Remarque |
| --- | --- | --- |
| Node.js + npm | ≥ 20 (testé avec Node 26) | frontend React/Vite |
| Python | ≥ 3.11 (testé avec CPython 3.12) | backend FastAPI + NumPy |

> **Windows :** utilisez le CPython officiel via le lanceur `py` (`py -3.12`). Un `python` MSYS2/MinGW ne trouve pas les wheels de NumPy et pydantic-core.

## Démarrage rapide

Deux terminaux, depuis la racine du dépôt. Le backend écoute sur le port 8000, le frontend sur 5173.

### Windows PowerShell

Terminal 1 — backend :

```powershell
cd app\backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1          # si bloqué : Set-ExecutionPolicy -Scope Process Bypass
python -m pip install -r requirements.txt
uvicorn cloudpredict.main:app --reload --port 8000
```

Terminal 2 — frontend :

```powershell
cd app\frontend
npm ci
npm run dev
```

### Bash (Linux, macOS, Git Bash)

Terminal 1 — backend :

```bash
cd app/backend
python3 -m venv .venv                 # Git Bash sous Windows : py -3.12 -m venv .venv
source .venv/bin/activate             # Git Bash sous Windows : source .venv/Scripts/activate
python -m pip install -r requirements.txt
uvicorn cloudpredict.main:app --reload --port 8000
```

Terminal 2 — frontend :

```bash
cd app/frontend
npm ci
npm run dev
```

Ensuite :

1. Ouvrez http://localhost:5173.
2. La barre supérieure doit afficher « Simulation : En pause ». « Modèle » indique « Chargé » ou « Indisponible ».
3. La documentation OpenAPI interactive est sur http://127.0.0.1:8000/api/docs.

> Vite 8 n'accepte qu'**un seul** `npm run dev` par projet. Pour tester le build de production en parallèle : `npm run build` puis `npm run preview` (port 4173).

Pour arrêter : `Ctrl+C` dans chaque terminal. Fermez les serveurs avant de relancer `npm ci`, car Windows verrouille les fichiers de `node_modules` en cours d'utilisation.

## Configuration

Toute la configuration du backend passe par des variables d'environnement, lues au démarrage. Redémarrez uvicorn après chaque modification.

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `CLOUDPREDICT_SEED` | `42` | Graine NumPy de la simulation : même graine → mêmes VMs, mêmes séries |
| `CLOUDPREDICT_DAYS` | `2` | Durée simulée (2 jours = 576 points de 5 min) |
| `CLOUDPREDICT_START` | `2024-03-01T00:00:00Z` | Premier timestamp simulé (UTC) |
| `CLOUDPREDICT_MODEL_PATH` | `app/backend/models/model.json` | Artefact du modèle. Un chemin relatif part du dossier où uvicorn est lancé |
| `CLOUDPREDICT_CORS_ORIGINS` | ports 5173 / 4173 en local | Origines autorisées si le frontend appelle le backend **sans** proxy |

Exemples :

```powershell
# PowerShell (session courante)
$env:CLOUDPREDICT_SEED = "7"
$env:CLOUDPREDICT_MODEL_PATH = "..\..\models\polynomial_regression.json"
uvicorn cloudpredict.main:app --reload --port 8000
```

```bash
# Bash
CLOUDPREDICT_SEED=7 CLOUDPREDICT_MODEL_PATH=../../models/polynomial_regression.json \
  uvicorn cloudpredict.main:app --reload --port 8000
```

Comportement de la simulation :
- 10 VMs simulées avec des profils distincts : web, API, base de données, batch, cache, ML, streaming, sandbox.
- Pas de 5 minutes.
- Le replay démarre à `initial_cursor = 36`, soit 3 h d'historique.
- Le curseur est **détenu par chaque navigateur** et transmis dans chaque requête. Le serveur ne garde aucun état de session, donc deux onglets ont chacun leur propre replay.

Si le backend change de modèle ou de graine pendant qu'une page est ouverte, le frontend le détecte au prochain contrôle de santé (toutes les 15 s) :
- **changement de modèle** : l'observation courante est rechargée une fois ;
- **changement de graine** : le replay est réinitialisé.

### Modèle

Le contrat complet de l'artefact est dans [`backend/models/README.md`](backend/models/README.md). Deux formats sont acceptés :

- **Format 1, contrat CloudPredict** : `name`, `feature_names`, `weights`, `bias`, `prediction_horizon_minutes` = 5, standardisation, convention horaire, évaluation et `reference_examples`.
- **Format 2, format natif du notebook d'entraînement** : `polynomial_regression.json` (`degree`, `weights`, `mean`, `std`, `metrics`), **complété par `feature_names` et `prediction_horizon_minutes`**.

Sans artefact, ou avec un artefact invalide :
- le backend reste disponible ;
- `/api/health` indique `missing` ou `invalid` avec la raison ;
- les mesures restent consultables, avec `forecast.prediction = null` ;
- `/api/predict`, `/api/placement/recommend` et `/api/autoscaling/recommend` répondent `503 model_unavailable` ;
- l'interface affiche un bandeau « Modèle non fourni » ou « Modèle rejeté » sur toutes les pages.

**Aucun modèle de substitution n'est utilisé.**

#### Modèle livré

`backend/models/model.json` est produit par [`backend/tools/build_model_artifact.py`](backend/tools/build_model_artifact.py) :
- le script reprend **toutes** les clés et valeurs de `models/polynomial_regression.json` (format 2) ;
- il ajoute `name`, `feature_names`, `prediction_horizon_minutes`, `time_convention`, `reference_examples` et `provenance` ;
- les fichiers des collègues ne sont jamais modifiés.

Pour le régénérer (pandas et scikit-learn sont nécessaires, comme pour le notebook) :

```powershell
py -3.12 -m venv .venv-artifact
.\.venv-artifact\Scripts\python.exe -m pip install -r app\backend\tools\requirements-artifact.txt
.\.venv-artifact\Scripts\python.exe app\backend\tools\build_model_artifact.py     # depuis la racine du dépôt
```

Le script exécute les fonctions du notebook `CloudPredict-Notebook-Complete.ipynb`, extraites du notebook lui-même. Il s'arrête si l'un des points suivants n'est pas retrouvé exactement :
- l'ordre des 11 variables ;
- la moyenne et l'écart-type d'entraînement ;
- le RMSE et le R² de test enregistrés dans le fichier des collègues.

## Accès à l'API en développement

Le navigateur appelle toujours des URL relatives `/api/...`. En `dev` (5173) et en `preview` (4173), Vite redirige `/api` vers FastAPI, ce qui évite CORS.

| Variable (frontend) | Défaut | Rôle |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api` | Préfixe des appels du navigateur. Une URL absolue (`http://127.0.0.1:8000/api`) contourne le proxy et nécessite CORS |
| `VITE_BACKEND_URL` | `http://127.0.0.1:8000` | Cible du proxy Vite (ex. backend sur un autre port) |

Copiez `frontend/.env.example` en `frontend/.env.local` pour les modifier (`.env.local` n'est pas versionné). Exemple ponctuel avec un backend sur le port 8001 :

```powershell
$env:VITE_BACKEND_URL = "http://127.0.0.1:8001"; npm run dev
```

```bash
VITE_BACKEND_URL=http://127.0.0.1:8001 npm run dev
```

Erreurs vues par l'interface (enveloppe `{"error": {"code", "message", "details"}}`) :

| Situation | Affichage |
| --- | --- |
| `503` avec `code = "model_unavailable"` | « Modèle indisponible » + raison |
| autre `503` JSON | « Service indisponible » |
| erreur réseau, `5xx` sans enveloppe (proxy, backend arrêté) | « Backend indisponible » |
| `422` | « Entrée invalide » + message (lag manquant, seuils incohérents…) |
| `409 end_of_replay` | « Fin du replay » dans les contrôles |

## Routes et exemples de requêtes

Tous les timestamps sont au format ISO 8601 **UTC** avec le suffixe `Z`. Les utilisations sont en %, les débits en KB/s.

| Route | Rôle | Erreurs |
| --- | --- | --- |
| `GET /api/health` | Version, état du modèle (`loaded` / `missing` / `invalid`), paramètres de simulation | — |
| `GET /api/model` | Métadonnées, termes, poids, biais, standardisation, évaluation fournie, `reference_check`, avertissements ; ou `available: false` avec la raison | — |
| `GET /api/vms?cursor=` | Les 10 VMs au curseur (sans curseur : début du replay) avec mesure et prévision | 422 curseur invalide |
| `GET /api/vms/{id}?cursor=` | Une VM | 404 |
| `GET /api/vms/{id}/history?cursor=&limit=` | Historique chronologique (72 points par défaut) | 404, 422 |
| `POST /api/simulation/step` | `{"cursor": n}` → observation `n+1` de chaque VM **avec sa prévision** | 409 fin du replay |
| `POST /api/scenarios/generate` | `{"scenario": "batch", "seed": 7}` → métriques + CPU à t−15/−10/−5 (simulés) | 422 |
| `POST /api/predict` | Métriques + timestamp + 3 mesures CPU passées → prévision | 422, 503 |
| `POST /api/placement/recommend` | Besoin vCPU / GiB → VM recommandée, alternatives, insuffisantes, capacité supplémentaire | 422, 503 |
| `POST /api/autoscaling/recommend` | Seuils + bornes (+ `current_instances`) → action par VM, raison, journal | 422, 503 |

Les commandes ci-dessous sont en Bash. Sous PowerShell, utilisez `curl.exe`, ou `Invoke-RestMethod` comme dans le dernier exemple.

```bash
# Santé
curl http://127.0.0.1:8000/api/health

# Début du replay, puis observation suivante
curl "http://127.0.0.1:8000/api/vms"
curl -X POST http://127.0.0.1:8000/api/simulation/step -H "Content-Type: application/json" -d '{"cursor": 36}'

# Prévision ponctuelle (3 mesures CPU passées obligatoires, repérées par leur timestamp)
curl -X POST http://127.0.0.1:8000/api/predict -H "Content-Type: application/json" -d '{
  "timestamp": "2024-03-01T23:55:00Z",
  "metrics": {"cpu_usage": 42, "mem_usage": 55, "disk_read": 120, "disk_write": 80, "net_rx": 300, "net_tx": 250},
  "cpu_history": [
    {"timestamp": "2024-03-01T23:40:00Z", "cpu_usage": 35},
    {"timestamp": "2024-03-01T23:45:00Z", "cpu_usage": 38},
    {"timestamp": "2024-03-01T23:50:00Z", "cpu_usage": 40}
  ]
}'

# Scénario simulé reproductible
curl -X POST http://127.0.0.1:8000/api/scenarios/generate -H "Content-Type: application/json" -d '{"scenario": "web_growth", "seed": 7}'

# Placement d'une charge de 2 vCPU / 4 GiB à l'observation 36
curl -X POST http://127.0.0.1:8000/api/placement/recommend -H "Content-Type: application/json" -d '{"cpu_vcpus": 2, "memory_gib": 4, "cursor": 36}'

# Autoscaling, avec une capacité déjà modifiée pour vm-01
curl -X POST http://127.0.0.1:8000/api/autoscaling/recommend -H "Content-Type: application/json" \
  -d '{"high_threshold": 75, "low_threshold": 25, "min_instances": 1, "max_instances": 5, "cursor": 36, "current_instances": {"vm-01": 3}}'
```

```powershell
# PowerShell
Invoke-RestMethod http://127.0.0.1:8000/api/health | ConvertTo-Json -Depth 5
Invoke-RestMethod -Method Post http://127.0.0.1:8000/api/simulation/step -ContentType "application/json" -Body '{"cursor": 36}'
```

### Règles de décision (simulées)

- **Placement (heuristique)** :
  - marge CPU prédite = `vCPU × (1 − CPU prédit / 100)` ;
  - mémoire disponible = `mémoire × (1 − mémoire utilisée / 100)` ;
  - parmi les VMs qui couvrent les deux besoins, la plus grande marge est recommandée ;
  - sinon, `status = no_capacity` et une capacité supplémentaire est proposée.
- **Autoscaling** :
  - CPU prédit > seuil haut → +1 instance ;
  - CPU prédit < seuil bas → −1 instance ;
  - sinon maintien ;
  - le résultat est toujours ramené entre `min_instances` et `max_instances`, avec une explication.
  - La capacité courante est détenue par le navigateur : le bouton « Appliquer (simulation) » la met à jour, puis elle est renvoyée dans `current_instances`.

## Vérifier le modèle des collègues

Procédure à suivre à chaque nouvelle version du modèle. Aucun réentraînement n'est nécessaire. Pour le modèle actuel, les étapes 1 à 5 sont automatisées par `build_model_artifact.py` et par `tests/test_delivered_model.py`.

1. **Compléter l'artefact si besoin.** Pour le format natif du notebook, ajoutez avant le `json.dump` :
   ```python
   model_info["feature_names"] = list(X_train.columns)        # ordre EXACT des colonnes d'entraînement
   model_info["prediction_horizon_minutes"] = 5
   model_info["time_convention"] = {"timezone": "UTC", "hour_includes_minutes": True}
   model_info["reference_examples"] = [...]                    # 3 à 5 lignes du jeu de test (voir ci-dessous)
   ```
   Chaque exemple de référence contient le `timestamp` UTC de la ligne, ses `metrics`, ses 3 mesures CPU passées (`cpu_history`, avec leurs timestamps) et `expected_raw_prediction`, la prédiction **brute** calculée par le notebook. Le format exact est dans [`backend/models/README.md`](backend/models/README.md).
2. **Déposer le fichier** à l'emplacement par défaut `app/backend/models/model.json`, ou pointer dessus :
   ```powershell
   $env:CLOUDPREDICT_MODEL_PATH = "..\..\models\polynomial_regression.json"   # depuis app\backend
   ```
3. **Redémarrer le backend**, puis contrôler la santé :
   ```bash
   curl http://127.0.0.1:8000/api/health     # attendu : "model": {"available": true, "status": "loaded", ...}
   ```
   Avec `invalid`, le champ `detail` donne la raison exacte : feature inconnue, horizon ≠ 5, longueurs incohérentes, `std ≤ 0`, exemples de référence non reproduits…
4. **Contrôler les métadonnées** avec `curl http://127.0.0.1:8000/api/model` :
   - `input_features` est dans l'ordre d'entraînement ;
   - `polynomial_degree` et le nombre de termes correspondent ;
   - `reference_check.passed` vaut `true`. Si un exemple n'est pas reproduit à 1e-6 près, le backend **refuse** le modèle ;
   - `warnings` est vide ou attendu. Une convention horaire absente est signalée « à confirmer ».
5. **Vérifier une prévision à la main** si aucun exemple de référence n'est fourni. Envoyez une ligne du jeu de test à `POST /api/predict`, puis comparez `raw_prediction` à la prédiction brute du notebook pour la même ligne.
6. **Contrôler l'interface.** La barre supérieure doit afficher « Modèle : Chargé » et le bandeau disparaître. Model Information affiche :
   - le type réel (régression linéaire multiple ou polynomiale) ;
   - les coefficients ;
   - **uniquement** les métriques présentes dans l'artefact.
7. **Relancer les tests** (`python -m pytest`). `tests/test_delivered_model.py` contrôle le `model.json` réel ; les autres tests utilisent des fixtures.

### Résultats de la validation du modèle livré

| Point | Résultat |
| --- | --- |
| Données d'entraînement | Les 6 fichiers de `dataset/` au commit `16a9f14` (1, 20, 17, 4, 8, 13), remplacés ensuite au commit `291c857`. Le dossier `dataset/` **actuel** contient d'autres VMs, **non utilisées** pour ce modèle. Seul cet ordre de fichiers redonne exactement la standardisation sauvegardée ; c'est aussi celui de la sortie `df.head()` du notebook |
| Ordre des 11 variables | `cpu_usage, disk_read, disk_write, net_rx, net_tx, mem_usage, hour_sin, hour_cos, cpu_lag_5, cpu_lag_10, cpu_lag_15` (sortie du notebook et reconstruction identiques) |
| Prétraitement | Polynôme de degré 1 → colonne de 1 en tête → z-score. `mean[0] = 0` et `std[0] = 1`, donc `w0` est le biais. Standardisation recalculée à 10⁻¹⁵ près |
| Unités | CPU en % ; mémoire en % de la mémoire provisionnée ; disque et réseau en KB/s ; horodatage CSV en **secondes** Unix (colonne libellée « [ms] » ; le notebook utilise `unit="s"`) |
| Heure | UTC, `hour = heure + minute/60` (secondes ignorées), comme le backend |
| Pas de temps | 300 s nominal. 96 % des pas sont à 300 s pour 1, 13, 17 et 20 ; seulement 29 % pour 4 et 8, qui ont des horodatages dupliqués. Les lags du notebook décalent des **lignes** : là, `cpu_lag_5` n'est pas toujours t−5 min. Les exemples de référence n'utilisent que des lignes espacées d'exactement 300 s |
| Métriques | RMSE et R² de test recalculés à 4·10⁻¹⁶ près. Seules ces métriques sont affichées (ni MAE, ni courbe de perte, ni comparaison sklearn dans le fichier) |
| Reproduction par l'API | 5 lignes réelles du jeu de test : écart maximal 1,4·10⁻¹⁴, y compris une prédiction brute négative bornée à 0 |
| **Domaine de validité** | Le modèle a appris sur des VMs presque inactives (CPU moyen 1,6 %, mémoire 2,6 %, net_tx 1,3 KB/s). Les VMs simulées en sont très loin (net_tx médian z ≈ 41, mémoire z ≈ 13). Sur le replay simulé, l'écart avec le CPU suivant atteint environ 32 points (RMSE), contre 3,68 sur le vrai jeu de test, et 7 VMs sur 10 sont presque toujours bornées à 0 %. **Ces prévisions ne doivent pas être interprétées comme fiables** tant que le simulateur ou le modèle n'est pas ajusté |
| Bornes de l'API | Mémoire > 100 % présente dans les données d'entraînement (max 104,6 %) : une telle entrée serait refusée (422) par `/api/predict` |

## Parcours de démonstration

Environ 10 minutes, backend et frontend démarrés, **modèle chargé** de préférence. Sans modèle, le même parcours montre les états « Modèle indisponible ».

> Avec le modèle livré, les prévisions du replay sont calculées correctement mais **hors du domaine d'entraînement** (voir [Résultats de la validation](#résultats-de-la-validation-du-modèle-livré)). Présentez-les comme une démonstration du raccordement, pas comme des prévisions fiables.

1. **Overview** (http://localhost:5173) :
   - badge « Données simulées » ;
   - 4 cartes : VMs simulées, CPU moyen actuel, CPU moyen prédit, VMs à risque ;
   - graphique actuel vs prédit, alertes triées et inventaire.
2. **Replay** :
   - choisissez la vitesse ×2, puis cliquez sur **Lecture** ;
   - une nouvelle observation arrive chaque seconde ;
   - l'onglet Réseau des DevTools montre **un seul** `POST /api/simulation/step` par observation, jamais deux en parallèle ;
   - cliquez sur **Pause**.
3. **Inventaire → Monitoring** : cliquez sur la ligne `db-primary-01`. La page VM Monitoring s'ouvre sur cette VM (`/monitoring/vm-04`) et affiche :
   - l'historique CPU, avec la prévision +5 min en pointillés cyan ;
   - mémoire, réseau et disque.
   Déplacez le curseur « Seuil d'alerte » sous la prévision : l'alerte apparaît.
4. **Changer de VM** avec le sélecteur. L'URL suit et aucune donnée de la VM précédente ne s'affiche.
5. **Reset** : retour à l'observation du 2024-03-01 03:00 UTC, y compris pendant une lecture.
6. **Workload Simulator** :
   - choisissez « Trafic web croissant », graine `7`, cliquez sur **Générer les valeurs** puis **Prédire** ;
   - activez **Mode What-if**, portez le CPU actuel à 90 %, cliquez sur **Prédire la variante** ;
   - la comparaison référence/variante s'affiche, avec la mention « Réponses hypothétiques du modèle, sans conclusion causale ».
7. **Intelligent Placement** :
   - 2 vCPU / 4 GiB → VM recommandée, raison, alternatives et VMs insuffisantes ;
   - 500 vCPU → aucune VM compatible et capacité supplémentaire suggérée.
8. **Autoscaling** :
   - seuils 75 / 25, bornes 1–5, cliquez sur **Calculer les recommandations** ;
   - cliquez sur **Appliquer (simulation)** ;
   - avancez le replay depuis Overview, puis recalculez : la capacité appliquée sert de point de départ ;
   - le journal garde l'historique de la session.
9. **Model Information** : type réel, horizon, features d'entrée, formule, coefficients (graphique divergent + table), vérification des exemples de référence et uniquement les métriques fournies.
10. **Robustesse** :
    - arrêtez le backend (`Ctrl+C`) : au plus tard 15 s après, la barre supérieure passe à « Hors ligne » ;
    - un bandeau signale que l'affichage est figé sur la dernière observation ;
    - le replay et les calculs sont désactivés, avec leur raison ;
    - une page jamais chargée affiche « Backend indisponible » ;
    - relancez le backend : l'application se reconnecte en moins de 15 s, ou tout de suite avec « Réessayer maintenant ».
    - Thème clair/sombre avec le bouton en haut à droite.

## Tests et vérifications

```powershell
# Backend (depuis app\backend, venv activé)
python -m pip install -r requirements-dev.txt
python -m pytest

# Frontend (depuis app\frontend)
npm run build      # typecheck TypeScript + build de production
npm test           # Vitest
```

Ce que couvrent les tests :
- **Backend** :
  - API et erreurs ;
  - simulation reproductible ;
  - feature engineering et lags ;
  - chargement et validation de l'artefact, formats 1 et 2, avec une copie conforme des fonctions du notebook ;
  - inférence et bornage ;
  - placement et autoscaling.
- **Frontend** :
  - navigation entre les 6 pages, états backend et modèle indisponibles ;
  - classification des erreurs 503 ;
  - une requête par observation, pas de chevauchement en lecture automatique, réponses obsolètes ignorées après un reset ;
  - rechargement au changement de modèle ;
  - `current_instances` ;
  - affichage des seules métriques fournies.
- **Modèle réel** : `test_delivered_model.py` charge `models/model.json` et vérifie :
  - `reference_check.passed` ;
  - la reproduction des prédictions brutes du notebook par `/api/predict` ;
  - le traitement du biais ;
  - la conservation des valeurs du fichier des collègues.
- **Fixtures** : les autres artefacts de test sont des fixtures mathématiques, créées dans des dossiers temporaires, jamais utilisées par l'application.

## Arborescence

```
app/
├── README.md                ce document
├── .gitignore               venv, caches Python, node_modules, dist, .env…
├── backend/
│   ├── cloudpredict/
│   │   ├── main.py          create_app() : FastAPI, CORS, erreurs JSON, routes /api
│   │   ├── config.py        Settings (variables CLOUDPREDICT_*)
│   │   ├── errors.py        ApiError + enveloppe {"error": {...}}
│   │   ├── deps.py          accès aux services
│   │   ├── routes/          health, model, vms, simulation, scenarios, predict, placement, autoscaling
│   │   ├── schemas/         contrats Pydantic (documentés dans OpenAPI)
│   │   ├── simulation/      profils de VMs, générateur NumPy, store, scénarios
│   │   ├── features/        feature engineering (heure UTC, lags, termes polynomiaux)
│   │   ├── inference/       chargement/validation de model.json + service de prévision unique
│   │   └── cloud/           placement et autoscaling (décisions simulées)
│   ├── models/              model.json (modèle livré, intégré) + contrat (README)
│   ├── tools/               build_model_artifact.py (construction et vérification de model.json)
│   ├── tests/               pytest (dont test_delivered_model.py : le vrai model.json)
│   ├── pyproject.toml
│   ├── requirements.txt     dépendances figées
│   └── requirements-dev.txt
└── frontend/
    ├── index.html, vite.config.ts (proxy /api), tsconfig*.json
    ├── package.json, package-lock.json
    ├── .env.example
    └── src/
        ├── pages/           Overview, Monitoring, Simulator, Placement, Autoscaling, ModelInfo, 404
        ├── layouts/         AppLayout (barre latérale, barre supérieure, bandeau modèle)
        ├── components/
        │   ├── layout/      Sidebar, TopBar, ModelBanner
        │   ├── ui/          Card, Badge, Button, Fields, StatCard, StateViews…
        │   ├── charts/      graphiques Recharts
        │   └── simulation/  ReplayControls, SimulationGate
        ├── state/           thème, réglages, santé backend/modèle, simulation (replay)
        ├── services/        client API typé + classification des erreurs
        ├── hooks/           useAsync / useApiAction (annulation, réponses obsolètes ignorées)
        ├── lib/             formatage, UTC, statuts, validations
        ├── types/           contrats API
        ├── test/            setup Vitest + fixtures (tests uniquement)
        └── *.test.tsx       tests de navigation et de raccordement
```
