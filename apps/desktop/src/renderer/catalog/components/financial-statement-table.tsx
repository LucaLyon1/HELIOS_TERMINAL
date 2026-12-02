import { BodyError, BodySkeleton } from 'renderer/components/canvas/body-states'
import { useArtifact } from 'renderer/hooks/use-artifact'
import type { StatementData } from 'renderer/lib/types'
import { cn } from 'renderer/lib/utils'
import type { PropsOf } from 'shared/catalogSchema'

/** DESIGN §7.7: line items × fiscal years, subtotals emphasised, YoY coloured by sign. */
export function FinancialStatementTable({
  props,
}: {
  props: PropsOf<'FinancialStatementTable'>
}) {
  const state = useArtifact(props.artifactId)
  if (state.status === 'loading') return <BodySkeleton shape="table" />
  if (state.status === 'error')
    return (
      <BodyError
        detail={state.detail}
        message={state.message}
        onRetry={state.retry}
      />
    )
  const data = state.artifact.data as unknown as StatementData
  const th =
    'h-8 px-3 text-right font-mono text-micro font-medium uppercase whitespace-nowrap text-text-lo'

  return (
    <div className="flex max-h-105 flex-col">
      <div className="min-h-0 overflow-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 z-10 bg-bg-2">
            <tr>
              <th className={cn(th, 'sticky left-0 bg-bg-2 text-left')}>
                {data.currency}
              </th>
              {data.fiscal_years.map((fy, i) => (
                <th className={th} key={fy} title={data.period_ends[i]}>
                  {fy}
                </th>
              ))}
              <th className={th}>YoY</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map(r => (
              <tr
                className={cn(
                  'h-8 border-b border-line hover:bg-bg-2',
                  r.subtotal && 'border-t border-t-line-strong'
                )}
                key={r.key}
              >
                <td
                  className={cn(
                    'sticky left-0 bg-bg-1 pr-3 text-left text-table whitespace-nowrap',
                    r.subtotal ? 'font-semibold text-text-hi' : 'text-text-mid'
                  )}
                  style={{ paddingLeft: 12 + r.level * 12 }}
                >
                  {r.label}
                </td>
                {r.display.map((v, i) => (
                  <td
                    className={cn(
                      'px-3 text-right font-mono text-table whitespace-nowrap tabular-nums',
                      r.subtotal
                        ? 'font-semibold text-text-hi'
                        : 'text-text-mid'
                    )}
                    key={data.fiscal_years[i]}
                  >
                    {v}
                  </td>
                ))}
                <td
                  className={cn(
                    'px-3 text-right font-mono text-table whitespace-nowrap tabular-nums',
                    r.yoy == null
                      ? 'text-text-lo'
                      : r.yoy > 0
                        ? 'text-positive'
                        : r.yoy < 0
                          ? 'text-negative'
                          : 'text-text-mid'
                  )}
                >
                  {r.yoy_display}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
