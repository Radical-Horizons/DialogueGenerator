/** Trois graphiques par jour (board `Usage`, états `evolution…`), chacun lisible aussi en tableau. */
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import type { LLMUsageStatistics, UsageDay } from '../../api/llmUsage'
import { formatDurationMs, formatNumber, formatUsdCost } from '../../utils/formatCurrency'
import { UsagePlot } from './UsagePlot'
import {
  axisLabels,
  barHeight,
  callsReading,
  chartDays,
  costReading,
  costSeries,
  dayLabeler,
  durationCeiling,
  durationPath,
  durationReading,
  durationY,
  failureShare,
  PLOT_HEIGHT,
  seriesCost,
  type CostSeries,
  type DayLabel,
} from './evolutionModel'

/** Au-delà, les points se toucheraient : seuls restent ceux que la courbe ne montre pas. */
const DOTTED_DAYS = 62

const SERIES_CLASSES = ['first', 'second', 'third', 'others'] as const

interface ChartProps {
  days: readonly UsageDay[]
  dayLabel: DayLabel
}

export function UsageEvolution({ statistics }: { statistics: LLMUsageStatistics }) {
  const days = useMemo(() => chartDays(statistics), [statistics])
  const dayLabel = useMemo(() => dayLabeler(days), [days])
  if (days.length === 0) return null
  return (
    <section id="evolution" className="usage__section usage__charts" aria-label="Évolution par jour">
      <DurationChart days={days} dayLabel={dayLabel} />
      <CallsChart days={days} dayLabel={dayLabel} />
      <CostChart days={days} dayLabel={dayLabel} oneModel={Boolean(statistics.model_name)} />
    </section>
  )
}

