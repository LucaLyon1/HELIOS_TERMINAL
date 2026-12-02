"""Canonical annual line items shared by every statement source (design §4).

Each item maps to source fields by ordered alternatives. An alternative is a sum
of terms; it applies when all its required terms are present. Values are absolute
units in the reporting currency; capex is a positive outflow.
"""

from dataclasses import dataclass
from datetime import date
from typing import Literal

from pydantic import BaseModel

StatementKind = Literal["income", "balance", "cashflow"]
Unit = Literal["money", "per_share", "shares"]


@dataclass(frozen=True)
class Item:
    key: str
    label: str
    statement: StatementKind
    level: int  # display indent (0 = top)
    subtotal: bool = False
    unit: Unit = "money"
    optional: bool = False  # absent means zero (not a data gap), e.g. no short-term investments


ITEMS: tuple[Item, ...] = (
    Item("revenue", "Revenue", "income", 0),
    Item("operating_income", "Operating income", "income", 0, subtotal=True),
    Item("interest_expense", "Interest expense", "income", 1, optional=True),
    Item("pretax_income", "Pretax income", "income", 0, subtotal=True),
    Item("income_tax", "Income tax", "income", 1),
    Item("net_income", "Net income", "income", 0, subtotal=True),
    Item("diluted_shares", "Diluted shares (weighted)", "income", 1, unit="shares"),
    Item("diluted_eps", "Diluted EPS", "income", 0, unit="per_share"),
    Item("cash", "Cash and equivalents", "balance", 1),
    Item("short_term_investments", "Short-term investments", "balance", 1, optional=True),
    Item("total_assets", "Total assets", "balance", 0, subtotal=True),
    Item("total_debt", "Total debt (excl. leases)", "balance", 0),
    Item("total_equity", "Shareholders' equity", "balance", 0, subtotal=True),
    Item("operating_cash_flow", "Operating cash flow", "cashflow", 0, subtotal=True),
    Item("d_and_a", "Depreciation & amortization", "cashflow", 1),
    Item("capex", "Capital expenditure", "cashflow", 1),
    Item("free_cash_flow", "Free cash flow", "cashflow", 0, subtotal=True),
)
BY_KEY = {i.key: i for i in ITEMS}


@dataclass(frozen=True)
class Term:
    name: str
    required: bool = True
    sign: int = 1  # -1 flips a source's sign convention (yfinance capex is negative)


Alternative = tuple[Term, ...]


def _one(*names: str, sign: int = 1) -> tuple[Alternative, ...]:
    """Each name alone, in preference order."""
    return tuple((Term(n, sign=sign),) for n in names)


# us-gaap concepts (SEC company facts).
SEC_MAP: dict[str, tuple[Alternative, ...]] = {
    "revenue": _one(
        # Total revenues first: contract revenue can exclude e.g. WMT's membership income.
        "Revenues", "RegulatedAndUnregulatedOperatingRevenue",  # the latter: utilities (NEE)
        "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet",
        "RevenueFromContractWithCustomerIncludingAssessedTax",
    ),
    "operating_income": _one("OperatingIncomeLoss"),
    "interest_expense": _one(
        "InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt", "InterestAndDebtExpense",
    ),
    "pretax_income": _one(
        "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
        "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
    ),
    "income_tax": _one("IncomeTaxExpenseBenefit"),
    "net_income": _one("NetIncomeLoss", "NetIncomeLossAvailableToCommonStockholdersBasic", "ProfitLoss"),
    "diluted_shares": _one(
        "WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfShareOutstandingBasicAndDiluted",
        "WeightedAverageNumberOfSharesOutstandingBasic",  # e.g. XOM tags basic only (noted)
    ),
    "diluted_eps": _one("EarningsPerShareDiluted"),
    "cash": _one(
        "CashAndCashEquivalentsAtCarryingValue",
        "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",  # PG, GE, INTC (noted)
        "CashAndDueFromBanks",  # banks
    ),
    "short_term_investments": _one(
        "ShortTermInvestments", "MarketableSecuritiesCurrent", "AvailableForSaleSecuritiesDebtSecuritiesCurrent",
    ),
    "total_assets": _one("Assets"),
    "total_debt": (
        # Long-term debt incl. its current portion, plus short-term borrowings.
        (Term("LongTermDebt"), Term("CommercialPaper", False), Term("ShortTermBorrowings", False)),
        (Term("LongTermDebtNoncurrent"), Term("LongTermDebtCurrent", False),
         Term("CommercialPaper", False), Term("ShortTermBorrowings", False)),
        # Filers that only tag debt together with finance leases (e.g. KO from FY2024, XOM).
        (Term("LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities"),
         Term("CommercialPaper", False), Term("OtherShortTermBorrowings", False), Term("ShortTermBorrowings", False)),
        (Term("LongTermDebtAndCapitalLeaseObligations"), Term("DebtCurrent")),
        (Term("LongTermDebtAndCapitalLeaseObligations"), Term("LongTermDebtAndCapitalLeaseObligationsCurrent", False),
         Term("CommercialPaper", False), Term("OtherShortTermBorrowings", False), Term("ShortTermBorrowings", False)),
    ),
    "total_equity": _one("StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"),
    "operating_cash_flow": _one(
        "NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
    ),
    "d_and_a": (
        *_one("DepreciationDepletionAndAmortization", "DepreciationAmortizationAndAccretionNet",
              "DepreciationAndAmortization"),
        (Term("Depreciation"), Term("AmortizationOfIntangibleAssets", False)),  # e.g. MSFT
    ),
    "capex": _one(
        "PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets",
    ),
}

