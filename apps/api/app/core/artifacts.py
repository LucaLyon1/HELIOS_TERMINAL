"""DataArtifact registry (Prepared Data Handle pattern, CLAUDE rule 4).

The LLM and the layout router only ever see an ArtifactSummary (id + summary
stats + provenance). The renderer fetches the full arrays via
GET /api/artifacts/{artifact_id}.
"""

import hashlib
import json
from typing import Any, Literal

from pydantic import BaseModel

from app.core.db import connect, ensure_schema, write_lock

ArtifactKind = Literal["timeseries", "yield_curve", "kpi", "table", "regime", "statement", "health", "dcf"]

_SCHEMA = """
CREATE TABLE IF NOT EXISTS artifacts (
    artifact_id VARCHAR PRIMARY KEY, created_at TIMESTAMP DEFAULT now(), body VARCHAR
)
"""


class Provenance(BaseModel):
    provider: str
    series_id: str
    as_of: str  # ISO date of the last observation used
    stale: bool = False
    text: str  # "{Provider} · {series_id} · as of {ISO date}"


class ArtifactSummary(BaseModel):
    artifact_id: str
    kind: ArtifactKind
    title: str
    summary_stats: dict[str, Any]
    provenance: list[Provenance]


class Artifact(ArtifactSummary):
    data: dict[str, Any]


def register(
    kind: ArtifactKind,
    title: str,
    summary_stats: dict[str, Any],
    provenance: list[Provenance],
    data: dict[str, Any],
) -> ArtifactSummary:
    """Store an artifact; the id is content-addressed, so identical data reuses it."""
    digest = hashlib.sha1(
        json.dumps([kind, title, data], sort_keys=True, default=str).encode()
    ).hexdigest()[:12]
    artifact = Artifact(
        artifact_id=f"{kind}_{digest}",
        kind=kind,
        title=title,
        summary_stats=summary_stats,
        provenance=provenance,
        data=data,
    )
    with connect() as con:
        ensure_schema(con, _SCHEMA)
    with write_lock, connect() as con:
        con.execute(
            "INSERT OR REPLACE INTO artifacts (artifact_id, body) VALUES (?, ?)",
            [artifact.artifact_id, artifact.model_dump_json()],
        )
    return ArtifactSummary(**artifact.model_dump(exclude={"data"}))


def get(artifact_id: str) -> Artifact | None:
    with connect() as con:
        ensure_schema(con, _SCHEMA)
        row = con.execute(
            "SELECT body FROM artifacts WHERE artifact_id = ?", [artifact_id]
        ).fetchone()
    return Artifact.model_validate_json(row[0]) if row else None
