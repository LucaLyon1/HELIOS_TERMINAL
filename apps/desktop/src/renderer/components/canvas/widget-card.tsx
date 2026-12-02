import { Database, Pin, PinOff, X } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'

import { useArtifact } from 'renderer/hooks/use-artifact'
import { cn } from 'renderer/lib/utils'

export interface WidgetCardProps {
  id: string
  typeTag: string
  title: string
  subtitle?: string
  artifactId?: string
  /** Shown when the card has no artifact (or before it loads), e.g. KPI props. */
  provenanceText?: string
  pinned: boolean
  isNew: boolean
  /** Stagger delay of the appearance animation (new cards only). */
  enterDelayMs?: number
  /** Outlined briefly when its artifact chip is hovered in the rail. */
  highlighted?: boolean
  onTogglePin: () => void
  onClose: () => void
  children: ReactNode
}

function Corner({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'pointer-events-none absolute size-2.5 border-cyan',
        className
      )}
    />
  )
}

function IconButton(props: {
  label: string
  onClick: () => void
  children: ReactNode
  active?: boolean
}) {
  return (
    <button
      aria-label={props.label}
      aria-pressed={props.active}
      className="group/btn flex size-7 items-center justify-center rounded-sm text-text-lo hover:text-text-hi"
      onClick={e => {
        e.stopPropagation()
        props.onClick()
      }}
      title={props.label}
      type="button"
    >
      {props.children}
    </button>
  )
}