# yfinance annual statement row labels.
YF_MAP: dict[str, tuple[Alternative, ...]] = {
    "revenue": _one("Total Revenue"),
    "operating_income": _one("Operating Income"),
    "interest_expense": _one("Interest Expense", "Interest Expense Non Operating"),
    "pretax_income": _one("Pretax Income"),
    "income_tax": _one("Tax Provision"),
    "net_income": _one("Net Income Common Stockholders", "Net Income"),
    # Yahoo often omits the diluted rows; period-end ordinary shares stand in (noted).
    "diluted_shares": _one("Diluted Average Shares", "Ordinary Shares Number"),
    "diluted_eps": _one("Diluted EPS"),
    "cash": _one("Cash And Cash Equivalents"),
    "short_term_investments": _one("Other Short Term Investments"),
    "total_assets": _one("Total Assets"),
    "total_debt": (
        # "Total Debt" includes lease obligations; rebuild it without them.
        (Term("Long Term Debt"), Term("Current Debt", False)),
        (Term("Total Debt"), Term("Capital Lease Obligations", sign=-1)),
        (Term("Total Debt"),),  # no lease breakdown (e.g. NESN.SW): lease-inclusive, noted
    ),
    "total_equity": _one("Stockholders Equity"),
    "operating_cash_flow": _one("Operating Cash Flow"),
    "d_and_a": _one("Depreciation And Amortization", "Reconciled Depreciation"),
    "capex": _one("Capital Expenditure", sign=-1),
    "free_cash_flow": _one("Free Cash Flow"),
}

# Source fields that only approximate their canonical item: field → note shown with the data.
_LEASES_NOTE = "total debt includes lease obligations (no separate debt figure reported)"
APPROXIMATIONS = {
    "Ordinary Shares Number": "diluted shares approximated by period-end ordinary shares",
    "WeightedAverageNumberOfSharesOutstandingBasic": "diluted shares approximated by basic weighted shares",
    "ProfitLoss": "net income includes minority interests (no attributable figure reported)",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents": "cash includes restricted cash",
    "Total Debt": _LEASES_NOTE,
    "LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities": _LEASES_NOTE,
    "LongTermDebtAndCapitalLeaseObligations": _LEASES_NOTE,
}


def approximation_notes(used: str, notes: list[str]) -> None:
    """Append the note for each approximating field in `used` ("A + B"), once."""
    for name in used.split(" + "):
        note = APPROXIMATIONS.get(name)
        if note and note not in notes:
            notes.append(note)

OPERATING_INCOME_NOTE = "operating income approximated by pretax income + interest expense (includes non-operating items)"

# Items computed when no source value exists (normalize()).
DERIVED = {"free_cash_flow", "diluted_eps"}


def resolve(alternatives: tuple[Alternative, ...], fields: dict[str, float]) -> tuple[float, str] | None:
    """First applicable alternative → (summed value, source names used)."""
    for alt in alternatives:
        if not all(t.name in fields for t in alt if t.required):
            continue
        used = [t for t in alt if t.name in fields]
        return sum(t.sign * fields[t.name] for t in used), " + ".join(t.name for t in used)
    return None


class FiscalPeriod(BaseModel):
    fiscal_year: int
    end: date
    values: dict[str, float]


class CompanyData(BaseModel):
    """Normalized annual fundamentals for one company (the cached unit)."""

    ticker: str
    name: str
    source: Literal["SEC EDGAR", "yfinance"]
    currency: str
    periods: list[FiscalPeriod]  # oldest → newest, annual only
    filing: str  # provenance detail, e.g. "MSFT 10-K FY2026" / "SAP.DE annual statements"
    financial_sector: bool = False
    notes: list[str] = []


def normalize(values: dict[str, float]) -> tuple[dict[str, float], list[str]]:
    """Fill derived items; returns (values, notes about what was derived)."""
    out, notes = dict(values), []
    if "free_cash_flow" not in out and {"operating_cash_flow", "capex"} <= out.keys():
        out["free_cash_flow"] = out["operating_cash_flow"] - out["capex"]
    if "diluted_eps" not in out and {"net_income", "diluted_shares"} <= out.keys() and out["diluted_shares"]:
        out["diluted_eps"] = out["net_income"] / out["diluted_shares"]
        notes.append("diluted EPS computed as net income / diluted shares")
    if "operating_income" not in out and "pretax_income" in out:
        # Some filers (e.g. oil majors like XOM) report no operating income line.
        out["operating_income"] = out["pretax_income"] + abs(out.get("interest_expense", 0.0))
        notes.append(OPERATING_INCOME_NOTE)
    return out, notes
