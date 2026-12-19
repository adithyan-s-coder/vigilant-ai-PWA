"""
last_safe_moment_engine.py

The central Three-Clock decision-support calculation:
  safe_point = critical_time * (1 - pull_in[risk]) - maintenance_lead_time
  pull_in: LOW 0.0, MEDIUM 0.15, HIGH 0.30, CRITICAL 0.45
  maintenance_lead_time: 4.0h

Outputs an estimated intervention window EARLIER than the critical time
(enforcing window_start < window_end <= critical_time whenever critical_time > 0)
and explains why in plain language.
"""
from typing import Dict, List, Optional

PULL_IN_BY_RISK = {
    "LOW": 0.0,
    "MEDIUM": 0.15,
    "HIGH": 0.30,
    "CRITICAL": 0.45,
}
MAINTENANCE_LEAD_TIME_HOURS = 4.0


def calculate_last_safe_moment(
    critical_time_hours: Optional[float],
    range_low_hours: Optional[float],
    range_high_hours: Optional[float],
    confidence: float,
    risk_level: str,
    maintenance_lead_time: float = MAINTENANCE_LEAD_TIME_HOURS,
    reasons: Optional[List[str]] = None,
) -> Dict:
    reasons = list(reasons or [])

    if critical_time_hours is None:
        return {
            "estimated_critical_time": None,
            "intervention_start": None,
            "intervention_end": None,
            "confidence": confidence,
            "risk": risk_level,
            "reason": reasons + ["No near-term critical condition projected from current trend."],
            "recommendation_summary": "No near-term intervention window required; continue monitoring.",
        }

    ct = max(0.0, float(critical_time_hours))
    pull_in = PULL_IN_BY_RISK.get(risk_level, 0.15)

    if ct == 0.0:
        reasons.append(
            "Estimated critical condition is already reached (0h); immediate intervention is recommended."
        )
        return {
            "estimated_critical_time": 0.0,
            "intervention_start": 0.0,
            "intervention_end": 0.0,
            "confidence": confidence,
            "risk": risk_level,
            "reason": reasons,
            "recommendation_summary": "Estimated last safe intervention window: immediate action (0.0h).",
        }

    safe_point = max(0.0, ct * (1.0 - pull_in) - maintenance_lead_time)

    low_base = float(range_low_hours) if range_low_hours is not None else ct * 0.85
    high_base = float(range_high_hours) if range_high_hours is not None else ct * 1.15

    raw_start = max(0.0, low_base * (1.0 - pull_in) - maintenance_lead_time)
    raw_end = max(0.0, high_base * (1.0 - pull_in) - maintenance_lead_time)

    if raw_start > raw_end:
        raw_start, raw_end = raw_end, raw_start

    # Enforce consistency invariant: 0 <= window_start < window_end <= critical_time
    intervention_end = min(ct, raw_end)
    intervention_start = min(raw_start, intervention_end)

    if intervention_end <= intervention_start:
        # Ensure a positive window width bounded by critical_time
        span = min(ct * 0.25, max(0.5, safe_point * 0.2))
        intervention_end = min(ct, max(intervention_start + 0.1, safe_point + span))
        intervention_start = max(0.0, min(intervention_start, intervention_end - 0.1))

    intervention_start = round(intervention_start, 1)
    intervention_end = round(intervention_end, 1)

    reasons.append(
        f"Estimated intervention window ({intervention_start}–{intervention_end}h) is pulled "
        f"{round(pull_in * 100)}% earlier than the {round(ct, 1)}h critical estimate "
        f"minus {maintenance_lead_time:.0f}h maintenance lead time."
    )

    return {
        "estimated_critical_time": round(ct, 1),
        "intervention_start": intervention_start,
        "intervention_end": intervention_end,
        "confidence": confidence,
        "risk": risk_level,
        "reason": reasons,
        "recommendation_summary": (
            f"Estimated last safe intervention window: "
            f"{intervention_start}–{intervention_end} hours from now."
        ),
    }
