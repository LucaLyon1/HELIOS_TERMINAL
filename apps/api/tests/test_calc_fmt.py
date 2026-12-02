import pandas as pd
import pytest

from app.core import fmt
from app.modules.macro import calc

MONTHLY = pd.Series(
    100 * 1.002 ** pd.RangeIndex(60), index=pd.date_range("2020-01-01", periods=60, freq="MS")
)
EXPECTED_ANNUAL = (1.002**12 - 1) * 100  # 2.4266…%


def test_yoy_and_annualized_momentum_of_constant_growth():
    yoy, unit = calc.apply(MONTHLY, "yoy", "index")
    assert unit == "% YoY"
    assert yoy.iloc[-1] == pytest.approx(EXPECTED_ANNUAL)
    ann3m, _ = calc.apply(MONTHLY, "ann3m", "index")
    assert ann3m.iloc[-1] == pytest.approx(EXPECTED_ANNUAL)
    mom, _ = calc.apply(MONTHLY, "mom", "index")
    assert mom.iloc[-1] == pytest.approx(0.2)


def test_ratio_transforms_rejected_for_rates():
    with pytest.raises(calc.TransformError, match="not meaningful"):
        calc.apply(MONTHLY, "yoy", "%")


def test_chg1y_is_bp_for_yields_and_pp_for_pct_metrics():
    rate = pd.Series([4.0, 4.5], index=pd.to_datetime(["2025-06-02", "2026-06-02"]))
    out, unit = calc.apply(rate, "chg1y", "%")
    assert (unit, out.iloc[-1]) == ("bp", pytest.approx(50))
    out, unit = calc.apply(rate, "chg1y", "% YoY")
    assert (unit, out.iloc[-1]) == ("pp", pytest.approx(0.5))


def test_spread_bps_inner_joins_daily_and_monthly_alignment():
    a = pd.Series([4.0, 4.2], index=pd.to_datetime(["2026-01-05", "2026-01-06"]))
    b = pd.Series([2.5, 2.6], index=pd.to_datetime(["2026-01-05", "2026-01-07"]))
    assert calc.spread_bps(a, b, True, True).tolist() == [pytest.approx(150)]
    monthly = calc.spread_bps(a, b, True, False)  # mixed → month-start last values
    assert monthly.tolist() == [pytest.approx(160)]  # 4.2 − 2.6


@pytest.mark.parametrize(
    ("growth", "expected"),
    [([0.5, 0.5, -0.1], "contracting"), ([0.2, 0.3, 0.6], "accelerating"), ([0.6, 0.5, 0.4], "slowing")],
)
def test_growth_signal(growth, expected):
    assert calc.growth_signal(pd.Series(growth)) == expected


@pytest.mark.parametrize(
    ("yoy", "ann3m", "expected"),
    [(3.0, 4.0, "heating"), (3.0, 2.0, "cooling"), (2.2, 2.3, "target"), (3.5, None, "heating"), (1.0, None, "cooling")],
)
def test_inflation_signal(yoy, ann3m, expected):
    assert calc.inflation_signal(yoy, ann3m) == expected


def test_liquidity_signal_and_regime_lookup():
    idx = pd.date_range("2026-01-01", periods=8, freq="MS")
    assert calc.liquidity_signal(pd.Series([4.0] * 4 + [3.5] * 4, index=idx)) == "easing"
    assert calc.liquidity_signal(pd.Series([4.0] * 8, index=idx)) == "neutral"
    assert calc.regime_name("accelerating", "heating") == "Reflation"
    assert calc.regime_name("slowing", "cooling") == "Deflation"


def test_formatters_follow_design_conventions():
    assert fmt.pct_level(4.2711) == "4.27%"
    assert fmt.bp(-3.4) == "−3bp"  # true minus sign
    assert fmt.bp(18) == "+18bp"
    assert fmt.bp(0.3) == "0bp"  # rounds to zero → no sign
    assert fmt.pp(-0.123) == "−0.12 pp"
    assert fmt.pct_change(1.337) == "+1.34%"
    assert fmt.index_level(5123.4) == "5,123.40"
    assert fmt.fx(1.08321) == "1.0832"
    assert fmt.compact(1.3e12, "$") == "$1.3T"
    assert fmt.zscore(1.844) == "+1.84σ"
    assert fmt.card_date(pd.Timestamp("2026-11-14").date()) == "14 Nov 2026"
    assert (
        fmt.provenance("DBnomics", "ECB/ICP/M.U2.N.000000.3.ANR", pd.Timestamp("2026-11-14").date())
        == "DBnomics · ECB/ICP/M.U2.N.000000.3.ANR · as of 2026-11-14"
    )


def test_money_price_multiple():
    assert fmt.money(245.12e9, "USD") == "$245.1B"
    assert fmt.money(34.2e9, "EUR") == "€34.2B"
    assert fmt.money(-1.25e9, "USD") == "−$1.2B"
    assert fmt.money(3.4e9, "CHF") == "CHF 3.4B"
    assert fmt.price(13.6, "USD") == "$13.60"
    assert fmt.price(1398.4, "EUR") == "€1,398.40"
    assert fmt.multiple(1.234) == "1.2×"
    assert fmt.multiple(-0.44) == "−0.4×"
