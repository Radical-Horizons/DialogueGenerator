/**
 * Popover « Mécaniques de la réplique » (story 20.9 lot B, board `Graphe`) : condition d'entrée et
 * flag posé de la réplique elle-même, que seul le panneau de droite écrivait. Même socle que celui
 * de la réponse (`AnchoredMechanicsPopover`) : un seul popover ouvert dans l'app, ancré sous le
 * bouton qui l'a ouvert (COND., ENTRÉE, POSE), ÉCHAP qui rend le focus à ce bouton.
 *
 * Le flag se saisit en majuscules (les minuscules converties à la frappe) ; seul un flag au format
 * Unity s'écrit ; sinon le pied le dit et nomme le flag réellement enregistré. Vidé, `consequences`
 * part entier, `description` comprise (le schéma Unity exige un flag) ; CTRL+Z le rend.
 */
import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { UNITY_FLAG_PATTERN } from '../../../store/types/graphState'
import { redesignControl, redesignFont, redesignRadius, redesignState, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { STORE_UNDO_ATTRIBUTE } from '../../../hooks/useKeyboardShortcuts'
import { ConditionEditor } from '../../graph/conditions/ConditionEditor'
import { scriptNodeTitle } from '../../../utils/scriptPath'
import { formatVisibilityConditionsSummary } from '../../../utils/visibilityConditions'
import type { VisibilityConditionsBlock } from '../../../types/visibilityConditions'
import { AnchoredMechanicsPopover, MechanicsRow } from './AnchoredMechanicsPopover'
import { mechanicsRowsStyle } from './mechanicChipsModel'
import { NodeMechanicsForm } from './choiceMechanicsForm'
import { FLAG_PLACEHOLDER, LINE_ENTRY_ALWAYS, LINE_MECHANICS_ANCHOR, lineFlagOf } from './lineMechanicsModel'

const flagInputStyle: CSSProperties = {
  height: 26,
  minWidth: 0,
  width: '100%',
  boxSizing: 'border-box',
  padding: '0 7px',
  borderRadius: redesignRadius.control,
  background: redesignSurface.panel,
  color: redesignText.body,
  fontFamily: redesignFont.mono,
  fontSize: '11px',
  letterSpacing: '0.04em',
}

export function LineMechanicsPopover({
  nodeId,
  anchor,
  getAnchorElement,
  isInsideOwner,
  onClose,
}: {
  nodeId: string
  /** Bouton qui l'a ouvert : COND. et ENTRÉE déplient la condition, POSE focalise le flag. */
  anchor: string
  getAnchorElement: () => HTMLElement | null
  isInsideOwner: (target: Node) => boolean
  onClose: (restoreFocus: boolean) => void
}) {
  const node = useGraphStore((s) => s.nodes.find((n) => n.id === nodeId))
  const data = node?.data as Record<string, unknown> | undefined
  const [conditionOpen, setConditionOpen] = useState(anchor !== LINE_MECHANICS_ANCHOR.flag)
  const flagRef = useRef<HTMLInputElement>(null)
  const storeFlag = lineFlagOf(data)
  /** Saisie du flag depuis son dernier écho du store ; `null` : le champ montre le store. */
  const [flagDraft, setFlagDraft] = useState<string | null>(null)
  useEffect(() => setFlagDraft(null), [storeFlag])

  if (!node || !data) return null

  const flagShown = flagDraft ?? storeFlag
  const flagInvalid = flagDraft !== null && flagDraft.trim() !== '' && !UNITY_FLAG_PATTERN.test(flagDraft.trim())
  const visibility = data.visibilityConditions as VisibilityConditionsBlock | undefined
  const condition = formatVisibilityConditionsSummary(visibility)
  const title = scriptNodeTitle({
    id: nodeId,
    title: data.title as string | undefined,
    displayName: data.displayName as string | undefined,
  })

  const onFlagChange = (event: ChangeEvent<HTMLInputElement>) => {
    // Minuscules converties à la frappe, curseur gardé : le champ ne saute pas en fin de texte.
    const field = event.target
    const { selectionStart, selectionEnd } = field
    const upper = field.value.toUpperCase()
    if (upper !== field.value) {
      field.value = upper
      field.setSelectionRange(selectionStart, selectionEnd)
    }
    setFlagDraft(upper)
    const flag = upper.trim()
    if (flag === '' || UNITY_FLAG_PATTERN.test(flag)) {
      useGraphStore.getState().updateNodeMechanics(nodeId, 'consequences', flag)
    }
  }

  return (
    <AnchoredMechanicsPopover
      label="Mécaniques de la réplique"
      testId="line-mechanics-popover"
      title={`Mécaniques — réplique, ${title}`}
      footer={
        flagInvalid ? `FLAG INVALIDE — ENREGISTRÉ : ${storeFlag || 'aucun flag'}` : 'ENREGISTRÉ AU FIL DE LA SAISIE'
      }
      footerTestId="line-mechanics-footer"
      footerEmphasis={flagInvalid}
      getAnchorElement={getAnchorElement}
      isInsideOwner={isInsideOwner}
      getInitialFocus={anchor === LINE_MECHANICS_ANCHOR.flag ? () => flagRef.current : undefined}
      onClose={onClose}
    >
      <NodeMechanicsForm nodeId={nodeId} visibilityConditions={visibility}>
        <div style={mechanicsRowsStyle}>
          <MechanicsRow
            label="Condition d'entrée"
            summary={condition || LINE_ENTRY_ALWAYS}
            mono={false}
            empty={!condition}
            open={conditionOpen}
            onToggle={() => setConditionOpen((open) => !open)}
          >
            <ConditionEditor variant="node" />
          </MechanicsRow>
          <label htmlFor={`${nodeId}-line-flag`} style={{ color: redesignText.secondary }}>
            Flag posé
          </label>
          <input
            ref={flagRef}
            id={`${nodeId}-line-flag`}
            type="text"
            aria-label="Flag posé"
            aria-invalid={flagInvalid}
            {...{ [STORE_UNDO_ATTRIBUTE]: '' }}
            autoComplete="off"
            spellCheck={false}
            placeholder={FLAG_PLACEHOLDER}
            value={flagShown}
            onChange={onFlagChange}
            style={{
              ...flagInputStyle,
              gridColumn: '2 / 4',
              border: `1px solid ${flagInvalid ? redesignState.error : redesignControl.inputBorder}`,
            }}
          />
        </div>
      </NodeMechanicsForm>
    </AnchoredMechanicsPopover>
  )
}
