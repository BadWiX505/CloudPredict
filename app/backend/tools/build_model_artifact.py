"""Construit app/backend/models/model.json à partir du modèle livré par l'équipe ML.

Le script ne réentraîne rien et ne modifie aucun fichier d'origine :

1. il exécute le code du notebook `CloudPredict-Notebook-Complete.ipynb`
   (fonctions extraites du notebook lui-même) pour reconstruire X, y et le
   découpage entraînement / test ;
2. il vérifie que le modèle sauvegardé (`models/polynomial_regression.json`
   et `.npz`) correspond bien à ce pipeline : ordre des 11 variables, moyenne
   et écart-type d'entraînement recalculés, métriques RMSE / R² de test ;
3. il calcule, avec la fonction `predict` du notebook, la prédiction brute
   de quelques exemples réels du jeu de test ;
4. il écrit l'artefact : le JSON d'origine, valeurs inchangées, complété par
   `feature_names`, `prediction_horizon_minutes`, `time_convention` et
   `reference_examples`.

Données d'entraînement : le modèle livré a été entraîné sur les six fichiers
présents dans `dataset/` au commit 16a9f14 (remplacés ensuite au commit
291c857), concaténés dans l'ordre 1, 20, 17, 4, 8, 13. Cet ordre est celui
que `Path.glob` a renvoyé sur la machine d'entraînement ; c'est le seul des
720 ordres possibles qui redonne exactement la standardisation sauvegardée.
Le script relit ces fichiers depuis l'historique Git (lecture seule).

Dépendances (en plus de NumPy) : pandas et scikit-learn, comme le notebook.
Voir `tools/requirements-artifact.txt`. Depuis la racine du dépôt :

    python app/backend/tools/build_model_artifact.py
"""

from __future__ import annotations

import argparse
import ast
import hashlib
import io
import json
import re
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd

REPO = Path(__file__).resolve().parents[3]
EXPECTED_FEATURES = [
    "cpu_usage", "disk_read", "disk_write", "net_rx", "net_tx", "mem_usage",
    "hour_sin", "hour_cos", "cpu_lag_5", "cpu_lag_10", "cpu_lag_15",
]
METRICS = ["cpu_usage", "mem_usage", "disk_read", "disk_write", "net_rx", "net_tx"]
STEP_SECONDS = 300
#: Quantiles du CPU courant utilisés pour choisir des exemples variés (sélection déterministe).
QUANTILES = (0.10, 0.50, 0.90, 0.99, 1.0)
#: Données réellement utilisées pour entraîner le modèle livré (voir la docstring).
TRAINING_DATA_REV = "16a9f14"
TRAINING_FILE_ORDER = ("1.csv", "20.csv", "17.csv", "4.csv", "8.csv", "13.csv")


def read_training_csv(name: str, dataset_dir: Path | None) -> pd.DataFrame:
    """Lit un fichier d'entraînement : dossier fourni, sinon blob Git (lecture seule)."""
    if dataset_dir is not None:
        return pd.read_csv(dataset_dir / name, sep=";")
    blob = subprocess.run(
        ["git", "-C", str(REPO), "show", f"{TRAINING_DATA_REV}:dataset/{name}"],
        check=True, capture_output=True,
    ).stdout
    return pd.read_csv(io.BytesIO(blob), sep=";")


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def notebook_cells(path: Path) -> list[str]:
    nb = json.loads(path.read_text(encoding="utf-8"))
    return ["".join(c["source"]) for c in nb["cells"] if c["cell_type"] == "code"]


def find_cell(cells: list[str], marker: str) -> str:
    found = [c for c in cells if marker in c]
    if len(found) != 1:
        raise SystemExit(f"Cellule introuvable ou ambiguë dans le notebook : {marker!r} ({len(found)} trouvée(s))")
    return found[0]


def definitions_only(source: str) -> str:
    """Garde les imports et les définitions de fonctions d'une cellule (pas les tracés ni les tests)."""
    tree = ast.parse(source)
    keep = [n for n in tree.body if isinstance(n, (ast.FunctionDef, ast.Import, ast.ImportFrom))]
    return ast.unparse(ast.Module(body=keep, type_ignores=[]))


