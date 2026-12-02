import { defineRegistry } from '@json-render/react'

import { catalog } from 'shared/catalogSchema'
import { AnalystNoteCard } from './components/analyst-note-card'
import { CompanyHealthScorecard } from './components/company-health-scorecard'
import { DataTableCard } from './components/data-table-card'
import { DCFMatrixCard } from './components/dcf-matrix-card'
import { FinancialStatementTable } from './components/financial-statement-table'
import { KpiStatCard } from './components/kpi-stat-card'
import { MacroRegimeMatrixCard } from './components/macro-regime-matrix-card'
import { SectionHeader } from './components/section-header'
import { TimeSeriesChartCard } from './components/time-series-chart-card'
import { YieldCurveCard } from './components/yield-curve-card'

/**
 * Card bodies only. The canvas layer (components/canvas) wraps each card in the
 * shared chrome (type tag, pin/close, provenance footer) and lays out CanvasGrid.
 */
export const { registry } = defineRegistry(catalog, {
  components: {
    CanvasGrid: ({ children }) => <>{children}</>,
    SectionHeader,
    KpiStatCard,
    TimeSeriesChartCard,
    YieldCurveCard,
    MacroRegimeMatrixCard,
    DataTableCard,
    FinancialStatementTable,
    CompanyHealthScorecard,
    DCFMatrixCard,
    AnalystNoteCard,
  },
})

/** DESIGN §6.3 type tags. */
export const TYPE_TAG: Record<string, string> = {
  KpiStatCard: 'KPI',
  TimeSeriesChartCard: 'TS',
  YieldCurveCard: 'YC',
  MacroRegimeMatrixCard: 'RGM',
  DataTableCard: 'TBL',
  FinancialStatementTable: 'FIN',
  CompanyHealthScorecard: 'HLTH',
  DCFMatrixCard: 'DCF',
  AnalystNoteCard: 'NOTE',
}
