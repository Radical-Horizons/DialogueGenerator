import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { useGeneratedProvenance } from '../../../../store/writeSlotStore'
import { redesignSurface } from '../../../../theme/redesignTokens'
import { estimateTextCardLineCount, TEXT_CARD_LINE_PX, TEXT_CARD_MAX_LINES } from '../../../../utils/textCardLayout'
import { DialogueLineField } from '../../../scene/DialogueLineField'
import { GeneratedTintContext } from '../../../shared/generatedTint'
import { TextCardCanvasHiddenContext } from '../textCardCanvasContext'
import { atMostOneCardSelected } from './cardGestures'
import { monoStyle } from './cardStyles'
import { EmptyLineMark } from './EmptyLineMark'

const MAX_TEXT_HEIGHT_PX = Math.ceil(TEXT_CARD_MAX_LINES * TEXT_CARD_LINE_PX)
/** Boîte du champ (board `Carte`, l. 35) : 8 + 9 px autour des 12 lignes, en lecture comme en écriture. */
const MAX_FIELD_HEIGHT_PX = MAX_TEXT_HEIGHT_PX + 17
/** Fondu sur la dernière ligne visible d'une réplique bornée (board `Carte`). */
const READ_ALL_FADE_PX = 46

/**
 * Réplique bornée à 12 lignes, dans le champ d'écriture (story 18.5b) ; au-delà, fondu et
 * « LIRE TOUT » tant que la carte n'est pas sélectionnée, et la molette zoome.
 */
export function CardLine({
  nodeId,
  line,
  speaker,
  selected,
  readOnly,
  technical,
  onEditingChange,
}: {
  nodeId: string
  line: string
  speaker: string
  selected: boolean
  readOnly: boolean
  /** Lentille Technique : 2 lignes sans mise en forme, sans fondu (story 20.9 lot B). */
  technical: boolean
  onEditingChange: (editing: boolean) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const canvasHidden = useContext(TextCardCanvasHiddenContext)
  const [editing, setEditing] = useState(false)
  const [overflowing, setOverflowing] = useState(
    () => estimateTextCardLineCount(line) > TEXT_CARD_MAX_LINES
  )

  useLayoutEffect(() => {
    const read = ref.current?.querySelector<HTMLElement>('[data-testid="dialogue-line-read"]')
    if (!read) return
    // Sans mise en page (tests), l'estimation de la disposition fait foi.
    setOverflowing(
      read.clientHeight > 0
        ? read.scrollHeight > read.clientHeight + 1
        : estimateTextCardLineCount(line) > TEXT_CARD_MAX_LINES
    )
  }, [line, selected, editing])

  const generated = useGeneratedProvenance(nodeId)
  if (readOnly && !line.trim()) {
    return (
      <EmptyLineMark nodeId={nodeId} testId="text-card-empty-line" />
    )
  }
  return (
    <GeneratedTintContext.Provider value={generated !== null && Boolean(line) && generated.line === line}>
    <div ref={ref} data-testid="text-card-line" style={{ position: 'relative' }}>
      <DialogueLineField
        nodeId={nodeId}
        readOnly={readOnly}
        label={`Réplique de ${speaker}`}
        variant={technical ? 'cardTech' : 'card'}
        maxHeight={MAX_FIELD_HEIGHT_PX}
        readScrollable={selected && !technical}
        canStartEditing={atMostOneCardSelected}
        acceptEditRequest={!canvasHidden}
        onEditingChange={(next) => {
          setEditing(next)
          onEditingChange(next)
        }}
      />
      {overflowing && !selected && !editing && !technical && (
        <div
          data-testid="text-card-read-all"
          aria-hidden
          style={{
            position: 'absolute',
            left: -6,
            right: -6,
            bottom: 0,
            height: READ_ALL_FADE_PX,
            display: 'flex',
            alignItems: 'flex-end',
            padding: '0 9px 9px',
            boxSizing: 'border-box',
            background: `linear-gradient(to bottom, transparent, ${redesignSurface.node} 78%)`,
            pointerEvents: 'none',
          }}
        >
          <span style={monoStyle}>▾ LIRE TOUT · CLIC</span>
        </div>
      )}
    </div>
    </GeneratedTintContext.Provider>
  )
}
