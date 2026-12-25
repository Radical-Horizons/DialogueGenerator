/**
 * Réponses d'un bloc de script (board `Main`) : numéro et état mono suivent la réponse, les
 * marges aussi ; un clic dans le texte ne suit pas, il y monte le champ d'écriture (story 18.6).
 * Au survol ou au focus d'une réponse, son bouton de suppression ; « + Réponse » sous la liste
 * (lot B). Ni l'un ni l'autre ne suit la réponse. Une réponse sans test ni suite se termine par
 * « ■ Fin », montré de la même façon ; sa puce « ■ FIN » prend la place de « SUITE À ÉCRIRE » et
 * retire la fin d'un clic (story 20.8, lot B). Scène à deux PNJ : « → NOM » à la place de « SUITE
 * ÉCRITE » quand la suite est dite par un autre locuteur (story 20.10, board `Etats` 07).
 * Au téléphone (story 20.18 lot A, board `Mobile`) : numéro et texte seuls sur la ligne, l'état et
 * « ■ Fin » passent sous le texte avec les puces ; toute cible y fait 44 px de haut. Même rangée
 * sous un pointeur grossier, à toute largeur (story 20.18 lot B).
 */
import { useId, type CSSProperties, type ReactNode, type Ref } from 'react'
import { DialogueChoiceField } from '../DialogueChoiceField'
import { DiagnosticFixes, DiagnosticMeta } from '../DiagnosticMark'
import { useChoiceDiagnostics } from '../../../store/sceneDiagnosticsStore'
import { GeneratedTintContext } from '../../shared/generatedTint'
import { useGeneratedProvenance } from '../../../store/writeSlotStore'
import {
  intendedEndButtonStyle,
  removeChoiceButtonStyle,
  rowTargetSize,
  setIntendedEnd,
  useRowReveal,
  useTouchDensity,
} from '../choiceRowGestures'
import { IntendedEndChip } from '../intendedEnd'
import { chainStopProps } from '../fieldChain'
import { isIntendedEnd, isOpenTarget } from '../../../utils/graphChoiceLabels'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import {
  redesignAccent,
  redesignHairline,
  redesignPalette,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import {
  choiceIsEmpty,
  choiceIsTested,
  choiceState,
  pad2,
  SCRIPT_OUTCOME_LABELS,
  scriptChoiceChipItems,
  type ScriptChoice,
  type ScriptOutcome,
  type ScriptStep,
} from '../../../utils/scriptPath'
import { ScriptOutcomeSelector } from './ScriptOutcomeSelector'
import { MechanicChips } from '../mechanics/MechanicChips'
import { useLotResponseMarks } from '../lot/useSceneLot'
import {
  addMechanicChipStyle,
  touchAddMechanicChipStyle,
  touchMechanicChipStyle,
} from '../mechanics/mechanicChipsModel'
import { monoText, nextSpeakerLabel, scriptAddChoiceButtonStyle } from './scriptModel'
import { useScenePhone } from '../../../hooks/useSceneBinderLayout'

/** Description du champ d'une réponse vide (l'état visible, lui, est un bouton « Suivre… »). */
export const SCRIPT_EMPTY_RESPONSE_DESCRIPTION = '▲ RÉPONSE VIDE'

/** Ligne d'une réponse ; son bouton de suppression se montre au survol ou au focus. */
function ResponseRow({
  removable,
  selected,
  children,
}: {
  removable: boolean
  selected: boolean
  children: (removeShown: boolean) => ReactNode
}) {
  const { shown, rowProps } = useRowReveal(removable)
  return (
    <li
      data-testid="script-response"
      data-selected={selected || undefined}
      {...rowProps}
      style={{
        borderBottom: `1px solid ${redesignHairline.standard}`,
        background: selected ? redesignAccent.selectedBg : 'transparent',
        boxShadow: selected ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
      }}
    >
      {children(shown)}
    </li>
  )
}

/** Puce mécanique du Script : 24 px comme sur la carte (cible WCAG 2.5.8, README § 11). */
const scriptChipStyle: CSSProperties = {
  ...monoText(),
  height: 24,
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  padding: '0 8px',
  borderRadius: 99,
  border: `1px solid ${redesignPalette.border}`,
  background: 'transparent',
  color: redesignText.muted,
  whiteSpace: 'nowrap',
}

/** Téléphone et doigt : puces et « + » de 44 px (README § 11, cibles sous 768 px). */
const phoneChipStyle: CSSProperties = touchMechanicChipStyle(scriptChipStyle)

const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
}

