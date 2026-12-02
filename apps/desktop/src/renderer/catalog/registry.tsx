import { defineRegistry } from '@json-render/react'

import { catalog } from 'shared/catalogSchema'
import { AnalystNoteCard } from './components/analyst-note-card'
import { DataTableCard } from './components/data-table-card'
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
  AnalystNoteCard: 'NOTE',
}
