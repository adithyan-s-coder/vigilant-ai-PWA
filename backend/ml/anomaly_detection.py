"""
anomaly_detection.py
Uses scikit-learn's IsolationForest (n_estimators=150) on temperature, vibration,
current, and load to flag abnormal sensor readings.
Falls back to z-score anomaly detection when fewer than 10 readings exist.
"""
from typing import List, Dict
import numpy as np
from sklearn.ensemble import IsolationForest

FEATURES = ["temperature", "vibration", "current_amp", "load_pct"]


def _zscore_fallback(readings: List[Dict], z_threshold: float = 2.5) -> List[Dict]:
    """Z-score anomaly fallback when fewer than 10 readings are available."""
    if len(readings) < 2:
        for r in readings:
            r["is_anomaly"] = False
            r["anomaly_score"] = 0.0
        return readings

    X = np.array([[float(r.get(f, 0.0) or 0.0) for f in FEATURES] for r in readings], dtype=float)
    means = X.mean(axis=0)
    stds = X.std(axis=0)

    for r, row in zip(readings, X):
        z_vals = [abs(row[i] - means[i]) / stds[i] for i in range(len(FEATURES)) if stds[i] > 1e-6]
        max_z = max(z_vals) if z_vals else 0.0
        score = min(1.0, max_z / 4.0)
        r["is_anomaly"] = bool(max_z >= z_threshold)
        r["anomaly_score"] = round(float(score), 3)
    return readings


def detect_anomalies(readings: List[Dict], contamination: float = 0.1) -> List[Dict]:
    """
    readings: list of dicts with FEATURES keys, oldest->newest.
    Returns the same list with 'is_anomaly' (bool) and 'anomaly_score' (float,
    0..1 where higher = more anomalous) added to each row.
    """
    if not readings:
        return readings

    if len(readings) < 10:
        return _zscore_fallback(readings)

    X = np.array([[float(r.get(f, 0.0) or 0.0) for f in FEATURES] for r in readings], dtype=float)

    model = IsolationForest(
        n_estimators=150,
        contamination=contamination,
        random_state=42,
    )
    model.fit(X)

    raw_scores = model.decision_function(X)   # higher = more normal
    predictions = model.predict(X)             # -1 = anomaly, 1 = normal

    min_s, max_s = raw_scores.min(), raw_scores.max()
    span = max(max_s - min_s, 1e-6)
    normalized = 1.0 - ((raw_scores - min_s) / span)

    for r, pred, score in zip(readings, predictions, normalized):
        r["is_anomaly"] = bool(pred == -1)
        r["anomaly_score"] = round(float(score), 3)

    return readings


def latest_anomaly_summary(readings: List[Dict]) -> Dict:
    """Summarize anomaly state (rate + average score) for the reading window."""
    if not readings:
        return {
            "anomaly_count": 0,
            "anomaly_rate": 0.0,
            "average_anomaly_score": 0.0,
            "latest_is_anomaly": False,
            "latest_score": 0.0,
        }

    flagged = readings if "anomaly_score" in readings[-1] else detect_anomalies(readings)
    anomaly_count = sum(1 for r in flagged if r.get("is_anomaly"))
    avg_score = sum(float(r.get("anomaly_score", 0.0)) for r in flagged) / len(flagged)
    return {
        "anomaly_count": anomaly_count,
        "anomaly_rate": round(anomaly_count / len(flagged), 3),
        "average_anomaly_score": round(avg_score, 3),
        "latest_is_anomaly": bool(flagged[-1].get("is_anomaly")),
        "latest_score": float(flagged[-1].get("anomaly_score", 0.0)),
    }