function DurationChart({ days, dayLabel }: ChartProps) {
  const ceiling = durationCeiling(days)
  const path = useMemo(() => durationPath(days, ceiling), [days, ceiling])
  const isolated = (index: number) =>
    days[index - 1]?.median_duration_ms == null && days[index + 1]?.median_duration_ms == null
  const label = 'Durée médiane par jour'
  return (
    <ChartFigure
      title="DURÉE MÉDIANE PAR JOUR"
      label={label}
      days={days}
      dayLabel={dayLabel}
      columns={['MÉDIANE', 'RÉUSSIS']}
      cells={(day) => [formatDurationMs(day.median_duration_ms), formatNumber(day.success_count)]}
    >
      <UsagePlot
        label={label}
        days={days}
        dayLabel={dayLabel}
        read={durationReading}
        tipTop={(day) => (durationY(day.median_duration_ms ?? 0, ceiling) < PLOT_HEIGHT / 2 ? 84 : 8)}
      >
        {(activeDate) => (
          <>
            <span className="usage__grid" style={{ top: 0 }}>
              {formatDurationMs(ceiling, 0)}
            </span>
            <span className="usage__grid" style={{ top: PLOT_HEIGHT / 2 }}>
              {formatDurationMs(ceiling / 2, 0)}
            </span>
            <svg viewBox={`0 0 ${days.length} ${PLOT_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
              <path d={path} vectorEffect="non-scaling-stroke" />
            </svg>
            {days.map(
              (day, index) =>
                day.median_duration_ms !== null &&
                (days.length <= DOTTED_DAYS || day.date === activeDate || isolated(index)) && (
                  <span
                    key={day.date}
                    className="usage__dot"
                    data-active={day.date === activeDate}
                    style={{
                      left: `${((index + 0.5) / days.length) * 100}%`,
                      top: durationY(day.median_duration_ms, ceiling),
                    }}
                  />
                ),
            )}
          </>
        )}
      </UsagePlot>
      <div className="usage__axis">
        {axisLabels(days).map((text) => (
          <span key={text}>{text}</span>
        ))}
      </div>
    </ChartFigure>
  )
}

function CallsChart({ days, dayLabel }: ChartProps) {
  const highest = Math.max(...days.map((day) => day.calls_count))
  const label = 'Appels et échecs par jour'
  return (
    <ChartFigure
      title="APPELS ET ÉCHECS PAR JOUR"
      label={label}
      days={days}
      dayLabel={dayLabel}
      columns={['APPELS', 'ÉCHECS', 'PART', 'INTERROMPUS']}
      cells={(day) => [
        formatNumber(day.calls_count),
        formatNumber(day.error_count),
        failureShare(day),
        formatNumber(day.interrupted_count),
      ]}
    >
      <UsagePlot label={label} days={days} dayLabel={dayLabel} read={callsReading} tipTop={() => 8} className="usage__bars">
        {() =>
          days.map((day) => (
            <DayBar
              key={day.date}
              count={days.length}
              parts={[
                { color: 'failure', height: barHeight(day.error_count, highest) },
                { color: 'neutral', height: barHeight(day.calls_count - day.error_count, highest) },
              ]}
            />
          ))
        }
      </UsagePlot>
      <Legend
        entries={[
          { color: 'neutral', name: 'Autres appels' },
          { color: 'failure', name: '▲ Échecs' },
        ]}
      />
    </ChartFigure>
  )
}

/** @param oneModel Filtre Modèle posé : une seule couleur, la légende ne dirait rien. */
function CostChart({ days, dayLabel, oneModel }: ChartProps & { oneModel: boolean }) {
  const series = useMemo(() => costSeries(days), [days])
  const highest = Math.max(...days.map((day) => day.total_cost))
  const label = 'Coût par jour et par modèle'
  const total = series.length > 1
  return (
    <ChartFigure
      title="COÛT PAR JOUR ET PAR MODÈLE"
      label={label}
      days={days}
      dayLabel={dayLabel}
      columns={[...series.map(({ name }) => name.toUpperCase()), ...(total ? ['TOTAL'] : [])]}
      cells={(day) => [...series.map((one) => formatUsdCost(seriesCost(day, one))), ...(total ? [formatUsdCost(day.total_cost)] : [])]}
    >
      <UsagePlot
        label={label}
        days={days}
        dayLabel={dayLabel}
        read={(day) => costReading(day, series)}
        tipTop={() => 0}
        className="usage__bars"
      >
        {() =>
          days.map((day) => (
            <DayBar key={day.date} count={days.length} parts={costParts(day, series, highest)} />
          ))
        }
      </UsagePlot>
      {!oneModel && <Legend entries={series.map(({ name }, index) => ({ color: SERIES_CLASSES[index], name }))} />}
    </ChartFigure>
  )
}

/** Du haut vers le bas : le modèle le plus cher porte les autres. */
const costParts = (day: UsageDay, series: readonly CostSeries[], highest: number): BarPart[] =>
  series
    .map((one, index) => ({ color: SERIES_CLASSES[index], height: barHeight(seriesCost(day, one), highest) }))
    .reverse()

type ChartColor = (typeof SERIES_CLASSES)[number] | 'failure' | 'neutral'

interface BarPart {
  color: ChartColor
  height: number
}

function DayBar({ parts, count }: { parts: readonly BarPart[]; count: number }) {
  return (
    // L'écart entre deux jours suit leur nombre : 3 px d'écart videraient un an de barres.
    <span className="usage__bar" style={{ '--usage-day-gap': `${25 / count}%` } as CSSProperties}>
      {parts.map(
        ({ color, height }) =>
          height > 0 && <span key={color} className={`usage__fill--${color}`} data-part={color} style={{ height }} />,
      )}
    </span>
  )
}

function Legend({ entries }: { entries: readonly { color: ChartColor; name: string }[] }) {
  return (
    <div className="usage__legend">
      {entries.map(({ color, name }) => (
        <span key={name}>
          <span aria-hidden="true" className={`usage__fill--${color}`} />
          {name}
        </span>
      ))}
    </div>
  )
}

/** Titre, bascule et l'une des deux formes : le graphique reçu, ou tous ses jours en tableau. */
function ChartFigure({
  title,
  label,
  days,
  dayLabel,
  columns,
  cells,
  children,
}: ChartProps & {
  title: string
  label: string
  columns: readonly string[]
  cells: (day: UsageDay) => readonly string[]
  children: ReactNode
}) {
  const [asTable, setAsTable] = useState(false)
  const toggle = asTable ? 'Voir en graphique' : 'Voir en tableau'
  return (
    <figure className="usage__chart">
      <figcaption>
        <h2 className="usage__label">{title}</h2>
        <button type="button" aria-label={`${toggle} : ${label}`} onClick={() => setAsTable((shown) => !shown)}>
          {toggle}
        </button>
      </figcaption>
      {asTable ? (
        <div className="usage__day-table" role="region" aria-label={label} tabIndex={0}>
          <table>
            <thead>
              <tr className="usage__label">
                {['JOUR', ...columns].map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="usage__num">
              {[...days].reverse().map((day) => (
                <tr key={day.date}>
                  <th scope="row">{dayLabel(day.date, 'short')}</th>
                  {cells(day).map((cell, index) => (
                    <td key={columns[index]}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </figure>
  )
}
