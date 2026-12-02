"""Display formatters (docs/DESIGN_EJS.md §8). The renderer shows these strings as-is."""

from datetime import date

MINUS = "−"  # true minus sign, never a hyphen


def _signed(x: float, decimals: int) -> str:
    """'+1.34' / '−1.34'; a value that rounds to zero gets no sign."""
    body = f"{abs(x):,.{decimals}f}"
    if round(x, decimals) == 0:
        return body
    return ("+" if x > 0 else MINUS) + body


def _unsigned(x: float, decimals: int) -> str:
    body = f"{abs(x):,.{decimals}f}"
    return (MINUS if x < 0 and round(x, decimals) != 0 else "") + body


def pct_level(x: float) -> str:
    """Rates, yields, % levels: '4.27%'."""
    return f"{_unsigned(x, 2)}%"


def bp(x_bp: float) -> str:
    """Change in rates/yields, already in basis points: '+18bp'."""
    return f"{_signed(x_bp, 0)}bp"


def pp(x: float) -> str:
    """Change in % metrics (CPI YoY, margins): '−0.12 pp'."""
    return f"{_signed(x, 2)} pp"


def pct_change(x: float) -> str:
    """Price/index change: '+1.34%'."""
    return f"{_signed(x, 2)}%"


def index_level(x: float) -> str:
    """Index levels and prices: '5,123.40'."""
    return _unsigned(x, 2)


def fx(x: float) -> str:
    return _unsigned(x, 4)


def compact(x: float, prefix: str = "") -> str:
    """Large amounts: '$1.3T', '€212.6B', '48.2M'."""
    for div, suffix in ((1e12, "T"), (1e9, "B"), (1e6, "M"), (1e3, "K")):
        if abs(x) >= div:
            return f"{MINUS if x < 0 else ''}{prefix}{abs(x) / div:.1f}{suffix}"
    return f"{MINUS if x < 0 else ''}{prefix}{abs(x):.1f}"


CURRENCY_SYMBOLS = {"USD": "$", "EUR": "€", "GBP": "£", "JPY": "¥"}


def _symbol(currency: str) -> str:
    return CURRENCY_SYMBOLS.get(currency, f"{currency} ")


def money(x: float, currency: str) -> str:
    """Company amounts: '$245.1B', '€34.2B', '−$1.2B', 'CHF 3.4B'."""
    return compact(x, _symbol(currency))


def price(x: float, currency: str) -> str:
    """Per-share amounts: '$13.60', '€398.40'."""
    return f"{MINUS if x < 0 else ''}{_symbol(currency)}{abs(x):,.2f}"


def multiple(x: float) -> str:
    """Ratios such as leverage or coverage: '1.2×', '−0.4×'."""
    return f"{_unsigned(x, 1)}×"


def zscore(x: float) -> str:
    return f"{_signed(x, 2)}σ"


def card_date(d: date) -> str:
    """'14 Nov 2026'."""
    return f"{d.day} {d.strftime('%b %Y')}"


def provenance(provider: str, series_id: str, as_of: date) -> str:
    """'DBnomics · ECB/ICP/M.U2.N.000000.3.ANR · as of 2026-11-14'."""
    return f"{provider} · {series_id} · as of {as_of.isoformat()}"
