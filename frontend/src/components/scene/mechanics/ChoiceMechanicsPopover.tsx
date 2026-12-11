/**
 * Popover « Mécaniques de la réponse » (story 20.9 lot A, board `Graphe`, prop `popover`) : un seul
 * pour toutes les mécaniques d'une réponse, ancré sous la puce qui l'a ouvert (au-dessus si la
 * place manque), hors du zoom du canvas. Test en tête s'il existe, puis Trait requis, Respect,
 * Influence, Condition, Effets : un résumé et « modifier » ou « + ajouter », qui déplie l'éditeur du
 * panneau. Chaque saisie s'écrit dans le store (`updateChoiceMechanics`).
 *
 * ÉCHAP (même dans un champ, sauf pour fermer une liste de suggestions) ou « ÉCHAP » ferment et
 * rendent le focus à la puce ; un clic dehors ferme en laissant le focus où l'auteur a cliqué. TAB
 * boucle dans le popover. Seul un test complet s'écrit : une saisie incomplète reste dans
 * l'éditeur, et le pied le dit.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useGraphStore } from '../../../store/graphStore'
import type { ChoiceMechanicsField } from '../../../store/types/graphState'
import {
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignNodeBorder,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { AttributeSkillTestEditor } from '../../graph/AttributeSkillTestEditor'
import { ConditionEditor } from '../../graph/conditions/ConditionEditor'
import { EffectEditor } from '../../graph/effects/EffectEditor'
import { TraitRequirementsEditor, type TraitRequirementValue } from '../../shared/TraitRequirementsEditor'
import { choiceHasNonemptyTest } from '../../../utils/graphChoiceLabels'
import { isCompleteAttributeSkillTest, parseAttributeSkillTest } from '../../../utils/attributeSkillTest'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import { scriptNodeTitle } from '../../../utils/scriptPath'
import { formatVisibilityConditionsSummary } from '../../../utils/visibilityConditions'
import { formatChoiceEffectsSummary } from '../../../utils/choiceEffects'
import { isStoreUndoField, isStoreUndoShortcut, STORE_UNDO_ATTRIBUTE } from '../../../hooks/useKeyboardShortcuts'
import type { VisibilityConditionsBlock } from '../../../types/visibilityConditions'
import type { ChoiceEffect } from '../../../types/choiceEffects'
import { ChoiceMechanicsForm } from './choiceMechanicsForm'
import { rowOfAnchor, type MechanicRow } from './mechanicChipsModel'

const MECHANICS_POPOVER_WIDTH_PX = 340
const ANCHOR_GAP_PX = 9
const VIEWPORT_MARGIN_PX = 12
/** Le popover commence un peu à gauche de sa puce (board `Graphe`). */
const ANCHOR_LEFT_SHIFT_PX = 40

const signedDelta = (value: number) => (value > 0 ? `+${value}` : `−${Math.abs(value)}`)

const monoValue: CSSProperties = { fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.body }

const linkButtonStyle: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: 'inherit',
  fontSize: '11.5px',
  color: redesignText.secondary,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

const deltaInputStyle: CSSProperties = {
  gridColumn: '2 / 4',
  height: 26,
  width: 90,
  boxSizing: 'border-box',
  padding: '0 7px',
  borderRadius: redesignRadius.control,
  border: `1px solid ${redesignControl.inputBorder}`,
  background: redesignSurface.panel,
  color: redesignText.body,
  fontFamily: redesignFont.mono,
  fontSize: '11px',
}

// Le popover vit dans un portail : ses événements React remonteraient à la carte ou au bloc du
// Script (sélection, « suivre la réponse », menu, déplacement au clavier). Ils s'arrêtent ici ;
// pas `mousedown` : les listes de suggestions se ferment sur celui du document.
const stopEvent = (event: SyntheticEvent) => event.stopPropagation()

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

