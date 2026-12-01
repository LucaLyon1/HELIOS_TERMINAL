from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi_mcp import FastApiMCP
from pydantic import BaseModel

import app.core.config  # noqa: F401  (loads <repo>/.env before anything reads os.environ)
from app.core import artifacts
from app.core.cache import SeriesUnavailable, UnknownSeries
from app.core.db import DuckDBCheck, check_duckdb
from app.modules.macro.calc import TransformError
from app.modules.macro.router import router as macro_router

app = FastAPI(title="Research Terminal API", version="0.1.0")
app.include_router(macro_router)


class HealthResponse(BaseModel):
    status: Literal["ok", "error"]
    duckdb: DuckDBCheck


@app.get(
    "/health",
    operation_id="health",
    response_model=HealthResponse,
    responses={503: {"model": HealthResponse}},
)
def health():
    check = check_duckdb()
    body = HealthResponse(status="ok" if check.ok else "error", duckdb=check)
    if not check.ok:
        return JSONResponse(status_code=503, content=body.model_dump())
    return body


@app.get("/api/artifacts/{artifact_id}", operation_id="get_artifact", response_model=artifacts.Artifact)
def get_artifact(artifact_id: str) -> artifacts.Artifact:
    """Full artifact including raw arrays, for the renderer only."""
    artifact = artifacts.get(artifact_id)
    if artifact is None:
        raise HTTPException(status_code=404, detail=f"artifact {artifact_id!r} not found")
    return artifact


@app.exception_handler(UnknownSeries)
def _unknown_series(_: Request, exc: UnknownSeries) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.exception_handler(TransformError)
def _bad_transform(_: Request, exc: TransformError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": str(exc)})


@app.exception_handler(SeriesUnavailable)
def _unavailable(_: Request, exc: SeriesUnavailable) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": f"data source unavailable: {exc}"})


# Mount after all routes are declared so every route is exposed as an MCP tool,
# except those returning raw arrays (Prepared Data Handle rule: arrays never reach an LLM).
FastApiMCP(app, exclude_operations=["get_artifact", "macro_pulse"]).mount_http()
