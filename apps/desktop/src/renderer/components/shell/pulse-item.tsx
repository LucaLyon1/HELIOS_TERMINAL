import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import {
  SENTIMENT_TEXT,
  TREND_GLYPH,
} from 'renderer/catalog/components/kpi-stat-card'
import { Sparkline } from 'renderer/components/data/sparkline'
import { cn } from 'renderer/lib/utils'
import { analystStore } from 'renderer/state/analyst-store'
import type { PulseDelta, PulseItem as Item } from 'renderer/lib/types'

function Delta({ d }: { d: PulseDelta | null }) {
  if (!d) return null
  return (
    <span className={cn('num text-micro', SENTIMENT_TEXT[d.sentiment])}>
      {TREND_GLYPH[d.trend]} {d.formatted}
    </span>
  )
}

/** One pulse metric (DESIGN §4): label, value, 1D and 1M deltas, hover tooltip. */
export function PulseItem({
  item,
  label,
}: {
  item: Item | undefined
  label: string
}) {
  const value = item?.value_formatted ?? null
  const prev = useRef(value)
  const [flash, setFlash] = useState<string | null>(null)
  // Tooltip anchor in viewport coords; rendered in a portal because the pulse row scrolls (and clips).
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(
    null
  )
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setAnchor({ left: r.left, top: r.bottom + 4 })
  }

  useEffect(() => {
    if (prev.current !== null && value !== null && prev.current !== value) {
      setFlash(`flash-${item?.delta_1d?.sentiment ?? 'neutral'}`)
      const t = setTimeout(() => setFlash(null), 600)
      prev.current = value
      return () => clearTimeout(t)
    }
    prev.current = value
  }, [value, item?.delta_1d?.sentiment])

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover/focus only reveals a tooltip; no action
    <div
      className="relative flex min-w-33 shrink-0 flex-col justify-center px-3"
      data-testid={`pulse-${item?.key ?? label}`}
      onBlur={() => setAnchor(null)}
      // DESIGN §4: clicking an item asks the rail, it does not navigate.
      onClick={() => analystStore.send(`Show ${label} history`)}
      onFocus={e => show(e.currentTarget)}
      onKeyDown={e => {
        if (e.key === 'Enter') analystStore.send(`Show ${label} history`)
      }}
      onMouseEnter={e => show(e.currentTarget)}
      onMouseLeave={() => setAnchor(null)}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard access to the tooltip
      tabIndex={0}
    >
      <span className="font-mono text-micro font-medium uppercase tracking-[0.08em] text-text-lo">
        {label}
      </span>
      <span className="flex items-baseline gap-2 whitespace-nowrap">
        <span
          className={cn(
            'num rounded-sm text-body font-medium',
            value ? 'text-text-hi' : 'text-text-lo',
            flash && `animate-flash ${flash}`
          )}
        >
          {value ?? '—'}
        </span>
        <Delta d={item?.delta_1d ?? null} />
        <Delta d={item?.delta_1m ?? null} />
      </span>

      {anchor &&
        item &&
        createPortal(
          <div
            className="fixed z-50 w-72 rounded-md border border-line-strong bg-bg-3 p-3 font-mono text-micro text-text-mid shadow-popover"
            role="tooltip"
            style={anchor}
          >
            {item.error ? (
              <span className="text-danger">{item.error}</span>
            ) : (
              <>
                <div className="text-text-hi">{item.series_id}</div>
                <div>
                  {item.provider} · as of {item.as_of}
                  {item.stale && <span className="ml-1 text-amber">STALE</span>}
                </div>
                <div className="mt-1 flex gap-3">
                  <span>
                    <span className="text-text-lo">1D</span>{' '}
                    <Delta d={item.delta_1d} />
                  </span>
                  <span>
                    <span className="text-text-lo">1M</span>{' '}
                    <Delta d={item.delta_1m} />
                  </span>
                </div>
                <Sparkline
                  className="mt-2 h-8 w-30"
                  points={item.sparkline}
                  sentiment={item.delta_1m?.sentiment ?? 'neutral'}
                />
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  )
}
