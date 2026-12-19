"""
health_score.py
Calculates an explainable 0-100 machine health score from sensor readings.

Per-channel score = 100 at baseline, falls linearly to 30 at the configured
limit, and continues to 0 beyond the limit.
Weighted sum: temperature 0.25, vibration 0.35, current 0.20, load 0.10
(normalized over 0.90), minus capped anomaly penalty (max 10) and trend
penalty (max 10).
Bands: 90+ Excellent, 75-89 Good, 60-74 Warning, 40-59 Poor, <40 Critical.
"""
from typing import List, Dict, Optional
import numpy as np

DEFAULT_BASELINES = {
    "temperature": 60.0,   # deg C
    "vibration": 3.0,      # mm/s
    "current_amp": 10.0,   # A
    "load_pct": 70.0,      # %
}

DEFAULT_LIMITS = {
    "temperature": 90.0,
    "vibration": 10.0,
    "current_amp": 18.0,
    "load_pct": 100.0,
}

WEIGHTS = {
    "temperature": 0.25,
    "vibration": 0.35,
    "current_amp": 0.20,
    "load_pct": 0.10,
}
CHANNEL_WEIGHT_SUM = sum(WEIGHTS.values())  # 0.90


def _channel_score(value: Optional[float], baseline: float, limit: float) -> float:
    """
    100 at or below baseline, falls linearly to 30 at configured limit,
    and continues linearly to 0 beyond the limit.
    """
    if value is None:
        return 100.0
    if value <= baseline:
        return 100.0
    span = max(limit - baseline, 1e-6)
    if value <= limit:
        # 100 -> 30 as value moves baseline -> limit
        return 100.0 - 70.0 * ((value - baseline) / span)
    # Beyond limit: 30 -> 0 over an additional 35% of span
    over_span = max(span * 0.35, 1e-6)
    score = 30.0 - 30.0 * ((value - limit) / over_span)
    return max(0.0, score)


def _slope(values: List[float]) -> float:
    if len(values) < 2:
        return 0.0
    x = np.arange(len(values), dtype=float)
    y = np.array(values, dtype=float)
    return float(np.polyfit(x, y, 1)[0])


def calculate_health_score(
    readings: List[Dict],
    thresholds: Optional[Dict] = None,
    anomaly_rate: Optional[float] = None,
    avg_anomaly_score: Optional[float] = None,
) -> Dict:
    """
    readings: oldest->newest dicts with temperature, vibration, current_amp, load_pct.
    thresholds: optional per-asset limits {temperature_limit, vibration_limit, current_limit, load_limit}.
    """
    limits = {
        "temperature": float((thresholds or {}).get("temperature_limit", DEFAULT_LIMITS["temperature"])),
        "vibration": float((thresholds or {}).get("vibration_limit", DEFAULT_LIMITS["vibration"])),
        "current_amp": float((thresholds or {}).get("current_limit", DEFAULT_LIMITS["current_amp"])),
        "load_pct": float((thresholds or {}).get("load_limit", DEFAULT_LIMITS["load_pct"])),
    }

    if not readings:
        return {
            "health_score": 100.0,
            "status": "Excellent",
            "sub_scores": {},
            "anomaly_penalty": 0.0,
            "trend_penalty": 0.0,
            "limits": limits,
            "baselines": DEFAULT_BASELINES,
            "note": "No readings available; defaulting to baseline health.",
        }

    latest = readings[-1]
    sub_scores = {}
    for sensor, limit in limits.items():
        base = DEFAULT_BASELINES[sensor]
        sub_scores[sensor] = round(_channel_score(latest.get(sensor), base, limit), 1)

    base_weighted = (
        sum(sub_scores[s] * WEIGHTS[s] for s in WEIGHTS) / CHANNEL_WEIGHT_SUM
    )

    # Capped anomaly penalty (max 10)
    if anomaly_rate is None:
        flagged_count = sum(1 for r in readings if r.get("is_anomaly"))
        anomaly_rate = flagged_count / len(readings)
    if avg_anomaly_score is None:
        scores = [float(r.get("anomaly_score", 0.0)) for r in readings]
        avg_anomaly_score = sum(scores) / len(scores) if scores else 0.0

    # Mild baseline IsolationForest noise (~10% at low score) contributes minimal penalty;
    # sustained high anomaly rate + high average score approaches 10.
    raw_anom_penalty = max(0.0, (anomaly_rate - 0.08)) * 22.0 + max(0.0, avg_anomaly_score - 0.30) * 14.0
    anomaly_penalty = round(min(10.0, raw_anom_penalty), 2)

    # Capped trend penalty (max 10)
    vib_series = [r.get("vibration") for r in readings if r.get("vibration") is not None]
    temp_series = [r.get("temperature") for r in readings if r.get("temperature") is not None]
    cur_series = [r.get("current_amp") for r in readings if r.get("current_amp") is not None]
    vib_slope = _slope(vib_series)
    temp_slope = _slope(temp_series)
    cur_slope = _slope(cur_series)

    raw_trend_penalty = (
        max(0.0, vib_slope) * 20.0
        + max(0.0, temp_slope) * 8.0
        + max(0.0, cur_slope) * 15.0
    )
    trend_penalty = round(min(10.0, raw_trend_penalty), 2)

    health = round(max(0.0, min(100.0, base_weighted - anomaly_penalty - trend_penalty)), 1)

    if health >= 90:
        status = "Excellent"
    elif health >= 75:
        status = "Good"
    elif health >= 60:
        status = "Warning"
    elif health >= 40:
        status = "Poor"
    else:
        status = "Critical"

    return {
        "health_score": health,
        "status": status,
        "sub_scores": sub_scores,
        "anomaly_penalty": anomaly_penalty,
        "trend_penalty": trend_penalty,
        "limits": limits,
        "baselines": DEFAULT_BASELINES,
        "vibration_slope_per_sample": round(vib_slope, 4),
        "temperature_slope_per_sample": round(temp_slope, 4),
    }
