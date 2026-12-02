import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useMemo, useState } from 'react'

import { BodyError, BodySkeleton } from 'renderer/components/canvas/body-states'
import { useArtifact } from 'renderer/hooks/use-artifact'
import { cn } from 'renderer/lib/utils'
import type { TableData } from 'renderer/lib/types'
import type { PropsOf } from 'shared/catalogSchema'

type Row = {
  display: Record<string, string>
  raw: Record<string, number | string | null>
}

export function DataTableCard({ props }: { props: PropsOf<'DataTableCard'> }) {
  const state = useArtifact(props.artifactId)
  const [sorting, setSorting] = useState<SortingState>([])
  const data =
    state.status === 'ready'
      ? (state.artifact.data as unknown as TableData)
      : null

  const rows = useMemo<Row[]>(
    () =>
      data
        ? data.rows.map((display, i) => ({ display, raw: data.raw[i] ?? {} }))
        : [],
    [data]
  )
  const columns = useMemo<ColumnDef<Row>[]>(
    () =>
      props.columns.map(c => ({
        id: c.key,
        header: c.label,
        // Sort on the raw value Python provided; display the formatted string.
        accessorFn: (r: Row) => r.raw[c.key] ?? null,
        cell: ({ row }) => row.original.display[c.key] ?? '—',
        sortUndefined: 'last',
      })),
    [props.columns]
  )
  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  if (state.status === 'loading') return <BodySkeleton shape="table" />
  if (state.status === 'error')
    return (
      <BodyError
        detail={state.detail}
        message={state.message}
        onRetry={state.retry}
      />
    )

  const th = props.highlightThreshold
  const highlighted = (r: Row, key: string) => {
    if (!th || th.key !== key) return false
    const v = r.raw[key]
    return (
      typeof v === 'number' &&
      (th.operator === '>' ? v > th.value : v < th.value)
    )
  }
  const align = (key: string) =>
    props.columns.find(c => c.key === key)?.align ?? 'right'

  return (
    <div className="flex max-h-105 flex-col">
      <div className="min-h-0 overflow-auto">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 z-10 bg-bg-2">
            {table.getHeaderGroups().map(hg => (
              <tr key={hg.id}>
                {hg.headers.map((h, i) => {
                  const sorted = h.column.getIsSorted()
                  return (
                    <th
                      className={cn(
                        'h-8 px-3 font-mono text-micro font-medium uppercase whitespace-nowrap text-text-lo',
                        align(h.column.id) === 'left'
                          ? 'text-left'
                          : 'text-right',
                        i === 0 && 'sticky left-0 bg-bg-2'
                      )}
                      key={h.id}
                    >
                      <button
                        className="group inline-flex items-center gap-1 hover:text-text-hi"
                        onClick={h.column.getToggleSortingHandler()}
                        type="button"
                      >
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {sorted === 'asc' && (
                          <ChevronUp
                            aria-label="sorted ascending"
                            className="size-3 text-cyan"
                          />
                        )}
                        {sorted === 'desc' && (
                          <ChevronDown
                            aria-label="sorted descending"
                            className="size-3 text-cyan"
                          />
                        )}
                        {!sorted && (
                          <ChevronDown
                            aria-hidden
                            className="size-3 opacity-0 group-hover:opacity-100"
                          />
                        )}
                      </button>
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map(row => (
              <tr
                className="h-8 border-b border-line hover:bg-bg-2"
                key={row.id}
              >
                {row.getVisibleCells().map((cell, i) => (
                  <td
                    className={cn(
                      'px-3 whitespace-nowrap',
                      i === 0
                        ? 'sticky left-0 bg-bg-1 text-left text-body font-medium text-text-hi'
                        : 'num text-table text-text-mid',
                      i > 0 &&
                        (align(cell.column.id) === 'left'
                          ? 'text-left'
                          : 'text-right'),
                      highlighted(row.original, cell.column.id) &&
                        'bg-amber/10 text-text-hi shadow-[inset_2px_0_0_var(--amber)]'
                    )}
                    key={cell.id}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {th && (
        <div className="border-t border-line px-3 py-1 font-mono text-micro text-amber">
          {props.columns.find(c => c.key === th.key)?.label ?? th.key}{' '}
          {th.operator} {th.value} highlighted
        </div>
      )}
    </div>
  )
}