/** Shared chrome for every catalog card (DESIGN §6.3). */
export function WidgetCard(p: WidgetCardProps) {
  const artifact = useArtifact(p.artifactId)
  const [showInfo, setShowInfo] = useState(false)
  const [fresh, setFresh] = useState(p.isNew)

  useEffect(() => {
    if (!p.isNew) return
    const timer = setTimeout(() => setFresh(false), 4000)
    return () => clearTimeout(timer)
  }, [p.isNew])

  const prov = artifact.status === 'ready' ? artifact.artifact.provenance : []
  const stale = prov.some(x => x.stale)
  // Company artifacts (Phase 2) carry a completeness flag and notes in their summary.
  const stats =
    artifact.status === 'ready' ? artifact.artifact.summary_stats : {}
  const partial = stats.partial === true
  const notes = Array.isArray(stats.notes) ? (stats.notes as string[]) : []
  const footer =
    prov.length > 0
      ? [...new Set(prov.map(x => x.text))].join('  ·  ')
      : (p.provenanceText ?? '')

  return (
    <section
      aria-label={p.title}
      className={cn(
        // h-full: fill the grid row's height so a short card next to a tall one leaves no hole.
        'group/card relative flex h-full flex-col overflow-hidden rounded-md border border-line bg-bg-1 outline-none',
        'hover:border-line-strong focus-visible:border-cyan-dim focus-within:border-cyan-dim',
        p.isNew && 'motion-safe:animate-card-in',
        p.highlighted && 'border-cyan-dim ring-1 ring-cyan-dim'
      )}
      data-artifact-id={p.artifactId}
      data-pinned={p.pinned || undefined}
      data-testid={`widget-${p.id}`}
      style={
        p.isNew && p.enterDelayMs
          ? { animationDelay: `${p.enterDelayMs}ms` }
          : undefined
      }
      // biome-ignore lint/a11y/noNoninteractiveTabindex: cards are focusable regions (DESIGN §13)
      tabIndex={0}
    >
      {p.isNew && (
        <>
          {/* Appearance reticle flash + top-edge scan hairline (ui-motion). Hidden by
              default so reduced motion (no animation) never shows them. */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 z-10 opacity-0 motion-safe:animate-reticle"
            data-motion="reticle"
            style={{ animationDelay: `${(p.enterDelayMs ?? 0) + 180}ms` }}
          >
            <Corner className="top-0 left-0 border-t-2 border-l-2" />
            <Corner className="top-0 right-0 border-t-2 border-r-2" />
            <Corner className="bottom-0 left-0 border-b-2 border-l-2" />
            <Corner className="right-0 bottom-0 border-r-2 border-b-2" />
          </span>
          <span
            aria-hidden
            className="pointer-events-none absolute top-0 right-0 left-0 z-10 h-px origin-left bg-linear-to-r from-transparent to-cyan opacity-0 motion-safe:animate-scan-line"
            data-motion="scan-line"
            style={{ animationDelay: `${(p.enterDelayMs ?? 0) + 140}ms` }}
          />
        </>
      )}
      {/* Focus corner brackets */}
      <span className="pointer-events-none absolute inset-0 hidden group-focus-within/card:block group-focus/card:block">
        <Corner className="top-0 left-0 border-t-2 border-l-2" />
        <Corner className="top-0 right-0 border-t-2 border-r-2" />
        <Corner className="bottom-0 left-0 border-b-2 border-l-2" />
        <Corner className="right-0 bottom-0 border-r-2 border-b-2" />
      </span>

      <header
        className={cn(
          'flex h-8 shrink-0 items-center gap-2 bg-bg-2 pr-1 pl-3',
          p.pinned && 'shadow-[inset_0_2px_0_var(--amber)]'
        )}
      >
        <span className="font-mono text-micro font-semibold text-cyan">
          {p.typeTag}
        </span>
        {p.pinned && (
          <span className="font-mono text-micro text-amber">PINNED</span>
        )}
        <h3 className="min-w-0 truncate text-title font-medium text-text-hi">
          {p.title}
          {p.subtitle && (
            <span className="ml-2 text-table font-normal text-text-lo">
              {p.subtitle}
            </span>
          )}
        </h3>
        {fresh && <span className="font-mono text-micro text-cyan">NEW</span>}
        <div className="ml-auto flex shrink-0 items-center">
          {p.artifactId && (
            <IconButton
              active={showInfo}
              label="Artifact details"
              onClick={() => setShowInfo(v => !v)}
            >
              <Database className="size-4" strokeWidth={1.5} />
            </IconButton>
          )}
          <IconButton
            active={p.pinned}
            label={p.pinned ? 'Unpin' : 'Pin'}
            onClick={p.onTogglePin}
          >
            {p.pinned ? (
              <>
                {/* PinOff on hover signals "unpin" (DESIGN §6.3) */}
                <Pin
                  className="size-4 fill-amber text-amber group-hover/btn:hidden"
                  strokeWidth={1.5}
                />
                <PinOff
                  className="hidden size-4 text-amber group-hover/btn:block"
                  strokeWidth={1.5}
                />
              </>
            ) : (
              <Pin className="size-4" strokeWidth={1.5} />
            )}
          </IconButton>
          <IconButton label="Close" onClick={p.onClose}>
            <X className="size-4" strokeWidth={1.5} />
          </IconButton>
        </div>
      </header>

      {showInfo && artifact.status === 'ready' && (
        <div className="absolute top-8 right-1 z-20 w-80 rounded-md border border-line-strong bg-bg-3 p-3 font-mono text-micro text-text-mid shadow-popover">
          <div className="text-text-hi">{artifact.artifact.artifact_id}</div>
          {artifact.artifact.provenance.map(x => (
            <div
              className="truncate"
              key={`${x.provider}-${x.series_id}`}
              title={x.text}
            >
              {x.text}
              {x.stale && <span className="ml-1 text-amber">STALE</span>}
            </div>
          ))}
          {notes.length > 0 && (
            <div className="mt-2 border-t border-line pt-2">
              <div className="text-text-lo uppercase">Notes</div>
              <ul className="mt-1 flex flex-col gap-0.5">
                {notes.map(n => (
                  <li className="whitespace-normal" key={n}>
                    · {n}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1">{p.children}</div>

      <footer className="flex h-6 shrink-0 items-center gap-2 border-t border-line px-3">
        <span
          className={cn(
            'min-w-0 flex-1 truncate font-mono text-micro',
            stale ? 'text-amber' : 'text-text-lo'
          )}
          title={footer}
        >
          {footer}
        </span>
        {stale && (
          <span className="rounded-sm border border-amber px-1 font-mono text-micro text-amber">
            STALE
          </span>
        )}
        {partial && (
          <span
            className="rounded-sm border border-amber px-1 font-mono text-micro text-amber"
            title={notes.join('\n')}
          >
            PARTIAL
          </span>
        )}
      </footer>
    </section>
  )
}
