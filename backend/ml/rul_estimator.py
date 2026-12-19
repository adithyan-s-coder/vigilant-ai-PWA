"""
rul_estimator.py
Estimates time-to-critical-condition ("critical time") by projecting the
current health trend forward until it crosses the machine's critical health
threshold: hours = (health - critical_threshold) / decay_rate.

Returns an uncertainty RANGE that widens as trend R^2 drops, plus confidence %.
Never presented as an exact or guaranteed failure time.
"""
from typing import Dict


def estimate_critical_time(
    current_health: float,
    health_slope_per_hour: float,
    critical_threshold: float = 45.0,
    data_points: int = 20,
    trend_r2: float = 0.8,
) -> Dict:
    """
    current_health: latest computed health score (0-100)
    health_slope_per_hour: rate of health change per hour (negative = declining)
    critical_threshold: health score considered "critical condition"
    data_points: number of recent readings used
    trend_r2: R^2 goodness-of-fit of the trend (0..1); lower R^2 widens the range
    """
    r2 = max(0.0, min(1.0, float(trend_r2)))

    if current_health <= critical_threshold:
        return {
            "estimated_critical_time_hours": 0.0,
            "range_low_hours": 0.0,
            "range_high_hours": 0.0,
            "confidence": round(max(60.0, min(95.0, 65.0 + r2 * 25.0)), 0),
            "note": "Current health is already at or below the critical threshold.",
        }

    if health_slope_per_hour >= -0.005:
        return {
            "estimated_critical_time_hours": None,
            "range_low_hours": None,
            "range_high_hours": None,
            "confidence": round(90.0 if data_points >= 15 else 70.0, 0),
            "note": "Health is stable or improving; no near-term critical condition projected.",
        }

    decay_rate = abs(health_slope_per_hour)
    hours_to_critical = max(0.0, (current_health - critical_threshold) / decay_rate)

    # Uncertainty widens as trend R^2 drops, sample count is low, or horizon is long
    sample_unc = 0.20 if data_points < 15 else 0.10
    r2_unc = (1.0 - r2) * 0.35
    horizon_unc = min(0.15, hours_to_critical / 500.0)
    uncertainty_fraction = min(0.65, sample_unc + r2_unc + horizon_unc)

    low = round(max(0.0, hours_to_critical * (1.0 - uncertainty_fraction)), 1)
    high = round(hours_to_critical * (1.0 + uncertainty_fraction), 1)

    base_conf = 50.0 + r2 * 38.0 + min(data_points, 30) * 0.3 - horizon_unc * 35.0
    confidence = round(max(40.0, min(95.0, base_conf)), 0)

    return {
        "estimated_critical_time_hours": round(hours_to_critical, 1),
        "range_low_hours": low,
        "range_high_hours": high,
        "confidence": confidence,
        "trend_r2": round(r2, 3),
        "note": "Linear projection estimate of current deterioration trend against the critical health threshold.",
    }
