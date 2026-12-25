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
  // Le survol se montre sans toucher au jour choisi, d'où repartent les flèches et la lecture d'écran.
  const [hovered, setHovered] = useState<string | null>(null)
  const rankOf = (date: string | null) => days.findIndex((day) => day.date === date)
  const last = days.length - 1
  const chosenRank = rankOf(chosen)
  const position = chosenRank < 0 ? last : chosenRank
  const active = hovered === null ? chosenRank : rankOf(hovered)
  const dateAt = (index: number) => days[Math.min(last, Math.max(0, index))].date
  const choose = (date: string | null) => {
    setChosen(date)
    setHovered(null)
  }

  const pointedDate = (event: PointerEvent<HTMLDivElement>): string | null => {
    const box = event.currentTarget.getBoundingClientRect()
    return box.width > 0 ? dateAt(Math.floor(((event.clientX - box.left) / box.width) * days.length)) : null
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Un doigt qui glisse ne donne pas le focus de lui-même : sans lui, rien n'effacerait la bulle.
    // Le focus d'abord : `onFocus` choisit le dernier jour, que le jour touché remplace.
    event.currentTarget.focus({ preventScroll: true })
    choose(pointedDate(event))
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) =>
    event.pointerType === 'touch' ? choose(pointedDate(event)) : setHovered(pointedDate(event))
  const onKeyDown = (event: KeyboardEvent) => {
    const target = { ArrowLeft: position - 1, ArrowRight: position + 1, Home: 0, End: last }[event.key]
    if (target === undefined || event.ctrlKey || event.altKey || event.metaKey) return
    event.preventDefault()
    choose(dateAt(target))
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
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      // Le jour choisi reste, au doigt compris ; il part quand le graphique perd le focus.
      onPointerLeave={() => setHovered(null)}
      // Le doigt faisait défiler la page : il ne lisait pas un jour.
      onPointerCancel={() => choose(null)}
      onFocus={() => chosen === null && choose(dateAt(last))}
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
