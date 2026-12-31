/** Durée médiane et à 95 % des appels réussis, par type d'action et par modèle. */
import type { LLMUsageStatistics, UsageDurationGroup } from '../../api/llmUsage'
import { formatDurationMs, formatNumber } from '../../utils/formatCurrency'
import { durationScale } from './usageModel'

export function UsageDurationTables({ statistics }: { statistics: LLMUsageStatistics }) {
  const { by_action: byAction, by_model: byModel } = statistics
  const scale = durationScale([...byAction, ...byModel])
  return (
    <div id="durees" className="usage__section usage__durations">
      <DurationTable title="DURÉE PAR TYPE D'ACTION" first="ACTION" groups={byAction} scale={scale}>
        « — » : moins de 20 appels réussis, trop peu pour cette mesure. « Autre » : appels sans type enregistré.
      </DurationTable>
      <DurationTable title="DURÉE PAR MODÈLE" first="MODÈLE" groups={byModel} scale={scale} />
    </div>
  )
}

function DurationTable({
  title,
  first,
  groups,
  scale,
  children,
}: {
  title: string
  first: string
  groups: readonly UsageDurationGroup[]
  scale: number
  children?: React.ReactNode
}) {
  return (
    <section>
      <h2 className="usage__label usage__title">{title}</h2>
      <div role="table" aria-label={title}>
        <div role="row" className="usage__duration-row usage__duration-row--head usage__label">
          <span role="columnheader">{first}</span>
          <span role="columnheader" className="usage__right">APPELS</span>
          <span className="usage__duration-bar" />
          <span role="columnheader" className="usage__right">MÉDIANE</span>
          <span role="columnheader" className="usage__right">95 % DES APPELS SOUS</span>
        </div>
        {groups.map((group) => (
          <div role="row" key={group.key ?? ''} className="usage__duration-row">
            <span role="cell" className="usage__name">{group.label}</span>
            <span role="cell" className="usage__num usage__right">{formatNumber(group.calls_count)}</span>
            <DurationBar group={group} scale={scale} />
            <span role="cell" className="usage__num usage__strong usage__right">
              {formatDurationMs(group.median_duration_ms)}
            </span>
            <span role="cell" className="usage__num usage__right">{formatDurationMs(group.p95_duration_ms)}</span>
          </div>
        ))}
      </div>
      {children && <p className="usage__note">{children}</p>}
    </section>
  )
}

/** Barre pleine jusqu'à la médiane, trait fin jusqu'à la durée à 95 %. */
function DurationBar({ group, scale }: { group: UsageDurationGroup; scale: number }) {
  const percent = (ms: number | null) => `${((ms ?? 0) / scale) * 100}%`
  return (
    <span aria-hidden="true" className="usage__duration-bar">
      {group.p95_duration_ms !== null && (
        <span className="usage__duration-p95" style={{ width: percent(group.p95_duration_ms) }} />
      )}
      <span className="usage__duration-median" style={{ width: percent(group.median_duration_ms) }} />
    </span>
  )
}