export function ScriptResponses({
  nodeId,
  readOnly,
  onEditingChange,
  choices,
  step,
  playerName,
  onFollow,
  onAdd,
  addButtonRef,
  onRemove,
  nextSpeakerOf,
}: {
  nodeId: string
  /** Invité ou sans droit : le texte se lit, rien ne s'y écrit. */
  readOnly: boolean
  onEditingChange: (field: string, editing: boolean) => void
  choices: ScriptChoice[]
  step: ScriptStep | null
  playerName: string
  onFollow: (choiceIndex: number, outcome?: ScriptOutcome) => void
  /** Absent : pas de « + Réponse » (lecture seule, maximum du schéma atteint). */
  onAdd?: () => void
  /** Reçoit le focus après une suppression (`useFocusAddAfterRemoval`). */
  addButtonRef?: Ref<HTMLButtonElement>
  /** Absent : pas de suppression (lecture seule). */
  onRemove?: (choiceKey: string) => void
  /** Deux PNJ ou plus : locuteur de la suite écrite s'il change, sinon `null`. */
  nextSpeakerOf?: (choice: ScriptChoice) => string | null
}) {
  const idPrefix = useId()
  const generated = useGeneratedProvenance(nodeId)
  // Lot (story 20.12 lot B) : état de lot de chaque réponse, marquage actif.
  const lotMarks = useLotResponseMarks(nodeId)
  // Diagnostics continus (story 20.14) : une réponse en erreur porte sa marque à sa place.
  const diagnosticOf = useChoiceDiagnostics(nodeId)
  // Téléphone, ou pointeur grossier (tablette, story 20.18 lot B) : même rangée tactile de 44 px,
  // sans survol. À la souris au-dessus de 768 px, rien ne change.
  const phoneWidth = useScenePhone()
  const coarse = useTouchDensity()
  const phone = phoneWidth || coarse
  const touch = rowTargetSize(phone)
  return (
    <div style={{ margin: 'var(--dg-reading-gap-md, 20px) 0 34px' }}>
      <span
        style={{
          ...monoText(10, '0.12em'),
          display: 'block',
          marginBottom: 9,
          color: redesignText.label,
          textTransform: 'uppercase',
        }}
      >
        {`${playerName} — ${choices.length} ${choices.length > 1 ? 'RÉPONSES' : 'RÉPONSE'}`}
      </span>
      <ol
        aria-label="Réponses"
        style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: `1px solid ${redesignHairline.standard}` }}
      >
        {choices.map((choice, index) => {
          const selected = step?.choiceIndex === index
          const tested = choiceIsTested(choice)
          const num = pad2(index + 1)
          const state = choiceState(choice)
          const nextSpeaker = nextSpeakerOf?.(choice) ?? null
          const lotMark = lotMarks.get(index)
          const baseState =
            selected && tested && step?.outcome !== undefined && !state.pending
              ? SCRIPT_OUTCOME_LABELS[step.outcome]
              : nextSpeaker
                ? nextSpeakerLabel(nextSpeaker)
                : state.label
          const shownState = lotMark && !state.pending ? (tested ? `${baseState} · ${lotMark.label}` : lotMark.label) : baseState
          const stateColor = state.pending
            ? redesignState.pending
            : lotMark
              ? lotMark.pendingOnly
                ? redesignState.pending
                : redesignAccent.text
              : redesignText.muted
          const follow = () => onFollow(index, tested ? (selected ? step?.outcome : undefined) : undefined)
          const key = choiceKeyOf(choice, index)
          const emptyId = `${idPrefix}-empty-${index}`
          const empty = choiceIsEmpty(choice)
          const diagnostic = diagnosticOf(key)
          // Mêmes conditions que la carte : réponse sans test et sans suite écrite.
          const canEnd =
            onRemove !== undefined && !tested && !isIntendedEnd(choice) && isOpenTarget(choice.targetNode)
          return (
            <ResponseRow key={key} removable={onRemove !== undefined} selected={selected}>
              {(hoverShown) => {
              // Au téléphone, aucun survol : × et « ■ Fin » restent visibles (story 20.18 lot A).
              const removeShown = hoverShown || phone
              const stateEl = state.intendedEnd ? (
                  <span data-script-response-state style={{ display: 'flex', alignItems: 'center', height: phone ? touch : 23 }}>
                    <IntendedEndChip
                      nodeId={nodeId}
                      choiceKey={key}
                      num={num}
                      readOnly={onRemove === undefined}
                      style={{
                        ...monoText(),
                        height: onRemove === undefined ? 24 : touch,
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '0 8px',
                        borderRadius: 99,
                        border: `1px solid ${redesignPalette.border}`,
                        background: 'transparent',
                        color: redesignText.muted,
                        whiteSpace: 'nowrap',
                        cursor: onRemove === undefined ? 'inherit' : 'pointer',
                      }}
                    />
                  </span>
                ) : diagnostic ? (
                  <button
                    type="button"
                    aria-label={`Suivre la réponse ${num} · ${diagnostic.meta}`}
                    data-script-response-state
                    data-diagnostic={diagnostic.kind}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      lineHeight: '23px',
                      cursor: 'pointer',
                      ...(phone ? { minHeight: touch } : {}),
                    }}
                  >
                    <DiagnosticMeta diagnostic={diagnostic} />
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label={`Suivre la réponse ${num} · ${shownState}`}
                    data-script-response-state
                    data-lot-mark={lotMark ? lotMark.label : undefined}
                    style={{
                      ...monoText(),
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      lineHeight: '23px',
                      color: stateColor,
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                      ...(phone ? { minHeight: touch } : {}),
                    }}
                  >
                    {shownState}
                  </button>
                )
              const endEl =
                onRemove && canEnd ? (
                  <button
                    type="button"
                    data-testid="script-intended-end"
                    {...chainStopProps}
                    aria-label={`Terminer la scène sur la réponse ${num}`}
                    title={`Terminer la scène sur la réponse ${num}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      setIntendedEnd(nodeId, key, true)
                    }}
                    style={{ ...intendedEndButtonStyle(removeShown, touch), background: 'transparent' }}
                  >
                    ■ Fin
                  </button>
                ) : null
              const chipsEditable = !(readOnly || onRemove === undefined)
              return (
              <>
              <div
                onClick={follow}
                style={{
                  display: 'grid',
                  gridTemplateColumns: phone
                    ? onRemove
                      ? `26px minmax(0, 1fr) ${touch}px`
                      : '26px minmax(0, 1fr)'
                    : onRemove
                      ? '28px minmax(0, 1fr) auto auto 24px'
                      : '28px minmax(0, 1fr) auto',
                  columnGap: phone ? 7 : 9,
                  alignItems: 'start',
                  padding: phone
                    ? '0 0 0 10px'
                    : 'var(--dg-reading-row-pad, 11px) 12px var(--dg-reading-row-pad, 11px) 10px',
                  cursor: 'pointer',
                }}
              >
                <button
                  type="button"
                  aria-label={`Suivre la réponse ${num}`}
                  aria-pressed={selected}
                  data-script-response
                  style={{
                    ...monoText(11, '0'),
                    border: 'none',
                    background: 'transparent',
                    padding: phone ? '11px 0 0' : 0,
                    textAlign: 'left',
                    lineHeight: '23px',
                    color: redesignText.muted,
                    cursor: 'pointer',
                    ...(phone
                      ? { height: touch, boxSizing: 'border-box' as const, display: 'flex', alignItems: 'flex-start' }
                      : {}),
                  }}
                >
                  {num}
                </button>
                <div style={{ minWidth: 0, padding: phone ? '11px 0' : undefined }}>
                  <div
                    data-testid="script-response-text"
                    onClick={(event) => event.stopPropagation()}
                    style={{ display: 'block', cursor: 'text' }}
                  >
                    <div style={{ display: 'block', color: selected ? redesignText.strong : redesignText.body }}>
                      <GeneratedTintContext.Provider
                        value={generated !== null && Boolean(choice.text) && generated.choices[key] === choice.text}
                      >
                      <DialogueChoiceField
                        nodeId={nodeId}
                        choiceKey={key}
                        readOnly={readOnly}
                        variant="script"
                        label={`Réponse ${num}`}
                        acceptEditRequest
                        describedBy={empty ? emptyId : undefined}
                        onEditingChange={(editing) => onEditingChange(`choice:${key}`, editing)}
                      />
                      </GeneratedTintContext.Provider>
                    </div>
                    {empty && (
                      <span id={emptyId} style={visuallyHidden}>
                        {diagnostic ? diagnostic.meta : SCRIPT_EMPTY_RESPONSE_DESCRIPTION}
                      </span>
                    )}
                  </div>
                  {diagnostic && <DiagnosticFixes diagnostic={diagnostic} readOnly={readOnly} num={num} />}
                  {/* Puces et « + » (story 20.9 lot A) : 24 px, comme sur la carte. */}
                  <MechanicChips
                    nodeId={nodeId}
                    choiceKey={key}
                    num={num}
                    items={scriptChoiceChipItems(choice)}
                    readOnly={readOnly || onRemove === undefined}
                    canAdd={!empty}
                    chipStyle={phone && chipsEditable ? phoneChipStyle : scriptChipStyle}
                    addStyle={phone ? touchAddMechanicChipStyle : addMechanicChipStyle}
                    touch={phone}
                    style={{ marginTop: 7 }}
                    extra={
                      phone ? (
                        <>
                          {stateEl}
                          {endEl}
                        </>
                      ) : undefined
                    }
                  />
                </div>
                {!phone && stateEl}
                {!phone && onRemove && (
                  <span style={{ display: 'flex', alignItems: 'center', height: 23 }}>{endEl}</span>
                )}
                {onRemove && (
                  <button
                    type="button"
                    data-testid="script-remove-choice"
                    {...chainStopProps}
                    aria-label={`Supprimer la réponse ${num}`}
                    title={`Supprimer la réponse ${num}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      onRemove(key)
                    }}
                    style={{ ...removeChoiceButtonStyle(removeShown, touch), background: 'transparent' }}
                  >
                    ×
                  </button>
                )}
              </div>
              {selected && tested && step?.outcome !== undefined && (
                <ScriptOutcomeSelector outcome={step.outcome} onPick={(outcome) => onFollow(index, outcome)} />
              )}
              </>
              )
              }}
            </ResponseRow>
          )
        })}
      </ol>
      {onAdd && (
        <button
          ref={addButtonRef}
          type="button"
          data-testid="script-add-choice"
          {...chainStopProps}
          onClick={onAdd}
          style={phone ? { ...scriptAddChoiceButtonStyle, height: touch, paddingLeft: 43 } : scriptAddChoiceButtonStyle}
        >
          + Réponse
        </button>
      )}
    </div>
  )
}
