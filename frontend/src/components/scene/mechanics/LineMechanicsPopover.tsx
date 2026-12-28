/**
 * Popover « Mécaniques de la réplique » (story 20.9 lot B, board `Graphe`) : condition d'entrée et
 * flag posé de la réplique elle-même. Même socle que celui
 * de la réponse (`AnchoredMechanicsPopover`) : un seul popover ouvert dans l'app, ancré sous le
 * bouton qui l'a ouvert (COND., ENTRÉE, POSE), ÉCHAP qui rend le focus à ce bouton.
 *
 * Le flag se saisit en majuscules (les minuscules converties à la frappe) ; seul un flag au format
 * Unity s'écrit ; sinon le pied le dit et nomme le flag réellement enregistré. Vidé, `consequences`
 * part entier, `description` comprise (le schéma Unity exige un flag) ; CTRL+Z le rend.
 *
 * Story 20.19 (R21) : le flag doit en plus venir du catalogue (`FlagCatalog.csv`) ou des flags du
 * dialogue ; sinon il n'est pas écrit, la raison et la suggestion s'affichent sous le champ, et le
 * pied nomme le flag réellement enregistré. Catalogue injoignable : seul le format compte. Un flag du
 * catalogue en minuscules (presque tous) est refusé par le format Unity : le refus dit le geste.
 */
