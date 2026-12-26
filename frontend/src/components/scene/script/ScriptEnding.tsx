/** Bout de la lecture : la suite à écrire, ou le renvoi vers une réplique déjà lue plus haut. */
import type { CSSProperties, RefObject } from 'react'
import type { WriteSlotTarget } from '../../../store/writeSlot/model'
import { redesignAccent, redesignDim } from '../../../theme/redesignTokens'
import { endingSlotKey, type ScriptReading } from '../../../utils/scriptPath'
import { useLotSlotMark } from '../lot/useSceneLot'
import { ScriptReturnLink } from './ScriptReturnLink'
import { ScriptSlot } from './ScriptSlot'
import { monoText } from './scriptModel'

interface ScriptEndingProps {
  ending: ScriptReading['ending']
  target: WriteSlotTarget | null
  speakerColor: string
  readOnly: boolean
  highlight: { rank: number; total: number } | null
  slotRef: RefObject<HTMLDivElement>
  sectionRef: RefObject<HTMLElement>
  /** Marge des pastilles, à gauche du texte. */
  inset: number
  /** Mode Focus : la suite est le bloc en lumière, ou non ; `null` hors du mode. */
  lit: boolean | null
  onWrite: () => void
  onBeforeGenerate: () => void
  onShowBlock: (nodeId: string) => void
}

export function ScriptEnding({
  ending,
  target,
  speakerColor,
  readOnly,
  highlight,
  slotRef,
  sectionRef,
  inset,
  lit,
  onWrite,
  onBeforeGenerate,
  onShowBlock,
}: ScriptEndingProps) {
  const lotMark = useLotSlotMark(endingSlotKey(ending))
  if (ending.kind === 'return') {
    return (
      <ScriptReturnLink testId="script-return" title={ending.title} inset={inset} onGo={() => onShowBlock(ending.targetId)} />
    )
  }
  if (ending.kind !== 'slot') return null

  const style: CSSProperties = {
    scrollMarginTop: 34,
    paddingLeft: inset,
    ...(lit !== null && {
      opacity: lit ? 1 : redesignDim.focusBlock,
      transition: 'opacity var(--dg-motion-base, 160ms) ease-out',
    }),
  }
  return (
    <div ref={slotRef} style={style}>
      {lotMark && (
        <span
          data-testid="script-slot-lot-mark"
          style={{ ...monoText(10, '0.08em'), display: 'block', marginBottom: 9, color: redesignAccent.text }}
        >
          {lotMark}
        </span>
      )}
      <ScriptSlot
        target={target ?? { parentNodeId: ending.parentNodeId, choiceIndex: null, outcome: null, speaker: '' }}
        onBeforeGenerate={onBeforeGenerate}
        label="Suite à écrire"
        linkText={`SUITE DE LA ${ending.link} — À ÉCRIRE`}
        sideLabel={`SUITE DE LA ${ending.link}`}
        speakerColor={speakerColor}
        readOnly={readOnly}
        onWrite={onWrite}
        highlight={highlight}
        sectionRef={sectionRef}
      />
    </div>
  )
}
