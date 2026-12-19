from datetime import datetime, timedelta, timezone

from ml.anomaly_detection import detect_anomalies, latest_anomaly_summary
from ml.deterioration_analysis import analyze_deterioration
from ml.health_score import calculate_health_score, _channel_score
from ml.rul_estimator import estimate_critical_time
from ml.risk_engine import calculate_risk
from ml.cost_engine import estimate_cost_of_waiting
from ml.recommendation_engine import recommend_action
from ml.last_safe_moment_engine import calculate_last_safe_moment


def test_anomaly_detection_isolation_forest_and_zscore_fallback():
    # < 10 readings -> z-score fallback
    small = [
        {"temperature": 55.0, "vibration": 2.5, "current_amp": 9.0, "load_pct": 60.0}
        for _ in range(7)
    ]
    small.append({"temperature": 120.0, "vibration": 15.0, "current_amp": 26.0, "load_pct": 98.0})
    flagged_small = detect_anomalies(small)
    assert flagged_small[-1]["is_anomaly"] is True
    assert flagged_small[-1]["anomaly_score"] > 0.5

    # >= 10 readings -> IsolationForest(n_estimators=150) + average_anomaly_score
    normal = [
        {"temperature": 56.0 + (i % 3) * 0.2, "vibration": 2.6, "current_amp": 9.0, "load_pct": 58.0}
        for i in range(20)
    ]
    normal.append({"temperature": 105.0, "vibration": 14.0, "current_amp": 22.0, "load_pct": 95.0})
    summary = latest_anomaly_summary(detect_anomalies(normal))
    assert summary["anomaly_count"] >= 1
    assert 0.0 <= summary["average_anomaly_score"] <= 1.0
    assert summary["latest_is_anomaly"] is True


def test_deterioration_analysis_slope_and_r2():
    t0 = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=10)
    readings = [
        {
            "timestamp": t0 + timedelta(hours=h),
            "temperature": 60.0 + 0.5 * h,
            "vibration": 3.0 + 0.2 * h,
            "current_amp": 10.0 + 0.1 * h,
            "load_pct": 65.0,
        }
        for h in range(10)
    ]
    health_series = [95.0 - 2.0 * h for h in range(10)]
    res = analyze_deterioration(readings, health_series)
    assert abs(res["vibration_slope_per_hour"] - 0.2) < 1e-3
    assert abs(res["health_slope_per_hour"] - (-2.0)) < 1e-3
    assert res["trend_r2"] > 0.99
    assert res["deterioration_label"] in ("Gradual deterioration", "Rapid deterioration")


def test_health_score_curve_weights_and_thresholds():
    # Exact curve: 100 at baseline, 30 at configured limit, <30 beyond limit
    assert _channel_score(60.0, 60.0, 90.0) == 100.0
    assert abs(_channel_score(90.0, 60.0, 90.0) - 30.0) < 1e-6
    assert 0.0 <= _channel_score(100.0, 60.0, 90.0) < 30.0

    healthy = [{"temperature": 55.0, "vibration": 2.5, "current_amp": 9.0, "load_pct": 60.0, "is_anomaly": False, "anomaly_score": 0.1}] * 5
    h_res = calculate_health_score(healthy)
    assert h_res["health_score"] >= 90.0
    assert h_res["status"] == "Excellent"

    # Custom tighter limit reduces health score
    elevated = [{"temperature": 82.0, "vibration": 6.5, "current_amp": 14.0, "load_pct": 85.0, "is_anomaly": True, "anomaly_score": 0.9}] * 5
    default_h = calculate_health_score(elevated)["health_score"]
    tight_h = calculate_health_score(elevated, thresholds={"temperature_limit": 80.0, "vibration_limit": 6.0, "current_limit": 14.0, "load_limit": 85.0})["health_score"]
    assert tight_h < default_h


def test_rul_estimator_range_widens_when_r2_drops():
    stable = estimate_critical_time(95.0, 0.0, 45.0, data_points=25, trend_r2=0.9)
    assert stable["estimated_critical_time_hours"] is None

    high_r2 = estimate_critical_time(70.0, -0.5, 45.0, data_points=30, trend_r2=0.95)
    low_r2 = estimate_critical_time(70.0, -0.5, 45.0, data_points=30, trend_r2=0.20)
    assert abs(high_r2["estimated_critical_time_hours"] - 50.0) < 0.2
    high_width = high_r2["range_high_hours"] - high_r2["range_low_hours"]
    low_width = low_r2["range_high_hours"] - low_r2["range_low_hours"]
    assert low_width > high_width
    assert low_r2["confidence"] < high_r2["confidence"]


def test_last_safe_moment_consistency():
    none_res = calculate_last_safe_moment(None, None, None, 90.0, "LOW")
    assert none_res["intervention_start"] is None

    for risk_level in ("LOW", "MEDIUM", "HIGH", "CRITICAL"):
        lsm = calculate_last_safe_moment(40.0, 32.0, 48.0, 84.0, risk_level)
        assert 0.0 <= lsm["intervention_start"] < lsm["intervention_end"] <= 40.0

    # Higher risk pulls window earlier than lower risk for same critical time
    low_w = calculate_last_safe_moment(50.0, 45.0, 55.0, 85.0, "LOW")
    high_w = calculate_last_safe_moment(50.0, 45.0, 55.0, 85.0, "HIGH")
    assert high_w["intervention_start"] < low_w["intervention_start"]


def test_cost_and_risk_and_recommendation():
    cost = estimate_cost_of_waiting("HIGH", {"routine_maintenance_cost": 7000, "delayed_maintenance_cost": 55000})
    assert cost["act_now"]["maintenance_cost"] == 7000
    assert cost["act_now"]["maintenance_cost"] < cost["wait"]["maintenance_cost"] < cost["failure"]["total_impact"]

    assert calculate_risk(98.0, 0.05, 0.1, 0.0, 0, None)["risk_level"] == "LOW"
    assert calculate_risk(70.0, 0.15, 0.3, 0.2, 2, 80.0)["risk_level"] == "MEDIUM"
    assert calculate_risk(58.0, 0.25, 0.45, 0.5, 3, 30.0)["risk_level"] == "HIGH"
    assert calculate_risk(30.0, 0.5, 0.8, 1.2, 6, 8.0)["risk_level"] == "CRITICAL"

    rec_load = recommend_action("HIGH", "Motor", 10.0, 16.0, health_score=55.0, load_pct=88.0, critical_time_hours=20.0)
    assert rec_load["recommended_action"] == "Reduce load"
    rec_shut = recommend_action("CRITICAL", "Compressor", 0.0, 0.0, health_score=25.0, load_pct=80.0, critical_time_hours=0.0)
    assert rec_shut["recommended_action"] == "Immediate shutdown"