def iso(ts: pd.Timestamp) -> str:
    return ts.tz_convert("UTC").strftime("%Y-%m-%dT%H:%M:%SZ")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--notebook", type=Path, default=REPO / "CloudPredict-Notebook-Complete.ipynb")
    parser.add_argument("--model-json", type=Path, default=REPO / "models" / "polynomial_regression.json")
    parser.add_argument("--model-npz", type=Path, default=REPO / "models" / "polynomial_regression.npz")
    parser.add_argument(
        "--dataset", type=Path, default=None,
        help=f"dossier contenant les fichiers d'entraînement ; par défaut relus au commit {TRAINING_DATA_REV}",
    )
    parser.add_argument("--out", type=Path, default=REPO / "app" / "backend" / "models" / "model.json")
    args = parser.parse_args()

    cells = notebook_cells(args.notebook)
    # MODELS_DIR : valeur par défaut de loadModel() dans le notebook.
    ns: dict = {"np": np, "pd": pd, "Path": Path, "MODELS_DIR": args.model_npz.parent}

    # --- 1. Préparation des données : code du notebook ---------------------------------
    exec(definitions_only(find_cell(cells, "def data_preparation")), ns)
    raw = {name: read_training_csv(name, args.dataset) for name in TRAINING_FILE_ORDER}
    # Corps de load_dataset() du notebook, avec l'ordre de fichiers de l'entraînement.
    df = pd.concat([ns["data_preparation"](raw[n].copy()) for n in TRAINING_FILE_ORDER], ignore_index=True)

    # Même préparation, en conservant le fichier source et les timestamps (t, t−1, t−2, t−3 lignes).
    original_clean = ns["clean_data"]

    def clean_keeping_time(ds: pd.DataFrame) -> pd.DataFrame:
        ds["__ts"] = ds["timestamp"]
        for i in range(1, 4):
            ds[f"__ts_lag_{i * 5}"] = ds["timestamp"].shift(i)
        return original_clean(ds)

    ns["clean_data"] = clean_keeping_time
    frames = []
    for name in TRAINING_FILE_ORDER:
        prepared = ns["data_preparation"](raw[name].copy())
        prepared["__file"] = name
        frames.append(prepared)
    ns["clean_data"] = original_clean
    df_ts = pd.concat(frames, ignore_index=True)
    extra = [c for c in df_ts.columns if c.startswith("__")]
    pd.testing.assert_frame_equal(df_ts.drop(columns=extra), df)

    # Pas de temps réel des données d'entraînement (les lags du notebook sont des décalages de LIGNES).
    for name in TRAINING_FILE_ORDER:
        steps = raw[name].iloc[:, 0].diff().dropna()
        share = float((steps == STEP_SECONDS).mean())
        print(f"{name:>7} : {len(raw[name])} mesures, pas = {STEP_SECONDS} s pour {share:.1%}, "
              f"pas min/max = {steps.min():g}/{steps.max():g} s")

    X = df.drop(columns=["target_cpu_usage"])
    y = df["target_cpu_usage"]
    feature_names = list(X.columns)
    if feature_names != EXPECTED_FEATURES:
        raise SystemExit(f"Ordre des variables inattendu : {feature_names}")

    # --- 2. Découpage entraînement / test : code du notebook --------------------------------
    config_cell = find_cell(cells, "SEED =")
    exec(definitions_only(config_cell), ns)  # imports du notebook (itertools, json, pathlib)
    seed = int(re.search(r"^SEED\s*=\s*(\d+)", config_cell, re.M).group(1))
    ns.update({"X": X, "y": y, "SEED": seed})
    exec(find_cell(cells, "train_test_split("), ns)
    from sklearn.model_selection import train_test_split

    idx_train, idx_test = train_test_split(
        np.arange(len(X)), test_size=ns["TEST_SIZE"], shuffle=True, random_state=seed
    )
    X_np = X.to_numpy(dtype=float)
    assert np.array_equal(X_np[idx_test], ns["X_test"]) and np.array_equal(X_np[idx_train], ns["X_train"])

    # --- 3. Modèle sauvegardé et prédiction : code du notebook -------------------------------
    for marker in ("def polynomialTransform", "def addColumnOfOnes", "def zScoreNormalization",
                   "def prepareData", "def model(", "def rmse", "def loadModel"):
        exec(definitions_only(find_cell(cells, marker)), ns)
    saved = ns["loadModel"](args.model_npz)
    original = json.loads(args.model_json.read_text(encoding="utf-8"))
    for key in ("weights", "mean", "std"):
        assert np.array_equal(np.asarray(original[key]), saved[key]), f"{key} : JSON ≠ NPZ"
    assert original["degree"] == saved["degree"] and original["n_input_features"] == len(feature_names)

    # La standardisation sauvegardée doit être celle du jeu d'entraînement reconstruit.
    _, train_mean, train_std = ns["prepareData"](ns["X_train"], saved["degree"])
    gap_mean = float(np.max(np.abs(train_mean - saved["mean"])))
    gap_std = float(np.max(np.abs(train_std - saved["std"])))
    print(f"standardisation : écart max moyenne {gap_mean:.3g} | écart-type {gap_std:.3g}")
    assert gap_mean < 1e-9 and gap_std < 1e-9, "données d'entraînement différentes de celles du modèle"

    predictions = ns["predict"](ns["X_test"], saved)
    recomputed = {
        "rmse_test": float(ns["rmse"](ns["y_test"], predictions)),
        "r2_test": float(ns["r2Score"](ns["y_test"], predictions)),
    }
    for key, value in recomputed.items():
        gap = abs(value - original["metrics"][key])
        print(f"{key} : fichier {original['metrics'][key]!r} | recalculé {value!r} | écart {gap:.3g}")
        assert gap < 1e-9, f"{key} ne correspond pas : le modèle ne provient pas de ce pipeline"

    # --- 4. Exemples de référence : lignes réelles du jeu de test ------------------------------
    test = df_ts.iloc[idx_test].copy()
    test["__expected"] = predictions
    test["__y_true"] = ns["y_test"]
    step = pd.Timedelta(STEP_SECONDS, unit="s")
    spaced = (
        (test["__ts"] - test["__ts_lag_5"] == step)
        & (test["__ts_lag_5"] - test["__ts_lag_10"] == step)
        & (test["__ts_lag_10"] - test["__ts_lag_15"] == step)
    )
    in_bounds = (
        test[["cpu_usage", "mem_usage", "cpu_lag_5", "cpu_lag_10", "cpu_lag_15"]].le(100).all(axis=1)
        & test[METRICS + ["cpu_lag_5", "cpu_lag_10", "cpu_lag_15"]].ge(0).all(axis=1)
    )
    print(f"Jeu de test : {len(test)} lignes, dont {int(spaced.sum())} avec 3 mesures passées espacées "
          f"d'exactement {STEP_SECONDS} s et {int((~in_bounds).sum())} hors bornes de l'API.")
    candidates = test[spaced & in_bounds].sort_values(["cpu_usage", "__ts", "__file"], kind="mergesort")
    positions = sorted({min(len(candidates) - 1, int(q * (len(candidates) - 1))) for q in QUANTILES})
    examples = []
    for _, row in candidates.iloc[positions].iterrows():
        examples.append({
            "timestamp": iso(row["__ts"]),
            "metrics": {m: float(row[m]) for m in METRICS},
            "cpu_history": [
                {"timestamp": iso(row[f"__ts_lag_{k}"]), "cpu_usage": float(row[f"cpu_lag_{k}"])}
                for k in (15, 10, 5)
            ],
            "expected_raw_prediction": float(row["__expected"]),
            "source": {"file": f"dataset/{row['__file']}", "split": "test", "target_cpu_usage": float(row["__y_true"])},
        })

    # --- 5. Artefact : JSON d'origine inchangé + clés de contrat -------------------------------
    artifact = dict(original)
    artifact.update({
        "name": "CloudPredict — régression Ridge from scratch (degré 1)",
        "feature_names": feature_names,
        "prediction_horizon_minutes": 5,
        "time_convention": {"timezone": "UTC", "hour_includes_minutes": True},
        "reference_examples": examples,
        "provenance": {
            "model_file": "models/polynomial_regression.json",
            "model_sha256": sha256(args.model_json),
            "model_npz_sha256": sha256(args.model_npz),
            "notebook": args.notebook.name,
            "notebook_sha256": sha256(args.notebook),
            "training_data": {
                "git_revision": TRAINING_DATA_REV,
                "files_in_order": [f"dataset/{n}" for n in TRAINING_FILE_ORDER],
                "rows_prepared": int(len(df)),
                "note": (
                    "Fichiers de dataset/ au commit 16a9f14, remplacés au commit 291c857 : "
                    "le dossier dataset/ actuel contient d'autres VMs, non utilisées pour ce modèle."
                ),
            },
            "split": f"train_test_split(test_size={ns['TEST_SIZE']}, shuffle=True, random_state={seed})",
            "reference_selection": (
                f"lignes du jeu de test dont t−5/−10/−15 sont espacées de {STEP_SECONDS} s, "
                f"quantiles {list(QUANTILES)} du CPU courant ; prédiction brute = predict() du notebook"
            ),
            "generator": "app/backend/tools/build_model_artifact.py",
        },
    })
    for key in original:
        assert artifact[key] == original[key]
    args.out.write_text(json.dumps(artifact, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    reread = json.loads(args.out.read_text(encoding="utf-8"))
    for key in ("weights", "mean", "std", "metrics", "degree"):
        assert reread[key] == original[key], f"{key} modifié à l'écriture"
    print(f"Artefact écrit : {args.out} ({len(examples)} exemples de référence)")
    for ex in examples:
        print(f"  {ex['source']['file']:<18} {ex['timestamp']}  cpu={ex['metrics']['cpu_usage']:.4f}  "
              f"brut attendu={ex['expected_raw_prediction']:.6f}  réel(t+1)={ex['source']['target_cpu_usage']:.4f}")


if __name__ == "__main__":
    main()
