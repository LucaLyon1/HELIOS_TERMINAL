"""Day-1 smoke test for the macro series registry (docs/MACRO_SERIES_EJS.txt §5).

For every indicator, tries its sources in order, fetches the last 12 observations,
asserts they are non-empty, dated and finite, and writes the outcome to
scripts/verified_series.json (used to lock app/modules/macro/registry.py).

Usage (from apps/api):  uv run python scripts/verify_series.py
Exit code 0 only when every indicator resolved to a working source.
"""

import json
import math
import os
import sys
from datetime import UTC, datetime
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))
sys.stdout.reconfigure(encoding="utf-8")  # Windows consoles default to cp1252

import pandas as pd  # noqa: E402

import app.core.config  # noqa: E402,F401  (loads <repo>/.env)
from app import providers  # noqa: E402
from app.modules.macro.registry import SERIES, Source  # noqa: E402
from app.providers import dbnomics  # noqa: E402

N_OBS = 12
OUTPUT = API_DIR / "scripts" / "verified_series.json"
MAX_AGE_DAYS = {"D": 10, "M": 100, "Q": 200}  # older last obs → warning, not failure


def check(source: Source) -> dict:
    attempt: dict = {"provider": source.provider, "series_id": source.series_id}
    if source.provider == "dbnomics" and dbnomics.is_down():
        return {**attempt, "status": "unreachable", "detail": "DBnomics API not responding"}
    try:
        result = providers.fetch(source.provider, source.series_id)
    except providers.ProviderError as exc:
        status = "unreachable" if "circuit open" in str(exc) else "error"
        return {**attempt, "status": status, "detail": str(exc)}

    tail = result.data.tail(N_OBS)
    problems = []
    if tail.empty:
        problems.append("no observations")
    if not isinstance(tail.index, pd.DatetimeIndex) or not tail.index.is_monotonic_increasing:
        problems.append("dates not a sorted DatetimeIndex")
    if not all(math.isfinite(v) for v in tail.to_numpy()):
        problems.append("non-finite values")
    if problems:
        return {**attempt, "status": "invalid", "detail": "; ".join(problems)}

    last_date = tail.index[-1]
    age_days = (pd.Timestamp.now().normalize() - last_date).days
    return {
        **attempt,
        "status": "ok",
        "answered_by": f"{result.provider} · {result.series_id}",
        "frequency": source.frequency,
        "n_obs_total": int(result.data.size),
        "last": [last_date.date().isoformat(), float(tail.iloc[-1])],
        "last_12": [[d.date().isoformat(), float(v)] for d, v in tail.items()],
        "stale_warning": age_days > MAX_AGE_DAYS[source.frequency],
        "age_days": age_days,
    }


def main() -> int:
    dbnomics_up = dbnomics.probe()
    print(f"DBnomics API: {'reachable' if dbnomics_up else 'UNREACHABLE (DBnomics sources skipped)'}")
    print(f"FRED_API_KEY: {'set' if os.environ.get('FRED_API_KEY') else 'not set (no-key fallbacks)'}\n")

    report: dict = {}
    for spec in SERIES:
        attempts = []
        resolved = None
        for source in spec.sources:
            attempt = check(source)
            attempts.append(attempt)
            if attempt["status"] == "ok":
                resolved = attempt
                break
        report[spec.key] = {"label": spec.label, "resolved": resolved, "attempts": attempts}

        if resolved:
            flag = " (STALE?)" if resolved["stale_warning"] else ""
            d, v = resolved["last"]
            print(f"  OK    {spec.key:<18} {resolved['answered_by']:<58} {d}  {v:>12.4f}{flag}")
        else:
            worst = "UNREACH" if all(a["status"] == "unreachable" for a in attempts) else "FAIL"
            detail = attempts[-1]["detail"][:90]
            print(f"  {worst:<5} {spec.key:<18} {detail}")

    OUTPUT.write_text(
        json.dumps(
            {
                "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
                "dbnomics_reachable": dbnomics_up,
                "fred_api_key": bool(os.environ.get("FRED_API_KEY")),
                "series": report,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    n_ok = sum(1 for r in report.values() if r["resolved"])
    n_unreach = sum(
        1 for r in report.values()
        if not r["resolved"] and all(a["status"] == "unreachable" for a in r["attempts"])
    )
    n_fail = len(report) - n_ok - n_unreach
    print(f"\n{n_ok} ok · {n_unreach} unreachable · {n_fail} failed  →  {OUTPUT.relative_to(API_DIR)}")
    return 0 if n_ok == len(report) else 1


if __name__ == "__main__":
    sys.exit(main())
