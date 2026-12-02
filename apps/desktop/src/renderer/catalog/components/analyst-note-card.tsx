import type { PropsOf } from 'shared/catalogSchema'

function Bullets({ items, marker }: { items: string[]; marker: string }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map(b => (
        <li className="flex items-baseline gap-2" key={b}>
          <span
            aria-hidden
            className={`size-1 shrink-0 translate-y-[-2px] ${marker}`}
          />
          {b}
        </li>
      ))}
    </ul>
  )
}

/** LLM-written takeaways (DESIGN §7.6); the AI tag makes the authorship explicit. */
export function AnalystNoteCard({
  props,
}: {
  props: PropsOf<'AnalystNoteCard'>
}) {
  return (
    <div className="flex max-w-[72ch] flex-col gap-3 p-4 text-body text-text-mid">
      <div className="flex items-center gap-2">
        <span className="font-mono text-micro uppercase tracking-[0.08em] text-text-lo">
          Analyst note
        </span>
        <span className="rounded-sm border border-line-strong px-1 font-mono text-micro text-text-mid">
          AI
        </span>
      </div>
      <Bullets items={props.thesisBullets} marker="bg-cyan" />
      {props.risks.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="font-mono text-micro uppercase tracking-[0.08em] text-amber">
            Risks
          </span>
          <Bullets items={props.risks} marker="bg-amber" />
        </div>
      )}
      {props.citations.length > 0 && (
        <ol className="flex flex-wrap gap-x-3 font-mono text-micro text-text-lo">
          {props.citations.map((c, i) => (
            <li key={c}>
              [{i + 1}] {c}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
