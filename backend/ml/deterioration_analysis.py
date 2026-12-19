"""
deterioration_analysis.py
Computes rate-of-change (slope per hour) and R^2 trend confidence for each
sensor and for health over time using ordinary least squares (numpy.polyfit).
"""
from typing import List, Dict, Tuple, Optional
import numpy as np


def _hourly_slope_and_r2(timestamps_hours: List[float], values: List[float]) -> Tuple[float, float]:
    """Linear regression slope in units-per-hour and R^2 goodness-of-fit (0..1)."""
    if len(values) < 2:
        return 0.0, 0.0
    x = np.array(timestamps_hours, dtype=float)
    y = np.array(values, dtype=float)
    if np.allclose(x, x[0]):
        return 0.0, 0.0

    slope, intercept = np.polyfit(x, y, 1)
    y_pred = slope * x + intercept
    ss_res = float(np.sum((y - y_pred) ** 2))
    ss_tot = float(np.sum((y - np.mean(y)) ** 2))
    if ss_tot < 1e-9:
        r2 = 1.0
    else:
        r2 = max(0.0, min(1.0, 1.0 - (ss_res / ss_tot)))
    return float(slope), float(r2)


def analyze_deterioration(readings: List[Dict], health_series: Optional[List[float]] = None) -> Dict:
    """
    readings: oldest->newest, each with 'timestamp' (datetime) and sensor fields.
    health_series: optional parallel list of health scores per reading.

    Returns per-hour slopes, R^2 trend confidence, composite deterioration rate,
    and a qualitative deterioration label.
    """
    if len(readings) < 2:
        return {
            "temperature_slope_per_hour": 0.0,
            "vibration_slope_per_hour": 0.0,
            "current_slope_per_hour": 0.0,
            "load_slope_per_hour": 0.0,
            "health_slope_per_hour": 0.0,
            "trend_r2": 0.0,
            "deterioration_rate": 0.0,
            "deterioration_label": "Insufficient data",
            "severity_score": 0,
        }

    t0 = readings[0]["timestamp"]
    hours = [(r["timestamp"] - t0).total_seconds() / 3600.0 for r in readings]

    temp_slope, temp_r2 = _hourly_slope_and_r2(hours, [r.get("temperature", 0) for r in readings])
    vib_slope, vib_r2 = _hourly_slope_and_r2(hours, [r.get("vibration", 0) for r in readings])
    cur_slope, cur_r2 = _hourly_slope_and_r2(hours, [r.get("current_amp", 0) for r in readings])
    load_slope, _ = _hourly_slope_and_r2(hours, [r.get("load_pct", 0) for r in readings])

    health_slope = 0.0
    health_r2 = round((vib_r2 + temp_r2 + cur_r2) / 3.0, 3)
    if health_series and len(health_series) == len(readings):
        health_slope, h_r2 = _hourly_slope_and_r2(hours, health_series)
        health_r2 = round(h_r2, 3)

    # Composite deterioration rate (higher = faster degradation)
    composite_rate = max(
        0.0,
        max(0.0, -health_slope) * 1.0
        + max(0.0, vib_slope) * 4.0
        + max(0.0, temp_slope) * 1.2
        + max(0.0, cur_slope) * 2.0,
    )

    severity = 0
    if vib_slope > 0.12:
        severity += 2
    elif vib_slope > 0.03:
        severity += 1
    if temp_slope > 0.25:
        severity += 2
    elif temp_slope > 0.08:
        severity += 1
    if health_slope < -0.45:
        severity += 2
    elif health_slope < -0.10:
        severity += 1

    if severity >= 5:
        label = "Rapid deterioration"
    elif severity >= 3:
        label = "Gradual deterioration"
    elif severity >= 1:
        label = "Mild deterioration"
    else:
        label = "Stable"

    return {
        "temperature_slope_per_hour": round(temp_slope, 4),
        "vibration_slope_per_hour": round(vib_slope, 4),
        "current_slope_per_hour": round(cur_slope, 4),
        "load_slope_per_hour": round(load_slope, 4),
        "health_slope_per_hour": round(health_slope, 4),
        "trend_r2": round(health_r2, 3),
        "sensor_r2": {
            "temperature": round(temp_r2, 3),
            "vibration": round(vib_r2, 3),
            "current": round(cur_r2, 3),
        },
        "deterioration_rate": round(composite_rate, 4),
        "deterioration_label": label,
        "severity_score": severity,
    }
