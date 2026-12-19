"""
recommendation_engine.py
Turns risk level, load/health signals, and intervention window into one of the
six operational actions plus safety/operation clock state and plain-language reasons.

Actions: Continue monitoring / Inspect / Schedule maintenance / Reduce load /
Restrict operation / Immediate shutdown.
"""
from typing import Dict, List, Optional


def build_reasons(
    vibration_slope: float,
    temperature_slope: float,
    health_score: float,
    previous_health: float,
    deterioration_label: str,
    critical_time_hours: Optional[float],
    anomaly_rate: float = 0.0,
) -> List[str]:
    reasons = []
    if vibration_slope > 0.02:
        reasons.append(f"Vibration is trending upward (~{round(vibration_slope, 3)} mm/s per hour).")
    if temperature_slope > 0.02:
        reasons.append(f"Temperature is trending upward (~{round(temperature_slope, 3)}°C per hour).")
    if previous_health and previous_health > health_score:
        drop = round(previous_health - health_score, 1)
        reasons.append(
            f"Estimated health decreased from {round(previous_health, 1)}% to {round(health_score, 1)}% ({drop} pt drop)."
        )
    if anomaly_rate >= 0.15:
        reasons.append(f"Recent anomaly rate is elevated ({round(anomaly_rate * 100)}% of recent readings flagged).")
    if deterioration_label in ("Gradual deterioration", "Rapid deterioration"):
        reasons.append(f"Deterioration rate is classified as '{deterioration_label}'.")
    if critical_time_hours is not None:
        reasons.append(f"Estimated critical condition is approximately {critical_time_hours} hours away.")
    reasons.append("Delaying intervention increases estimated maintenance cost and unplanned downtime.")
    return reasons


def recommend_action(
    risk_level: str,
    machine_name: str,
    window_start: Optional[float] = None,
    window_end: Optional[float] = None,
    health_score: float = 100.0,
    load_pct: float = 60.0,
    critical_time_hours: Optional[float] = None,
) -> Dict:
    if risk_level == "CRITICAL":
        if health_score < 35 or (critical_time_hours is not None and critical_time_hours <= 6):
            action = "Immediate shutdown"
            safety_state = "Shutdown"
        else:
            action = "Restrict operation"
            safety_state = "Unsafe"
    elif risk_level == "HIGH":
        if load_pct >= 80 or (critical_time_hours is not None and critical_time_hours <= 24):
            action = "Reduce load"
            safety_state = "Restricted"
        else:
            action = "Schedule maintenance"
            safety_state = "Restricted"
    elif risk_level == "MEDIUM":
        action = "Inspect"
        safety_state = "Restricted" if health_score < 68 else "Safe"
    else:
        action = "Continue monitoring"
        safety_state = "Safe"

    if window_start is not None and window_end is not None and risk_level in ("MEDIUM", "HIGH", "CRITICAL"):
        headline = f"{action} for {machine_name} within {window_start:.1f}–{window_end:.1f} hours."
    else:
        headline = f"{action} for {machine_name}."

    return {
        "recommended_action": action,
        "safety_state": safety_state,
        "headline": headline,
    }
