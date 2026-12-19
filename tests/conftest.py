import os
import sys
from pathlib import Path
import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


@pytest.fixture(scope="session")
def test_db_path(tmp_path_factory):
    db_file = tmp_path_factory.mktemp("data") / "test_lsm.db"
    os.environ["DATABASE_URL"] = f"sqlite:///{db_file}"
    os.environ["SECRET_KEY"] = "test-secret-key-for-pytest"
    return db_file


@pytest.fixture(scope="session")
def client(test_db_path):
    from fastapi.testclient import TestClient
    import seed as seed_mod
    from main import app

    seed_mod.seed()
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def auth_headers(client):
    resp = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "admin123"},
    )
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
