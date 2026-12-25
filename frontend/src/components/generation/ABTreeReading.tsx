/**
 * Arbre d'un essai A/B, lu dans la fenêtre de l'essai : un chemin de l'ouverture à sa fin, une
 * réponse se suit d'un clic (mêmes règles que le Script, `utils/scriptPath`). Rien n'est écrit et
 * le graphe ouvert n'est pas touché ; « Garder comme scène » en fait une vraie scène (écrivain).
 */
import { useMemo, useState, type CSSProperties } from 'react'
import { redesignAccent, redesignFont, redesignHairline, redesignText } from '../../theme/redesignTokens'
import type { ABTestGeneration } from '../../types/template'
import { useNewScene } from '../../hooks/useNewScene'
import {
  choiceIsTested,
  choiceState,
  followStep,
  pad2,
  resolveScriptPath,
  scriptChoiceChips,
  scriptTitleFallback,
  type ScriptBlock,
  type ScriptEnding,
  type ScriptOutcome,
  type ScriptStep,
} from '../../utils/scriptPath'
import { DialogueLineText } from '../shared/DialogueLineText'
import { rowTargetSize, useTouchDensity } from '../scene/choiceRowGestures'
import { monoText } from '../scene/script/scriptModel'
import { ScriptOutcomeSelector } from '../scene/script/ScriptOutcomeSelector'

function endingText(ending: ScriptEnding): string {
  if (ending.kind === 'slot') return `${ending.link} · SUITE À ÉCRIRE`
  if (ending.kind === 'return') return `${ending.link} · RETOUR À « ${ending.title} »`
  return 'FIN'
}

function TreeBlock({
  block,
  onFollow,
}: {
  block: ScriptBlock
  onFollow: (choiceIndex: number, outcome?: ScriptOutcome) => void
}) {
  const { node, step } = block
  const title = node.title?.trim() || scriptTitleFallback(node).text
  const rowHeight = rowTargetSize(useTouchDensity())
  return (
    <li style={{ padding: '14px 0', borderTop: `1px solid ${redesignHairline.standard}` }}>
      <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap', color: redesignText.muted }}>
        {block.link && <span style={monoText()}>{block.link}</span>}
        <span style={{ ...monoText(10.5, '0.09em'), color: redesignText.secondary, textTransform: 'uppercase' }}>
          {node.speaker?.trim() || 'Locuteur à préciser'}
        </span>
        {title && <span style={{ fontSize: '12px' }}>{title}</span>}
      </div>
      <div
        style={{ margin: '7px 0 11px', fontFamily: redesignFont.serif, fontSize: '17px', lineHeight: 1.6, color: redesignText.dialogue }}
      >
        <DialogueLineText text={node.line ?? ''} />
      </div>
      {step && (
        <ol aria-label="Réponses" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {(node.choices ?? []).map((choice, index) => {
            const followed = step.choiceIndex === index
            const num = pad2(index + 1)
            const state = choiceState(choice).label
            const chips = scriptChoiceChips(choice).join(' · ')
            return (
              <li
                key={index}
                style={{
                  borderTop: `1px solid ${redesignHairline.standard}`,
                  background: followed ? redesignAccent.selectedBg : 'transparent',
                  boxShadow: followed ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
                }}
              >
                <button
                  type="button"
                  aria-pressed={followed}
                  aria-label={['Réponse ' + num, choice.text?.trim(), chips, state].filter(Boolean).join(' · ')}
                  onClick={() => onFollow(index)}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '26px minmax(0, 1fr) auto',
                    columnGap: 9,
                    alignItems: 'baseline',
                    width: '100%',
                    minHeight: rowHeight,
                    padding: '7px 12px 7px 10px',
                    border: 'none',
                    background: 'transparent',
                    color: followed ? redesignText.strong : redesignText.body,
                    fontFamily: 'inherit',
                    fontSize: '14px',
                    lineHeight: 1.5,
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ ...monoText(11, '0'), color: redesignText.muted }}>{num}</span>
                  <span style={{ minWidth: 0 }}>
                    <DialogueLineText text={choice.text ?? ''} />
                    {chips && <span style={{ ...monoText(), display: 'block', color: redesignText.muted }}>{chips}</span>}
                  </span>
                  <span style={{ ...monoText(), color: redesignText.muted }}>{state}</span>
                </button>
                {followed && choiceIsTested(choice) && step.outcome !== undefined && (
                  <ScriptOutcomeSelector outcome={step.outcome} onPick={(outcome) => onFollow(index, outcome)} />
                )}
              </li>
            )
          })}
        </ol>
      )}
    </li>
  )
}

function ABTreeReader({ generation }: { generation: ABTestGeneration }) {
  const [saved, setSaved] = useState<ScriptStep[]>([])
  const nodes = (generation.document as { nodes?: unknown } | null | undefined)?.nodes
  const { blocks, ending, steps } = useMemo(() => resolveScriptPath(nodes, saved), [nodes, saved])
  return (
    <div
      data-testid={`ab-tree-reader-${generation.id}`}
      role="region"
      aria-label={`Arbre ${generation.templateName} #${generation.index + 1}`}
      style={{ marginTop: 12, maxWidth: 640 }}
    >
      {blocks.length === 0 ? (
        <p style={{ margin: 0, color: redesignText.secondary }}>Cet arbre n’a aucune réplique.</p>
      ) : (
        <>
          <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {blocks.map((block) => (
              <TreeBlock
                key={block.node.id}
                block={block}
                onFollow={(choiceIndex, outcome) =>
                  block.stepIndex !== null && setSaved(followStep(steps, block.stepIndex, choiceIndex, outcome))
                }
              />
            ))}
          </ol>
          <p
            data-testid="ab-tree-ending"
            style={{ ...monoText(), margin: 0, padding: '11px 0', borderTop: `1px solid ${redesignHairline.strong}`, color: redesignText.muted }}
          >
            {endingText(ending)}
          </p>
        </>
      )}
    </div>
  )
}

function KeepAsSceneButton({ generation, style }: { generation: ABTestGeneration; style: CSSProperties }) {
  const { canCreate, creating, createNewScene } = useNewScene()
  if (!canCreate) return null
  return (
    <button
      type="button"
      data-testid={`ab-test-keep-${generation.id}`}
      disabled={creating}
      onClick={() =>
        void createNewScene({
          document: generation.document as Record<string, unknown>,
          title: `${generation.templateName} #${generation.index + 1}`,
        })
      }
      style={style}
    >
      Garder comme scène
    </button>
  )
}

export function ABTreeReading({ generation, buttonStyle }: { generation: ABTestGeneration; buttonStyle: CSSProperties }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9, marginTop: 8 }}>
        <button
          type="button"
          data-testid={`ab-test-read-${generation.id}`}
          aria-expanded={open}
          onClick={() => setOpen((shown) => !shown)}
          style={buttonStyle}
        >
          {open ? 'Fermer la lecture' : 'Lire l’arbre'}
        </button>
        <KeepAsSceneButton generation={generation} style={buttonStyle} />
      </div>
      {open && <ABTreeReader generation={generation} />}
    </>
  )
}
