import type { PropsOf } from 'shared/catalogSchema'

export function SectionHeader({ props }: { props: PropsOf<'SectionHeader'> }) {
  return (
    <header className="flex items-end justify-between gap-4 pb-3">
      <div className="flex flex-col">
        <h2 className="text-section font-semibold text-text-hi">
          {props.title}
        </h2>
        {props.subtitle && (
          <p className="text-body text-text-mid">{props.subtitle}</p>
        )}
      </div>
      {props.badge && (
        <span className="rounded-sm border border-line-strong bg-bg-3 px-2 font-mono text-micro uppercase leading-6 text-text-mid">
          {props.badge}
        </span>
      )}
    </header>
  )
}
