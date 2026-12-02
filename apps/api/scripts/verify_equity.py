"""Live check of the equity canonical mapping (openspec add-equity-fundamentals-api, task 2.4).

For each ticker: source, fiscal years, missing canonical items and notes. For SEC
companies, cross-checks the latest year's revenue, net income and operating cash
flow against edgartools' own aligned getters (fails beyond 0.5 %). Writes
scripts/verified_equity.json.

Usage (from apps/api):  uv run python scripts/verify_equity.py [TICKER ...]
Exit code 0 only when every ticker resolved and every cross-check passed.
"""

import json
import sys
from datetime import UTC, datetime
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API_DIR))
sys.stdout.reconfigure(encoding="utf-8")  # Windows consoles default to cp1252

import app.core.config  # noqa: E402,F401  (loads <repo>/.env)
from app.modules.equity import store  # noqa: E402
from app.providers import sec_edgar  # noqa: E402

TICKERS = [
    # US (SEC): tech, retail, pharma, energy, industrials, utilities, telecom, media, a bank
    "MSFT", "AAPL", "NVDA", "AMZN", "GOOGL", "KO", "PG", "WMT", "HD", "JNJ", "PFE", "UNH",
    "XOM", "CAT", "GE", "BA", "NEE", "T", "DIS", "INTC", "JPM",
    # Europe (yfinance): EUR, CHF, GBP, DKK reporters
    "MC.PA", "SAP.DE", "AIR.PA", "ASML.AS", "SIE.DE", "TTE.PA", "NESN.SW", "ULVR.L", "NOVO-B.CO",
]
TOLERANCE = 0.005
OUTPUT = API_DIR / "scripts" / "verified_equity.json"
CROSS_CHECKS = (
    ("revenue", "get_revenue"),
    ("net_income", "get_net_income"),
    ("operating_cash_flow", "get_operating_cash_flow"),
)


def cross_check(ticker: str, latest: dict[str, float]) -> list[dict]:
    from edgar import Company

    fin = Company(ticker).get_financials()
    results = []
    for key, getter in CROSS_CHECKS:
        theirs, ours = getattr(fin, getter)(), latest.get(key)
        if theirs is None or ours is None:
            results.append({"item": key, "ours": ours, "edgartools": theirs, "ok": False, "why": "missing"})
            continue
        diff = abs(ours - float(theirs)) / abs(float(theirs)) if theirs else float("inf")
        results.append({"item": key, "ours": ours, "edgartools": float(theirs),
                        "diff": round(diff, 6), "ok": diff <= TOLERANCE})
    return results


def main() -> int:
    tickers = sys.argv[1:] or TICKERS
    sec = sec_edgar.configured()
    print(f"EDGAR_IDENTITY: {'set' if sec else 'NOT SET (US tickers use yfinance; cross-check skipped)'}\n")
    out, failures = {}, 0
    for t in tickers:
        try:
            data = store.fetch_company(t)
        except Exception as exc:  # report every failure, keep going
            failures += 1
            out[t] = {"status": "error", "error": f"{type(exc).__name__}: {exc}"}
            print(f"  FAIL  {t:8} {type(exc).__name__}: {exc}")
            continue
        comp = store.completeness(data)
        years = [p.fiscal_year for p in data.periods]
        entry = {"status": "ok", "source": data.source, "currency": data.currency,
                 "fiscal_years": years, "period_end": data.periods[-1].end.isoformat(),
                 "missing": comp.missing, "notes": comp.notes}
        line = f"  OK    {t:8} {data.source:9} {data.currency} FY{years[0]}–FY{years[-1]} ({len(years)})"
        if data.source == "SEC EDGAR":
            checks = cross_check(t, data.periods[-1].values)
            entry["cross_check"] = checks
            bad = [c["item"] for c in checks if not c["ok"]]
            if bad:
                failures += 1
                line = line.replace("  OK  ", "  FAIL", 1) + f"  cross-check failed: {', '.join(bad)}"
            else:
                line += "  cross-check ok"
        print(line)
        for note in comp.notes:
            print(f"          · {note}")
        out[t] = entry

    OUTPUT.write_text(json.dumps({"generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
                                  "edgar_identity": sec, "tickers": out}, indent=2, default=str),
                      encoding="utf-8")
    print(f"\n{len(tickers) - failures} ok · {failures} failed  →  {OUTPUT.relative_to(API_DIR)}")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
