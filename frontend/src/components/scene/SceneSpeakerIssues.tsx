/** « Locuteurs à vérifier » : noms écrits de deux façons, répliques sans locuteur, et leur correction. */
import { useSceneTargetHeight } from '../../hooks/useSceneBinderLayout'
import { useGraphStore } from '../../store/graphStore'
import { redesignSpacing, redesignText } from '../../theme/redesignTokens'
import type { SceneSheet, findSpeakerIssues } from '../../utils/sceneSheet'
import { buttonStyle, monoLabel, rowStyle } from './sceneStyles'

const CURLY_APOSTROPHE = /[\u2018\u2019]/g

/** Deux graphies souvent identiques à l'œil : dire ce qui les sépare. */
function spellingDifference(other: string, target: string): string | null {
  if (other.replace(CURLY_APOSTROPHE, "'") !== target.replace(CURLY_APOSTROPHE, "'")) return null
  return target.includes('\u2019')
    ? 'apostrophe droite au lieu de l’apostrophe typographique'
    : 'apostrophe typographique au lieu de l’apostrophe droite'
}

const replies = (count: number) => `${count} réplique${count > 1 ? 's' : ''}`

export function SceneSpeakerIssues({
  issues: { spellings, emptyNodeIds },
  sheet,
  readOnly,
}: {
  issues: ReturnType<typeof findSpeakerIssues>
  sheet: SceneSheet
  readOnly: boolean
}) {
  const rewriteSpeakers = useGraphStore((state) => state.rewriteSpeakers)
  const actionStyle = { ...buttonStyle, minHeight: useSceneTargetHeight(28) }
  if (spellings.length === 0 && emptyNodeIds.length === 0) return null
  return (
    <div
      role="group"
      aria-label="Locuteurs à vérifier"
      style={{ display: 'flex', flexDirection: 'column', gap: redesignSpacing.xs }}
    >
      <span style={monoLabel}>Locuteurs à vérifier</span>
      {spellings.map((issue) => (
        <div key={issue.target} style={{ ...rowStyle, fontSize: '12.5px' }}>
          <span>
            « {issue.others.join(' », « ')} » ({replies(issue.nodeIds.length)}) — autre graphie de «{' '}
            {issue.target} »
            {spellingDifference(issue.others[0], issue.target) ? (
              <span style={{ color: redesignText.muted }}>
                {' '}
                : {spellingDifference(issue.others[0], issue.target)}
              </span>
            ) : null}
          </span>
          {!readOnly ? (
            <button
              type="button"
              onClick={() => rewriteSpeakers(issue.nodeIds, issue.target)}
              style={actionStyle}
            >
              Écrire « {issue.target} »
            </button>
          ) : null}
        </div>
      ))}
      {emptyNodeIds.length > 0 ? (
        <div style={{ ...rowStyle, fontSize: '12.5px' }}>
          <span>{replies(emptyNodeIds.length)} sans locuteur</span>
          {!readOnly && sheet.npcs[0] ? (
            <button
              type="button"
              onClick={() => rewriteSpeakers(emptyNodeIds, sheet.npcs[0].name)}
              style={actionStyle}
            >
              Attribuer à {sheet.npcs[0].name}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
