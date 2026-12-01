import duckdb
import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def data_dir(tmp_path, monkeypatch):
    monkeypatch.setenv("TERMINAL_DATA_DIR", str(tmp_path))
    return tmp_path


def test_health_ok_and_writes_duckdb(data_dir):
    res = TestClient(app).get("/health")

    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["duckdb"]["ok"] is True

    db_file = data_dir / "terminal.db"
    assert body["duckdb"]["path"] == str(db_file)
    with duckdb.connect(str(db_file), read_only=True) as con:
        assert con.execute("SELECT count(*) FROM _healthcheck").fetchone() == (1,)


def test_health_503_when_duckdb_unwritable(tmp_path, monkeypatch):
    # A regular file where the data directory should be makes mkdir fail.
    blocker = tmp_path / "not_a_dir"
    blocker.write_text("x")
    monkeypatch.setenv("TERMINAL_DATA_DIR", str(blocker))

    res = TestClient(app).get("/health")

    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "error"
    assert body["duckdb"]["ok"] is False
    assert body["duckdb"]["error"]


def test_mcp_http_endpoint_mounted():
    assert any(getattr(r, "path", "").startswith("/mcp") for r in app.routes)
