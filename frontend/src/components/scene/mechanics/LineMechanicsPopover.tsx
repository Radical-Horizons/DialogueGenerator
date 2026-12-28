/**
 * Popover « Mécaniques de la réplique » (story 20.9 lot B, board `Graphe`) : condition d'entrée et
 * flag posé de la réplique elle-même. Même socle que celui
 * de la réponse (`AnchoredMechanicsPopover`) : un seul popover ouvert dans l'app, ancré sous le
 * bouton qui l'a ouvert (COND., ENTRÉE, POSE), ÉCHAP qui rend le focus à ce bouton.
 *
 * Le jeu met le flag posé à vrai quand la réplique est jouée, et ignore un compteur ou un flag à états :
 * seuls les flags vrai ou faux du catalogue et du dialogue, à un format qu'il admet, se proposent et
 * s'écrivent (casse du catalogue gardée, le jeu la distingue). Sinon la raison s'affiche sous le champ,
 * et le pied nomme le flag réellement enregistré. Catalogue injoignable : seul le format compte. Vidé,
 * `consequences` part entier, `description` comprise (le schéma Unity exige un flag) ; CTRL+Z le rend.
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
import { useCatalogField, type CatalogFieldMode } from '../../../hooks/useCatalogField'
import { resolveFlag, type CatalogResolution } from '../../../utils/mechanicsCatalog'
import { CatalogRefusal } from '../../shared/CatalogRefusal'
import { flagNatureLabel, useFlagChoices, wrongNatureMessage, type FlagChoices } from '../../shared/flags/useFlagChoices'
import { AnchoredMechanicsPopover, MechanicsRow } from './AnchoredMechanicsPopover'
import { useFieldHelp } from '../../help/useFieldHelp'
import { mechanicsLabelStyle, mechanicsRowsStyle } from './mechanicChipsModel'
import { NodeMechanicsForm } from './choiceMechanicsForm'
import { LINE_ENTRY_ALWAYS, LINE_MECHANICS_ANCHOR, lineFlagOf } from './lineMechanicsModel'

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

const EFFECT_INSTEAD = 'Passer par un effet de réponse, après ajout dans « Flags du dialogue ».'

/** Pourquoi un flag connu ne se pose pas ici ; `null` s'il est inconnu. */
function unposableReason(raw: string, choices: FlagChoices): string | null {
  const { bool, compteur, enum: states } = choices.idsByNature
  const resolution = resolveFlag(raw, [...bool, ...compteur, ...states], [])
  if (!resolution.known) return null
  const flag = resolution.value
  if (bool.includes(flag)) {
    return `Le jeu refuse ici le nom « ${flag} » (accent, ou majuscule après « Flag_ »). ${EFFECT_INSTEAD}`
  }
  return `${wrongNatureMessage(flag, compteur.includes(flag) ? 'compteur' : 'enum', 'bool')} ${EFFECT_INSTEAD}`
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
  const [conditionPending, setConditionPending] = useState(false)
  const [conditionRefused, setConditionRefused] = useState(false)
  const flagHelp = useFieldHelp('lineFlag')
  const flagRef = useRef<HTMLInputElement>(null)
  const storeFlag = lineFlagOf(data)
  const choices = useFlagChoices()
  const posableIds = useMemo(() => choices.idsByNature.bool.filter((id) => UNITY_FLAG_PATTERN.test(id)), [choices])
  const checked = choices.mode === 'check'
  const flagMode: CatalogFieldMode = choices.mode === 'wait' ? 'wait' : 'check'
  const resolveLineFlag = (raw: string): CatalogResolution => {
    const flag = raw.trim()
    if (flag === storeFlag) return { known: true, value: flag }
    if (checked) return resolveFlag(flag, posableIds, [])
    return UNITY_FLAG_PATTERN.test(flag)
      ? { known: true, value: flag }
      : { known: false, suggestion: null, prefix: 'Flag_'.startsWith(flag) }
  }
  const field = useCatalogField({
    stored: storeFlag,
    mode: flagMode,
    resolve: resolveLineFlag,
    onCommit: (flag) => useGraphStore.getState().updateNodeMechanics(nodeId, 'consequences', flag),
  })

  if (!node || !data) return null

  const flagShown = field.shown
  const draftFlag = flagShown.trim()
  const formatInvalid = choices.mode === 'free' && Boolean(field.refused)
  const unposable = checked && field.refused ? unposableReason(draftFlag, choices) : null
  const flagInvalid = Boolean(field.refused)
  const flagTyping = field.pending && !flagInvalid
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
    : unposable
    ? 'FLAG REFUSÉ — NON ENREGISTRÉ'
    : flagTyping && flagMode === 'wait'
      ? `CATALOGUE EN CHARGEMENT — ENREGISTRÉ : ${saved}`
      : flagInvalid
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
            placeholder={flagNatureLabel('bool')}
            list={`${nodeId}-line-flag-options`}
            aria-describedby={refusal ? `${nodeId}-line-flag-catalog` : undefined}
            value={flagShown}
            onChange={(event) => field.change(event.target.value)}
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
            {posableIds.map((id) => (
              <option key={id} value={id}>
                {choices.catalogById[id]?.label}
              </option>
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
              message={unposable ?? undefined}
              onAccept={field.accept}
              onCancel={field.refused ? field.cancel : undefined}
              style={{ gridColumn: '2 / 4' }}
            />
          )}
        </div>
      </NodeMechanicsForm>
    </AnchoredMechanicsPopover>
  )
}
