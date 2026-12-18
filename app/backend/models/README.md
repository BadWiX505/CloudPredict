# Artefact du modèle

## Modèle livré : `model.json`

`model.json` est le modèle de l'équipe ML au **format 2** ci-dessous :
- **source** : `models/polynomial_regression.json` à la racine du dépôt (régression Ridge from scratch, degré 1, λ = 1) ;
- **clés d'origine** reprises sans modification : poids, `mean` et `std` y compris la colonne de biais, métriques ;
- **clés ajoutées** : `name`, `feature_names`, `prediction_horizon_minutes`, `time_convention`, `reference_examples` (5 lignes réelles du jeu de test, prédiction brute calculée par la fonction `predict` du notebook) et `provenance` (empreintes sha256 des fichiers sources, données d'entraînement, sélection des exemples).

Il est généré par `../tools/build_model_artifact.py` et contrôlé par `../tests/test_delivered_model.py`. Résultats et limites : voir la section « Résultats de la validation du modèle livré » de `app/README.md`.

---

## Contrat

Le backend charge le modèle au démarrage depuis :

- `app/backend/models/model.json` par défaut ;
- ou le chemin indiqué par la variable `CLOUDPREDICT_MODEL_PATH`. Un chemin relatif part du dossier courant au lancement d'uvicorn.

Sans artefact, ou avec un artefact non conforme, le backend reste disponible. `/api/health` et `/api/model` indiquent alors `missing` ou `invalid` avec la raison exacte, les prévisions restent absentes (« Modèle indisponible ») et `POST /api/predict` répond `503 model_unavailable`. **Aucun modèle de substitution n'est utilisé.** Pour recharger un nouvel artefact, redémarrez le serveur.

## Format 1 — contrat CloudPredict (recommandé)

```json
{
  "name": "cloudpredict-mlr",
  "model_type": "multiple_linear_regression",
  "prediction_horizon_minutes": 5,
  "feature_names": ["cpu_usage", "disk_read", "disk_write", "net_rx", "net_tx", "mem_usage",
                    "hour_sin", "hour_cos", "cpu_lag_5", "cpu_lag_10", "cpu_lag_15"],
  "polynomial_degree": 1,
  "weights": [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
  "bias": 0.0,
  "standardization": { "enabled": true, "means": ["… 11 valeurs …"], "stds": ["… 11 valeurs > 0 …"] },
  "time_convention": { "timezone": "UTC", "hour_includes_minutes": true },
  "evaluation": {
    "dataset": "jeu de test, 20 %",
    "mae": null, "rmse": null, "r2": null,
    "loss_curve": null,
    "sklearn_comparison": { "mae": null, "rmse": null, "r2": null }
  },
  "reference_examples": [
    {
      "timestamp": "2013-08-12T13:45:00Z",
      "metrics": { "cpu_usage": 0, "mem_usage": 0, "disk_read": 0, "disk_write": 0, "net_rx": 0, "net_tx": 0 },
      "cpu_history": [
        { "timestamp": "2013-08-12T13:30:00Z", "cpu_usage": 0 },
        { "timestamp": "2013-08-12T13:35:00Z", "cpu_usage": 0 },
        { "timestamp": "2013-08-12T13:40:00Z", "cpu_usage": 0 }
      ],
      "expected_raw_prediction": 0.0
    }
  ]
}
```

| Champ | Obligatoire | Règle vérifiée au chargement |
| --- | --- | --- |
| `name` | oui | non vide |
| `prediction_horizon_minutes` | oui | doit valoir **5** |
| `feature_names` | oui | les 11 features ci-dessus, sans doublon, **dans l'ordre exact d'entraînement** (le vecteur est formé dans cet ordre) |
| `weights` | oui | un poids par terme, nombres finis |
| `bias` | oui | nombre fini |
| `polynomial_degree` | non (défaut 1) | 1 = régression linéaire multiple ; d > 1 = monômes de degré 1..d (ordre `itertools.combinations_with_replacement`) |
| `model_type` | non | `multiple_linear_regression` (exige le degré 1) ou `polynomial_ridge_regression` |
| `standardization` | non | si `enabled` : `means` et `stds`, un par terme, `stds > 0` ; si désactivée : pas de `means` ni de `stds` |
| `time_convention` | recommandé | `timezone` = `UTC` ; `hour_includes_minutes`. Si le champ est absent, la convention des notebooks de préparation est appliquée et signalée « à confirmer » |
| `evaluation` | non | affiché tel quel ; seules les métriques fournies apparaissent dans l'interface |
| `reference_examples` | recommandé | le backend recalcule chaque exemple ; un écart supérieur à 1e-6 rend l'artefact **invalide** |

Calcul effectué par le backend :

```
x            = vecteur des features dans l'ordre de feature_names
termes       = φ_d(x)                  (φ_1(x) = x)
x_préparé    = (termes − means) / stds (si la standardisation est activée)
raw          = bias + dot(weights, x_préparé)
predicted    = min(100, max(0, raw))   (raw_prediction n'est jamais borné)
```

Features dérivées, comme dans `CloudPredict-Notebook-Prep.ipynb` :

- `hour = heure_UTC + minute/60`, puis `hour_sin = sin(2π·hour/24)` et `hour_cos = cos(2π·hour/24)`.
- `cpu_lag_5`, `cpu_lag_10`, `cpu_lag_15` : CPU mesuré à t−5, t−10 et t−15 min. Ces mesures sont repérées par leur timestamp. Une mesure absente, en double ou à un autre instant est rejetée (422).

## Format 2 — format natif du notebook d'entraînement

Le fichier `polynomial_regression.json` produit par `CloudPredict-Notebook-training.ipynb` (branche `zakaria`) est accepté sans conversion. Il contient `degree`, `weights` avec `w0` = biais en tête, `mean` et `std` qui incluent la colonne de 1 (`mean[0] = 0`, `std[0] = 1`), ainsi que `metrics`.

Il faut seulement **ajouter deux clés** au `json.dump` du notebook pour lever toute ambiguïté :

```python
model_info["feature_names"] = list(X_train_columns)   # ordre exact des colonnes de X_train
model_info["prediction_horizon_minutes"] = 5
# recommandé :
model_info["time_convention"] = {"timezone": "UTC", "hour_includes_minutes": True}
model_info["reference_examples"] = [...]               # quelques lignes de test + prédiction brute attendue
```

`metrics.rmse_test` et `metrics.r2_test` sont affichés comme évaluation sur le jeu de test. La MAE et la courbe de perte n'apparaissent que si elles sont fournies.

Pour utiliser ce fichier directement depuis le dossier `models/` à la racine du dépôt :

```powershell
$env:CLOUDPREDICT_MODEL_PATH = "..\..\models\polynomial_regression.json"   # depuis app/backend
```