import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { UNITY_FLAG_PATTERN } from '../../../store/types/graphState'
import { redesignControl, redesignFont, redesignRadius, redesignState, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { STORE_UNDO_ATTRIBUTE } from '../../../hooks/useKeyboardShortcuts'
import { ConditionEditor } from '../../graph/conditions/ConditionEditor'
import { scriptNodeTitle } from '../../../utils/scriptPath'
import { formatVisibilityConditionsSummary } from '../../../utils/visibilityConditions'
import type { VisibilityConditionsBlock } from '../../../types/visibilityConditions'
import { useFlagCatalog } from '../../../hooks/useFlagCatalog'
import { useCatalogField, type CatalogFieldMode } from '../../../hooks/useCatalogField'
import { resolveFlag, type CatalogResolution } from '../../../utils/mechanicsCatalog'
import { CatalogRefusal } from '../../shared/CatalogRefusal'
import { AnchoredMechanicsPopover, MechanicsRow } from './AnchoredMechanicsPopover'
import { useFieldHelp } from '../../help/useFieldHelp'
import { mechanicsLabelStyle, mechanicsRowsStyle } from './mechanicChipsModel'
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

/** Flag connu que le format Unity refuse ici, sous sa forme du catalogue. */
const unwritableFlag = (resolution: CatalogResolution): string | null =>
  resolution.known && !UNITY_FLAG_PATTERN.test(resolution.value) ? resolution.value : null

const unwritableFlagMessage = (flag: string): string =>
  `« ${flag} » est au catalogue, mais Unity n'accepte ici que des majuscules, des chiffres et _. Le poser par un effet de réponse et l'ajouter dans « Flags du dialogue ».`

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
  const [conditionPending, setConditionPending] = useState(false)
  const [conditionRefused, setConditionRefused] = useState(false)
  const flagHelp = useFieldHelp('lineFlag')
  const flagRef = useRef<HTMLInputElement>(null)
  const storeFlag = lineFlagOf(data)
  const { flags, status } = useFlagCatalog()
  const bindings = useGraphStore((s) => s.dialogueFlagBindings)
  const catalogIds = useMemo(() => flags.map((flag) => flag.id), [flags])
  const dialogueIds = useMemo(() => (bindings ?? []).map((binding) => binding.flagId), [bindings])
  // Catalogue vide ou injoignable : seul le format compte (comportement d'avant).
  const checked = status === 'ready' && catalogIds.length > 0
  const flagMode: CatalogFieldMode = status === 'loading' || status === 'idle' ? 'wait' : 'check'
  const resolveLineFlag = (raw: string): CatalogResolution => {
    const flag = raw.trim()
    if (!UNITY_FLAG_PATTERN.test(flag)) return { known: false, suggestion: null, prefix: false }
    if (!checked || flag === storeFlag) return { known: true, value: flag }
    const resolution = resolveFlag(flag, catalogIds, dialogueIds)
    // Connu, mais sous une forme que `consequences.flag` n'accepte pas : l'écrire échouerait en silence.
    return unwritableFlag(resolution) ? { known: false, suggestion: null, prefix: false } : resolution
  }
  const field = useCatalogField({
    stored: storeFlag,
    mode: flagMode,
    resolve: resolveLineFlag,
    onCommit: (flag) => useGraphStore.getState().updateNodeMechanics(nodeId, 'consequences', flag),
    transform: (raw) => raw.toUpperCase(),
  })

  if (!node || !data) return null

  const flagShown = field.shown
  const draftFlag = flagShown.trim()
  const formatInvalid = draftFlag !== '' && draftFlag !== storeFlag && !UNITY_FLAG_PATTERN.test(draftFlag)
  const unwritable =
    checked && !formatInvalid && field.refused ? unwritableFlag(resolveFlag(draftFlag, catalogIds, dialogueIds)) : null
  // Hors catalogue seulement quand la raison s'affiche ; avant (« CADRAN_ »), la saisie est en cours.
  const outsideCatalog = !formatInvalid && !unwritable && Boolean(field.refused)
  const flagTyping = !formatInvalid && field.pending && !field.refused
  // Le refus de format est immédiat, comme avant (« 1ER », « MET- »).
  const flagInvalid = formatInvalid || Boolean(field.refused)
  const refusal = formatInvalid ? null : field.refused ?? field.storedUnknown
  const visibility = data.visibilityConditions as VisibilityConditionsBlock | undefined
  const condition = formatVisibilityConditionsSummary(visibility)
  const title = scriptNodeTitle({
    id: nodeId,
    title: data.title as string | undefined,
    displayName: data.displayName as string | undefined,
  })

  const saved = storeFlag || 'aucun flag'
  const footer = formatInvalid
    ? `FLAG INVALIDE — ENREGISTRÉ : ${saved}`
    : unwritable
    ? 'FLAG REFUSÉ — NON ENREGISTRÉ'
    : flagTyping && flagMode === 'wait'
      ? `CATALOGUE EN CHARGEMENT — ENREGISTRÉ : ${saved}`
      : outsideCatalog
        ? `FLAG HORS CATALOGUE — ENREGISTRÉ : ${saved}`
        : flagTyping
          ? `SAISIE EN COURS — ENREGISTRÉ : ${saved}`
          : conditionRefused
            ? 'HORS CATALOGUE — NON ENREGISTRÉ'
            : conditionPending
              ? flagMode === 'wait'
                ? 'CATALOGUE EN CHARGEMENT — NON ENREGISTRÉ'
                : 'SAISIE EN COURS — NON ENREGISTRÉ'
              : 'ENREGISTRÉ AU FIL DE LA SAISIE'

  return (
    <AnchoredMechanicsPopover
      label="Mécaniques de la réplique"
      testId="line-mechanics-popover"
      title={`Mécaniques — réplique, ${title}`}
      footer={footer}
      footerTestId="line-mechanics-footer"
      footerEmphasis={flagInvalid || conditionRefused}
      getAnchorElement={getAnchorElement}
      isInsideOwner={isInsideOwner}
      getInitialFocus={anchor === LINE_MECHANICS_ANCHOR.flag ? () => flagRef.current : undefined}
      onClose={onClose}
    >
      <NodeMechanicsForm nodeId={nodeId} visibilityConditions={visibility}>
        <div style={mechanicsRowsStyle}>
          <MechanicsRow
            label="Condition d'entrée"
            help="entryCondition"
            summary={condition || LINE_ENTRY_ALWAYS}
            mono={false}
            empty={!condition}
            open={conditionOpen}
            onToggle={() => setConditionOpen((open) => !open)}
          >
            <ConditionEditor variant="node" onPendingChange={setConditionPending} onRefusedChange={setConditionRefused} />
          </MechanicsRow>
          <span style={mechanicsLabelStyle}>
            <label htmlFor={`${nodeId}-line-flag`}>Flag posé</label>
            {flagHelp.button}
          </span>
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
            list={`${nodeId}-line-flag-options`}
            aria-describedby={refusal ? `${nodeId}-line-flag-catalog` : undefined}
            value={flagShown}
            onChange={(event) => {
              // Minuscules converties à la frappe, curseur gardé : le champ ne saute pas en fin de texte.
              const input = event.target
              const { selectionStart, selectionEnd } = input
              const upper = input.value.toUpperCase()
              if (upper !== input.value) {
                input.value = upper
                input.setSelectionRange(selectionStart, selectionEnd)
              }
              field.change(upper)
            }}
            onBlur={field.settle}
            onKeyDown={(event) => {
              if (event.key === 'Enter') field.settle()
            }}
            style={{
              ...flagInputStyle,
              gridColumn: '2 / 4',
              border: `1px solid ${flagInvalid ? redesignState.error : redesignControl.inputBorder}`,
            }}
          />
          <datalist id={`${nodeId}-line-flag-options`}>
            {[...new Set([...catalogIds, ...dialogueIds])].map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
          {flagHelp.note && <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>{flagHelp.note}</div>}
          {refusal && (
            <CatalogRefusal
              id={`${nodeId}-line-flag-catalog`}
              kind="flag"
              value={field.refused ? flagShown : storeFlag}
              suggestion={refusal.suggestion}
              present={!field.refused}
              message={unwritable ? unwritableFlagMessage(unwritable) : undefined}
              // Une suggestion que le format refuse passe par la saisie : son refus s'affiche.
              onAccept={(flag) => (UNITY_FLAG_PATTERN.test(flag) ? field.accept(flag) : field.change(flag))}
              onCancel={field.refused ? field.cancel : undefined}
              style={{ gridColumn: '2 / 4' }}
            />
          )}
        </div>
      </NodeMechanicsForm>
    </AnchoredMechanicsPopover>
  )
}
