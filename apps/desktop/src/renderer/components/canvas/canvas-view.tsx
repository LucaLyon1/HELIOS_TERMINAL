import type { Spec } from '@json-render/core'
import { JSONUIProvider, Renderer } from '@json-render/react'
import { useEffect, useRef, useState } from 'react'

import { registry, TYPE_TAG } from 'renderer/catalog/registry'
import { enterDelays } from 'renderer/lib/motion'
import { fillRows } from 'renderer/lib/packing'
import { cn } from 'renderer/lib/utils'
import { WidgetCard } from './widget-card'

/** DESIGN §6.2: effective columns follow the canvas width, capped by CanvasGrid.columns. */
function effectiveColumns(width: number, columns: number): number {
  if (width < 720) return 1
  if (width < 1200) return Math.min(columns, 2)
  return columns
}

const COLS = ['grid-cols-1', 'grid-cols-2', 'grid-cols-3']
const SPAN = ['col-span-1', 'col-span-2', 'col-span-3']

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width)
    )
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

export interface CanvasViewProps {
  spec: Spec | null
  pinned: ReadonlySet<string>
  newIds: ReadonlySet<string>
  /** Show ghost slots while the router composes (DESIGN §9.1). */
  composing: boolean
  highlight: string | null
  onTogglePin: (id: string) => void
  onClose: (id: string) => void
}

/** Renders a CanvasGrid spec: one <Renderer> per child inside one <JSONUIProvider>. */
export function CanvasView({
  spec,
  pinned,
  newIds,
  composing,
  highlight,
  onTogglePin,
  onClose,
}: CanvasViewProps) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const root = spec?.elements[spec.root]
  const gridProps = (root?.props ?? {}) as {
    columns?: number
    gap?: 'sm' | 'md'
  }
  const cols = effectiveColumns(width, gridProps.columns ?? 3)
  // Appearance stagger for this patch's new cards (ui-motion).
  const delays = enterDelays(
    // Cards only: a section header must not take the first stagger slot.
    (root?.children ?? []).filter(
      k => spec?.elements[k]?.type !== 'SectionHeader'
    ),
    newIds
  )
  // Row filling (spec canvas-layout): order kept, last card of a short row widens.
  const spans = fillRows(
    (root?.children ?? []).flatMap(key => {
      const el = spec?.elements[key]
      if (!el) return []
      const p = el.props as Record<string, unknown>
      return [
        {
          id: key,
          span: Number(p.span ?? 1),
          fullWidth: el.type === 'SectionHeader',
        },
      ]
    }),
    cols
  )

  return (
    <JSONUIProvider registry={registry}>
      <div
        className={cn(
          'grid p-4',
          COLS[cols - 1],
          gridProps.gap === 'sm' ? 'gap-2' : 'gap-3'
        )}
        data-testid="canvas-grid"
        ref={ref}
      >
        {(root?.children ?? []).map(key => {
          const el = spec?.elements[key]
          if (!spec || !el) return null
          const sub: Spec = { root: key, elements: spec.elements }
          if (el.type === 'SectionHeader')
            return (
              <div className="col-span-full" key={key}>
                <Renderer registry={registry} spec={sub} />
              </div>
            )
          const props = el.props as Record<string, unknown>
          const span = spans.get(key) ?? 1
          return (
            <div className={SPAN[span - 1]} key={key}>
              <WidgetCard
                artifactId={props.artifactId as string | undefined}
                enterDelayMs={delays.get(key)}
                highlighted={!!highlight && props.artifactId === highlight}
                id={key}
                isNew={newIds.has(key)}
                onClose={() => onClose(key)}
                onTogglePin={() => onTogglePin(key)}
                pinned={pinned.has(key)}
                provenanceText={props.provenanceText as string | undefined}
                subtitle={props.subtitle as string | undefined}
                title={String(props.title ?? props.label ?? el.type)}
                typeTag={TYPE_TAG[el.type] ?? el.type}
              >
                <Renderer registry={registry} spec={sub} />
              </WidgetCard>
            </div>
          )
        })}
        {composing &&
          [0, 1].map(i => (
            <div
              className="flex h-28 items-center justify-center rounded-md border border-dashed border-line-strong bg-bg-1"
              data-testid="ghost-slot"
              key={`ghost-${i}`}
            >
              <span className="font-mono text-micro text-text-lo motion-safe:animate-breathe">
                COMPOSING…
              </span>
            </div>
          ))}
      </div>
    </JSONUIProvider>
  )
}