/** TAB et MAJ+TAB bouclent du dernier contrôle au premier, et inversement. */
function trapTab(event: ReactKeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return
  const section = event.currentTarget
  const controls = Array.from(section.querySelectorAll<HTMLElement>(FOCUSABLE))
  if (controls.length === 0) {
    event.preventDefault()
    return
  }
  const first = controls[0]
  const last = controls[controls.length - 1]
  const active = document.activeElement
  if (event.shiftKey && (active === first || active === section)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

// CTRL+Z dans un champ dont la valeur vit dans le store (`data-store-undo`) : l'undo du store,
// servi par le raccourci global. L'éditeur de test n'en porte pas : sa saisie incomplète n'est pas
// dans le store, son CTRL+Z reste celui du champ. Toute autre touche reste au popover.
const onPopoverKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
  trapTab(event)
  if (isStoreUndoShortcut(event) && isStoreUndoField(event.target)) return
  event.stopPropagation()
}

/** Un champ du popover montre sa liste de suggestions : ÉCHAP la ferme, pas le popover. */
function suggestionListOpen(section: HTMLElement | null): boolean {
  const active = document.activeElement
  if (!section || !(active instanceof HTMLElement) || !section.contains(active)) return false
  if (active.getAttribute('aria-expanded') !== 'true') return false
  const list = active.getAttribute('aria-controls')
  return list !== null && document.getElementById(list) !== null
}

type Choice = Record<string, unknown> & {
  test?: unknown
  traitRequirements?: TraitRequirementValue[]
  respectDelta?: number | null
  influenceDelta?: number | null
  visibilityConditions?: VisibilityConditionsBlock
  choiceEffects?: ChoiceEffect[]
}

function Row({
  label,
  summary,
  mono,
  open,
  empty,
  onToggle,
  children,
}: {
  label: string
  summary: string
  mono: boolean
  open: boolean
  empty: boolean
  onToggle: () => void
  children?: ReactNode
}) {
  return (
    <>
      <span style={{ color: redesignText.secondary }}>{label}</span>
      <span
        style={{
          ...(mono && !empty ? monoValue : { color: redesignText.body }),
          minWidth: 0,
          overflowWrap: 'anywhere',
        }}
      >
        {summary}
      </span>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${open ? 'Replier' : empty ? 'Ajouter' : 'Modifier'} : ${label}`}
        onClick={onToggle}
        style={linkButtonStyle}
      >
        {open ? 'replier' : empty ? '+ ajouter' : 'modifier'}
      </button>
      {open && (
        <div {...{ [STORE_UNDO_ATTRIBUTE]: '' }} style={{ gridColumn: '1 / -1', minWidth: 0 }}>
          {children}
        </div>
      )}
    </>
  )
}

function DeltaField({ label, value, onChange }: { label: string; value: number | null | undefined; onChange: (v: string) => void }) {
  return (
    <input
      type="number"
      aria-label={label}
      value={typeof value === 'number' && Number.isFinite(value) ? value : ''}
      onChange={(event) => onChange(event.target.value)}
      style={deltaInputStyle}
    />
  )
}

export function ChoiceMechanicsPopover({
  nodeId,
  choiceKey,
  num,
  anchor,
  getAnchorElement,
  isInsideOwner,
  onClose,
}: {
  nodeId: string
  choiceKey: string
  /** Numéro affiché de la réponse (« 01 »). */
  num: string
  /** Puce qui l'a ouvert : décide de la rangée dépliée à l'ouverture. */
  anchor: string
  getAnchorElement: () => HTMLElement | null
  /** Clic dans la rangée de puces : ce n'est pas « dehors », la puce décide. */
  isInsideOwner: (target: Node) => boolean
  /** `restoreFocus` : le focus revient à la puce (ÉCHAP, bouton « ÉCHAP »). */
  onClose: (restoreFocus: boolean) => void
}) {
  const node = useGraphStore((s) => s.nodes.find((n) => n.id === nodeId))
  const choices = ((node?.data?.choices ?? []) as Choice[])
  const index = choices.findIndex((c, i) => choiceKeyOf(c, i) === choiceKey)
  const choice = index >= 0 ? choices[index] : undefined
  const idPrefix = useId()
  const sectionRef = useRef<HTMLElement>(null)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  const [openRow, setOpenRow] = useState<MechanicRow | null>(() => rowOfAnchor(anchor))
  const tested = choice ? choiceHasNonemptyTest(choice) : false
  const [testOpen, setTestOpen] = useState(tested)
  const showTest = tested || testOpen
  /** Saisie de l'éditeur de test depuis son dernier écho du store ; `null` : il montre le store. */
  const [testDraft, setTestDraft] = useState<string | null>(null)
  const storeTest = typeof choice?.test === 'string' ? choice.test : undefined
  useEffect(() => setTestDraft(null), [storeTest])
  const testIncomplete =
    showTest &&
    testDraft !== null &&
    !isCompleteAttributeSkillTest(parseAttributeSkillTest(testDraft)) &&
    (testDraft !== '' || tested)
  const lastRect = useRef<DOMRect | null>(null)

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const getAnchorRef = useRef(getAnchorElement)
  getAnchorRef.current = getAnchorElement
  const insideOwnerRef = useRef(isInsideOwner)
  insideOwnerRef.current = isInsideOwner

  // Suit la puce à l'écran (déplacement et zoom du canvas, défilement du Script).
  useLayoutEffect(() => {
    let frame = 0
    const follow = () => {
      // Puce disparue pendant l'édition (delta vidé, trait retiré) : le popover reste où il est.
      const element = getAnchorRef.current()
      if (element?.isConnected) lastRect.current = element.getBoundingClientRect()
      const rect = lastRect.current
      const section = sectionRef.current
      if (rect && section) {
        const height = section.offsetHeight
        const below = rect.bottom + ANCHOR_GAP_PX
        const above = rect.top - ANCHOR_GAP_PX - height
        const preferred = below + height > window.innerHeight && above >= VIEWPORT_MARGIN_PX ? above : below
        // Plus haut que la place de part et d'autre : borné à la fenêtre, son contenu défile.
        const top = Math.max(
          VIEWPORT_MARGIN_PX,
          Math.min(preferred, window.innerHeight - height - VIEWPORT_MARGIN_PX)
        )
        const left = Math.max(
          VIEWPORT_MARGIN_PX,
          Math.min(rect.left - ANCHOR_LEFT_SHIFT_PX, window.innerWidth - MECHANICS_POPOVER_WIDTH_PX - VIEWPORT_MARGIN_PX)
        )
        setPosition((previous) => (previous && previous.left === left && previous.top === top ? previous : { left, top }))
      }
      if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(follow)
    }
    follow()
    return () => {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
    }
  }, [])

  useLayoutEffect(() => {
    sectionRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    // En capture : ÉCHAP ferme le popover avant tout champ, la carte ou React Flow.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      if (suggestionListOpen(sectionRef.current)) return
      event.preventDefault()
      event.stopPropagation()
      onCloseRef.current(true)
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target || sectionRef.current?.contains(target) || insideOwnerRef.current(target)) return
      // Liste de suggestions d'un champ du popover, rendue à part dans `body`.
      if (target instanceof Element && target.closest('[role="listbox"]')) return
      onCloseRef.current(false)
    }
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [])

  if (!node || !choice) return null

  const write = (field: ChoiceMechanicsField, value: unknown) =>
    useGraphStore.getState().updateChoiceMechanics(nodeId, choiceKey, field, value)
  const toggle = (row: MechanicRow) => setOpenRow((current) => (current === row ? null : row))
  const title = scriptNodeTitle({
    id: nodeId,
    title: node.data?.title as string | undefined,
    displayName: node.data?.displayName as string | undefined,
  })
  const traits = choice.traitRequirements ?? []
  const traitSummary = traits
    .filter((requirement) => requirement.trait?.trim())
    .map((requirement) => `${requirement.trait} ≥ ${requirement.minValue ?? 0}`)
    .join(', ')
  const respect = typeof choice.respectDelta === 'number' && Number.isFinite(choice.respectDelta) ? choice.respectDelta : null
  const influence =
    typeof choice.influenceDelta === 'number' && Number.isFinite(choice.influenceDelta) ? choice.influenceDelta : null
  const condition = formatVisibilityConditionsSummary(choice.visibilityConditions)
  const effects = formatChoiceEffectsSummary(choice.choiceEffects)

  const rows = (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '92px minmax(0, 1fr) auto',
        gap: '7px 9px',
        alignItems: 'baseline',
        fontSize: '12px',
      }}
    >
      {!showTest && (
        <>
          <span style={{ color: redesignText.secondary }}>Test</span>
          <span style={{ color: redesignText.body }}>aucun</span>
          <button
            type="button"
            aria-label="Ajouter : Test"
            onClick={() => setTestOpen(true)}
            style={linkButtonStyle}
          >
            + ajouter
          </button>
        </>
      )}
      <Row
        label="Trait requis"
        summary={traitSummary || 'aucun'}
        mono
        empty={!traitSummary}
        open={openRow === 'trait'}
        onToggle={() => toggle('trait')}
      >
        <TraitRequirementsEditor
          idPrefix={`${idPrefix}-traits`}
          value={traits}
          onChange={(value) => write('traitRequirements', value)}
        />
      </Row>
      <Row
        label="Respect"
        summary={respect === null ? 'aucun' : signedDelta(respect)}
        mono
        empty={respect === null}
        open={openRow === 'respect'}
        onToggle={() => toggle('respect')}
      >
        <DeltaField label="Respect" value={respect} onChange={(value) => write('respectDelta', value)} />
      </Row>
      <Row
        label="Influence"
        summary={influence === null ? 'aucune' : signedDelta(influence)}
        mono
        empty={influence === null}
        open={openRow === 'influence'}
        onToggle={() => toggle('influence')}
      >
        <DeltaField label="Influence" value={influence} onChange={(value) => write('influenceDelta', value)} />
      </Row>
      <Row
        label="Condition"
        summary={condition || 'toujours visible'}
        mono={false}
        empty={!condition}
        open={openRow === 'condition'}
        onToggle={() => toggle('condition')}
      >
        <ConditionEditor variant="choice" choiceIndex={index} />
      </Row>
      <Row
        label="Effets"
        summary={effects || 'aucun'}
        mono={false}
        empty={!effects}
        open={openRow === 'effects'}
        onToggle={() => toggle('effects')}
      >
        <EffectEditor choiceIndex={index} />
      </Row>
    </div>
  )

  return createPortal(
    <section
      ref={sectionRef}
      role="dialog"
      aria-label="Mécaniques de la réponse"
      data-testid="choice-mechanics-popover"
      tabIndex={-1}
      onClick={stopEvent}
      onDoubleClick={stopEvent}
      onContextMenu={stopEvent}
      onKeyDown={onPopoverKeyDown}
      style={{
        position: 'fixed',
        left: position?.left ?? 0,
        top: position?.top ?? 0,
        visibility: position ? 'visible' : 'hidden',
        zIndex: 7000,
        width: MECHANICS_POPOVER_WIDTH_PX,
        maxWidth: `calc(100vw - ${2 * VIEWPORT_MARGIN_PX}px)`,
        maxHeight: `calc(100vh - ${2 * VIEWPORT_MARGIN_PX}px)`,
        overflowY: 'auto',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
        padding: 14,
        background: redesignSurface.node,
        border: `1px solid ${redesignNodeBorder.strong}`,
        borderRadius: redesignRadius.node,
        boxShadow: '0 2px 10px rgba(0,0,0,0.4), 0 18px 40px rgba(0,0,0,0.45)',
        fontFamily: redesignFont.sans,
        color: redesignText.body,
        textAlign: 'left',
        outline: 'none',
        cursor: 'default',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 9 }}>
        <span
          style={{
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.12em',
            color: redesignText.secondary,
            textTransform: 'uppercase',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {`Mécaniques — réponse ${num}, ${title}`}
        </span>
        <button
          type="button"
          aria-label="Fermer les mécaniques (ÉCHAP)"
          onClick={() => onClose(true)}
          style={{
            ...linkButtonStyle,
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.05em',
          }}
        >
          ÉCHAP
        </button>
      </div>
      {showTest && (
        <div data-testid="choice-mechanics-test" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <AttributeSkillTestEditor
            value={typeof choice.test === 'string' ? choice.test : undefined}
            onChange={(value) => {
              // Un test incomplet reste dans l'éditeur : l'écrire déplacerait déjà la suite en
              // « Réussite » (ou retirerait les issues). Retirer passe par « retirer le test ».
              setTestDraft(value ?? '')
              if (value !== undefined && isCompleteAttributeSkillTest(parseAttributeSkillTest(value))) {
                write('test', value)
              }
            }}
            dcLabel="Difficulté"
          />
          <button
            type="button"
            onClick={() => {
              if (tested) write('test', undefined)
              setTestOpen(false)
              setTestDraft(null)
            }}
            style={{ ...linkButtonStyle, alignSelf: 'flex-start' }}
          >
            {tested ? 'retirer le test' : 'annuler'}
          </button>
        </div>
      )}
      {showTest && <div aria-hidden style={{ height: 1, background: redesignHairline.strong }} />}
      <ChoiceMechanicsForm nodeId={nodeId} choiceKey={choiceKey} choices={choices} index={index}>
        {rows}
      </ChoiceMechanicsForm>
      <span
        data-testid="choice-mechanics-footer"
        role="status"
        style={{
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.05em',
          color: testIncomplete ? redesignText.body : redesignText.secondary,
        }}
      >
        {`${tested ? '4 ISSUES · CHACUNE SA SUITE · ' : ''}${
          testIncomplete ? 'TEST INCOMPLET — NON ENREGISTRÉ' : 'ENREGISTRÉ AU FIL DE LA SAISIE'
        }`}
      </span>
    </section>,
    document.body
  )
}
