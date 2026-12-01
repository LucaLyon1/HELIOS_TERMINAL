"""yfinance provider (daily closes)."""

import yfinance as yf

from app.providers.types import FetchResult, ProviderError, clean


def fetch(ticker: str, period: str = "10y") -> FetchResult:
    try:
        hist = yf.Ticker(ticker).history(period=period)
    except Exception as exc:  # yfinance raises a variety of network/parse errors
        raise ProviderError(f"yfinance {ticker}: {type(exc).__name__}: {exc}") from exc
    if hist.empty or "Close" not in hist:
        raise ProviderError(f"yfinance {ticker}: empty history")
    close = hist["Close"]
    # Daily bars are stamped at local midnight; keep the exchange-local date.
    close.index = close.index.tz_localize(None).normalize()
    return FetchResult("yfinance", ticker, clean(close, ticker))
