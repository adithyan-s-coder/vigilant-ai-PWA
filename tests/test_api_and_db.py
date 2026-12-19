from sqlalchemy import text


def test_db_connection_and_seeded_tables(client):
    from database import SessionLocal
    import models

    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        assert db.query(models.User).count() >= 1
        assert db.query(models.Asset).count() == 5
        assert db.query(models.SensorReading).count() >= 5 * 72
    finally:
        db.close()


def test_auth_login_and_guard(client, auth_headers):
    unauth = client.get("/api/dashboard")
    assert unauth.status_code in (401, 403)

    bad = client.post("/api/auth/login", json={"email": "admin@example.com", "password": "wrong"})
    assert bad.status_code == 401

    good = client.get("/api/dashboard", headers=auth_headers)
    assert good.status_code == 200
    data = good.json()
    assert data["summary"]["total_assets"] == 5
    assert data["priority_asset"]["machine_id"] == "C-014"


def test_auth_single_user_policy_password_rules_and_delete(client, auth_headers):
    # 1. Cannot register a second account while admin@example.com exists
    blocked = client.post(
        "/api/auth/register",
        json={"name": "Second User", "email": "second@example.com", "password": "Valid@123"},
    )
    assert blocked.status_code == 409
    assert client.get("/api/auth/registration-status").json()["can_register"] is False

    # 2. Delete the existing account
    deleted = client.delete("/api/settings/user", headers=auth_headers)
    assert deleted.status_code == 200
    assert client.get("/api/auth/registration-status").json()["can_register"] is True
    assert client.get("/api/dashboard", headers=auth_headers).status_code == 401

    # 3. Enforce >= 8 chars and at least one symbol
    short_pw = client.post(
        "/api/auth/register",
        json={"name": "Test User", "email": "newuser@example.com", "password": "Abc@12"},
    )
    assert short_pw.status_code == 400

    no_symbol = client.post(
        "/api/auth/register",
        json={"name": "Test User", "email": "newuser@example.com", "password": "Password12"},
    )
    assert no_symbol.status_code == 400

    # 4. Now registration succeeds with >= 8 chars + symbol
    reg = client.post(
        "/api/auth/register",
        json={"name": "Test User", "email": "NewUser@Example.com", "password": "Password@12"},
    )
    assert reg.status_code == 200
    assert reg.json()["user_email"] == "newuser@example.com"
    new_token = reg.json()["access_token"]
    new_headers = {"Authorization": f"Bearer {new_token}"}

    # 5. Blocked again once the single slot is occupied
    second = client.post(
        "/api/auth/register",
        json={"name": "Another User", "email": "another@example.com", "password": "Another@12"},
    )
    assert second.status_code == 409

    # 6. Login works with newly registered email ID
    login_new = client.post(
        "/api/auth/login",
        json={"email": "newuser@example.com", "password": "Password@12"},
    )
    assert login_new.status_code == 200

    # Restore admin@example.com so subsequent tests using auth_headers keep working
    assert client.delete("/api/settings/user", headers=new_headers).status_code == 200
    restored = client.post(
        "/api/auth/register",
        json={"name": "Demo Admin", "email": "admin@example.com", "password": "admin123!"},
    )
    assert restored.status_code == 200
    auth_headers["Authorization"] = f"Bearer {restored.json()['access_token']}"


def test_csv_validation_and_ingestion(client, auth_headers):
    bad_ext = client.post(
        "/api/data/upload",
        headers=auth_headers,
        files={"file": ("readings.txt", b"timestamp,machine_id", "text/plain")},
    )
    assert bad_ext.status_code == 400

    missing_cols = client.post(
        "/api/data/upload",
        headers=auth_headers,
        files={"file": ("bad.csv", b"timestamp,machine_id\n2026-09-01 08:00,P-102\n", "text/csv")},
    )
    assert missing_cols.status_code == 400

    bad_rows = (
        "timestamp,machine_id,temperature,vibration,current,load,operating_hours\n"
        "2026-09-01 08:00,UNKNOWN-99,55,2.1,8.5,55,100\n"
        "2026-09-01 09:00,P-102,NaN,2.1,8.5,55,101\n"
        "2026-09-01 10:00,P-102,55.5,2.2,8.6,56,4080\n"
    )
    ok = client.post(
        "/api/data/upload",
        headers=auth_headers,
        files={"file": ("mixed.csv", bad_rows.encode("utf-8"), "text/csv")},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["rows_inserted"] == 1
    assert body["rows_skipped"] == 2
    assert len(body["assets_analyzed"]) == 1


def test_simulation_gradual_deterioration_pulls_window_closer(client, auth_headers):
    # Pick H-008 (MEDIUM risk with an existing intervention window) and run Gradual Deterioration
    sim = client.post(
        "/api/simulation/run",
        headers=auth_headers,
        json={
            "machine_id": "H-008",
            "scenario": "Gradual Deterioration",
            "duration_hours": 36,
            "severity": "high",
        },
    )
    assert sim.status_code == 200
    res = sim.json()
    before = res["before"]
    after = res["after"]
    assert after["health"]["health_score"] < before["health"]["health_score"]
    assert after["last_safe_moment"]["intervention_start"] is not None
    assert after["last_safe_moment"]["intervention_start"] < before["last_safe_moment"]["intervention_start"]


def test_maintenance_alerts_and_settings_crud(client, auth_headers):
    created = client.post(
        "/api/maintenance",
        headers=auth_headers,
        json={"machine_id": "MTR-024", "maintenance_type": "Bearing inspection", "cost": 5500, "downtime_hours": 2, "status": "Scheduled"},
    )
    assert created.status_code == 200
    mid = created.json()["id"]

    patched = client.patch(f"/api/maintenance/{mid}", headers=auth_headers, json={"status": "Completed"})
    assert patched.status_code == 200

    alerts = client.get("/api/alerts", headers=auth_headers).json()
    assert len(alerts) >= 1
    assert client.patch(f"/api/alerts/{alerts[0]['id']}/read", headers=auth_headers).status_code == 200

    th = client.patch("/api/settings/thresholds/MTR-024", headers=auth_headers, json={"temperature_limit": 86})
    assert th.status_code == 200 and th.json()["temperature_limit"] == 86


def test_critical_email_alert_dispatch(monkeypatch):
    from notifications import send_critical_email_alert

    monkeypatch.delenv("SMTP_HOST", raising=False)
    assert send_critical_email_alert("op@example.com", "Op", "Compressor", "C-014", 12.0, "0-0h", "Immediate shutdown") is False

    sent = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=5):
            self.host = host
            self.port = port
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def starttls(self):
            pass
        def login(self, u, p):
            pass
        def send_message(self, msg):
            sent.append(msg)

    monkeypatch.setenv("SMTP_HOST", "smtp.example.local")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USER", "alerts@example.local")
    monkeypatch.setenv("SMTP_PASSWORD", "secret")
    monkeypatch.setattr("smtplib.SMTP", FakeSMTP)

    ok = send_critical_email_alert("op@example.com", "Op", "Compressor", "C-014", 12.0, "0-0h", "Immediate shutdown")
    assert ok is True
    assert len(sent) == 1
    assert sent[0]["To"] == "op@example.com"
    assert "CRITICAL ALERT" in sent[0]["Subject"]
