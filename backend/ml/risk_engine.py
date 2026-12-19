"""
risk_engine.py
Computes a 0-100 risk score and LOW / MEDIUM / HIGH / CRITICAL risk level
from health, anomaly rate, AVERAGE anomaly score (not max, because
IsolationForest normalizes per batch), deterioration rate, and urgency.

Cutoffs: >=65 CRITICAL, >=40 HIGH, >=18 MEDIUM, <18 LOW.
"""
from typing import Dict, Optional


def calculate_risk(
    health_score: float,
    anomaly_rate: float,
    avg_anomaly_score: float = 0.0,
    deterioration_rate: float = 0.0,
    severity_score: int = 0,
    critical_time_hours: Optional[float] = None,
) -> Dict:
    """
    Returns {"risk_level": str, "risk_score": float, "risk_points": float}.
    """
    # 1. Health deficit (0..45)
    health_component = max(0.0, 100.0 - float(health_score)) * 0.45

    # 2. Anomaly component using rate + AVERAGE score (0..15)
    anomaly_component = min(15.0, float(anomaly_rate) * 20.0 + float(avg_anomaly_score) * 15.0)

    # 3. Deterioration rate component (0..20)
    det_component = min(20.0, float(deterioration_rate) * 10.0 + float(severity_score) * 2.0)

    # 4. Urgency from estimated critical time (0..25)
    urgency_component = 0.0
    if critical_time_hours is not None:
        if critical_time_hours <= 12:
            urgency_component = 25.0
        elif critical_time_hours <= 24:
            urgency_component = 20.0
        elif critical_time_hours <= 48:
            urgency_component = 14.0
        elif critical_time_hours <= 96:
            urgency_component = 8.0
        elif critical_time_hours <= 168:
            urgency_component = 4.0
        else:
            urgency_component = 1.0

    risk_score = round(min(100.0, health_component + anomaly_component + det_component + urgency_component), 1)

    if risk_score >= 65:
        level = "CRITICAL"
    elif risk_score >= 40:
        level = "HIGH"
    elif risk_score >= 18:
        level = "MEDIUM"
    else:
        level = "LOW"

    return {
        "risk_level": level,
        "risk_score": risk_score,
        "risk_points": risk_score,
    }
