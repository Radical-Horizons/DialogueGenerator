/**
 * Zone d'un graphique par jour : la souris, le doigt et le clavier y choisissent un jour, dont la date et
 * la valeur s'affichent. C'est un curseur (`slider`) : les flèches parcourent les jours et un lecteur
 * d'écran lit la valeur de chacun.
 */
import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { UsageDay } from '../../api/llmUsage'
import { readingText, type DayLabel, type DayReading } from './evolutionModel'

export function UsagePlot({
  label,
  days,
  dayLabel,
  read,
  tipTop,
  className = '',
  children,
}: {
  label: string
  days: readonly UsageDay[]
  dayLabel: DayLabel
  read: (day: UsageDay) => DayReading
  /** Haut de la bulle, hors de la donnée du jour. */
  tipTop: (day: UsageDay) => number
  className?: string
  children: (activeDate: string | null) => ReactNode
}) {
  // Une date, pas un rang : un filtre changé peut décaler les jours sous le curseur.
  const [chosen, setChosen] = useState<string | null>(null)
  const active = chosen === null ? -1 : days.findIndex((day) => day.date === chosen)
  const last = days.length - 1
  const position = active < 0 ? last : active
  const choose = (index: number) => setChosen(days[Math.min(last, Math.max(0, index))].date)

  const onPointer = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width > 0) choose(Math.floor(((event.clientX - box.left) / box.width) * days.length))
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const target = { ArrowLeft: position - 1, ArrowRight: position + 1, Home: 0, End: last }[event.key]
    if (target === undefined || event.ctrlKey || event.altKey || event.metaKey) return
    event.preventDefault()
    choose(target)
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="horizontal"
      aria-valuemin={1}
      aria-valuemax={days.length}
      aria-valuenow={position + 1}
      aria-valuetext={readingText(dayLabel(days[position].date, 'long'), read(days[position]))}
      className={`usage__plot ${className}`}
      onPointerDown={onPointer}
      onPointerMove={onPointer}
      // Au doigt, la lecture reste après le lever ; elle part quand le graphique perd le focus.
      onPointerLeave={(event) => event.pointerType === 'mouse' && setChosen(null)}
      onFocus={() => chosen === null && choose(last)}
      onBlur={() => setChosen(null)}
      onKeyDown={onKeyDown}
    >
      {children(active < 0 ? null : days[active].date)}
      {active >= 0 && (
        <DayTip
          x={((active + 0.5) / days.length) * 100}
          top={tipTop(days[active])}
          label={dayLabel(days[active].date, 'long')}
          reading={read(days[active])}
        />
      )}
    </div>
  )
}

/** Trait du jour et sa bulle, posée du côté le plus large ; la cale cède la place avant que la bulle déborde. */
function DayTip({ x, top, label, reading }: { x: number; top: number; label: string; reading: DayReading }) {
  const onLeft = x > 50
  return (
    <>
      <span className="usage__cursor" style={{ left: `${x}%` }} />
      <span className="usage__tip-row" style={{ top, flexDirection: onLeft ? 'row-reverse' : 'row' }}>
        <span style={{ flex: `0 1 ${onLeft ? 100 - x : x}%` }} />
        <span role="tooltip" className="usage__tip">
          {label}
          {reading.value !== null && (
            <>
              {' · '}
              <span className="usage__num usage__strong">{reading.value}</span>
            </>
          )}
          {reading.detail !== null && ` · ${reading.detail}`}
          {reading.parts?.map((part) => (
            <span key={part.name} className="usage__tip-part">
              <span className="usage__num usage__strong">{part.value}</span> {part.name}
            </span>
          ))}
        </span>
      </span>
    </>
  )
}
