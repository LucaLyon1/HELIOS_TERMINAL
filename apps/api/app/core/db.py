"""DuckDB location and the read/write probe used by GET /health."""

import os
import threading
import uuid
from pathlib import Path

import duckdb
from pydantic import BaseModel

from app.core.config import REPO_ROOT


def db_path() -> Path:
    data_dir = Path(os.environ.get("TERMINAL_DATA_DIR", REPO_ROOT / "data"))
    return data_dir / "terminal.db"


# DuckDB rejects concurrent catalog changes / conflicting writes across connections
# (e.g. parallel pulse fetches on a cold start). Writes are rare, so serialise them;
# reads stay concurrent.
write_lock = threading.Lock()
_schema_done: set[tuple[str, str]] = set()


def connect() -> duckdb.DuckDBPyConnection:
    """New connection to data/terminal.db (DuckDB shares one instance per process)."""
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    return duckdb.connect(str(path))


def ensure_schema(con: duckdb.DuckDBPyConnection, ddl: str) -> None:
    """Run `ddl` once per database file per process."""
    key = (str(db_path()), ddl)
    if key in _schema_done:
        return
    with write_lock:
        if key not in _schema_done:
            con.execute(ddl)
            _schema_done.add(key)


class DuckDBCheck(BaseModel):
    ok: bool
    path: str
    error: str | None = None


def check_duckdb() -> DuckDBCheck:
    """Write a random token to data/terminal.db and read it back."""
    path = db_path()
    token = uuid.uuid4().hex
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with write_lock, duckdb.connect(str(path)) as con:
            con.execute(
                "CREATE OR REPLACE TABLE _healthcheck AS "
                "SELECT ? AS token, now() AS checked_at",
                [token],
            )
            row = con.execute("SELECT token FROM _healthcheck").fetchone()
    except Exception as exc:  # any IO/lock/DuckDB failure must surface in /health
        return DuckDBCheck(ok=False, path=str(path), error=f"{type(exc).__name__}: {exc}")

    if row is None or row[0] != token:
        return DuckDBCheck(ok=False, path=str(path), error="read-back mismatch")
    return DuckDBCheck(ok=True, path=str(path))
