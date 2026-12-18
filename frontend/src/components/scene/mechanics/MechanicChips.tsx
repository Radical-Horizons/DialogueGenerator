/**
 * Rangée de puces d'une réponse (story 20.9 lot A), carte et bloc du Script : chaque puce (trait,
 * test, respect, influence ; en vue technique, aussi condition et effets), puis « + », est un
 * bouton de 24 px qui ouvre le même popover
 * « Mécaniques de la réponse ». Ces boutons sont des arrêts de la chaîne de champs de leur hôte
 * (18.9), dans l'ordre du DOM. Invité ou lecture seule : les puces se lisent, sans « + ».
 *
 * La rangée qui a ouvert le popover le rend ; démontée (carte sortie du palier « écrire »,
 * réponse supprimée) ou rendue inactive (canvas masqué), elle le ferme.
 */
import { useCallback, useEffect, useId, useRef, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { chainStopProps } from '../fieldChain'
import type { MechanicChipItem } from '../../../utils/textCardLayout'
import { ChoiceMechanicsPopover } from './ChoiceMechanicsPopover'
import {
  ADD_MECHANIC_ANCHOR,
  ADD_MECHANIC_LABEL,
  MECHANIC_CHIPS_TOUCH_GAP_PX,
  summaryChipStyle,
} from './mechanicChipsModel'


const stopPropagation = (event: SyntheticEvent) => event.stopPropagation()

export function MechanicChips({
  nodeId,
  choiceKey,
  num,
  items,
  readOnly,
  canAdd,
  active = true,
  chipStyle,
  addStyle,
  buttonProps,
  extra,
  touch = false,
  style,
}: {
  nodeId: string
  choiceKey: string
  /** Numéro affiché de la réponse (« 01 »). */
  num: string
  items: MechanicChipItem[]
  /** Invité ou sans droit : texte seul, ni « + » ni popover. */
  readOnly: boolean
  /** Réponse non vide : « + » au bout de la rangée. */
  canAdd: boolean
  /** Faux (canvas masqué) : le popover ouvert d'ici se ferme. */
  active?: boolean
  chipStyle: CSSProperties
  addStyle: CSSProperties
  /** Attributs propres à l'hôte (carte : `tabIndex=-1`, `nodrag nopan`). */
  buttonProps?: { tabIndex?: number; className?: string }
  /** Puce qui ne s'ouvre pas sur le popover (« ■ FIN » de la carte), avant le « + ». */
  extra?: ReactNode
  /**
   * Densité tactile (story 20.18 lot B) : 8 px entre les cibles ; la hauteur des puces vient de
   * `chipStyle` (`touchMechanicChipStyle`), le résumé d'une ligne s'y centre.
   */
  touch?: boolean
  style?: CSSProperties
}) {
  const owner = useId()
  const rowRef = useRef<HTMLDivElement>(null)
  const chipRefs = useRef(new Map<string, HTMLButtonElement>())
  const addRef = useRef<HTMLButtonElement | null>(null)
  const open = useGraphViewStore((s) =>
    s.mechanicsPopover?.owner === owner ? s.mechanicsPopover : null
  )
  const editable = !readOnly
  const shown = editable && active

  useEffect(() => {
    if (!shown) useGraphViewStore.getState().closeMechanics(owner)
  }, [shown, owner])
  useEffect(() => () => useGraphViewStore.getState().closeMechanics(owner), [owner])

  // L'ancre est figée à l'ouverture : la puce d'origine, jamais une voisine.
  const anchorElement = useCallback((): HTMLElement | null => {
    if (!open) return null
    return open.anchor === ADD_MECHANIC_ANCHOR ? addRef.current : chipRefs.current.get(open.anchor) ?? null
  }, [open])

  const close = useCallback(
    (restoreFocus: boolean) => {
      // La puce d'origine a pu disparaître pendant l'édition : le focus revient au « + ».
      const target = anchorElement() ?? addRef.current
      useGraphViewStore.getState().closeMechanics(owner)
      if (restoreFocus) target?.focus({ preventScroll: true })
    },
    [anchorElement, owner]
  )

  const toggle = (anchor: string) => (event: SyntheticEvent) => {
    event.stopPropagation()
    if (open?.anchor === anchor) {
      useGraphViewStore.getState().closeMechanics(owner)
      return
    }
    useGraphViewStore.getState().openMechanics({ nodeId, choiceKey, owner, anchor })
  }

  // Ouvert d'ici, le popover garde la rangée montée même si sa dernière puce disparaît.
  if (items.length === 0 && !extra && !(editable && canAdd) && !open) return null

  const chipButton = (
    anchor: string,
    label: ReactNode,
    buttonStyle: CSSProperties,
    ariaLabel?: string,
    title?: string
  ) => (
    <button
      key={anchor}
      ref={(element) => {
        if (anchor === ADD_MECHANIC_ANCHOR) {
          addRef.current = element
        } else if (element) {
          chipRefs.current.set(anchor, element)
        } else {
          chipRefs.current.delete(anchor)
        }
      }}
      type="button"
      className={buttonProps?.className}
      data-testid={anchor === ADD_MECHANIC_ANCHOR ? 'mechanic-add' : 'mechanic-chip'}
      data-anchor={anchor}
      {...chainStopProps}
      tabIndex={buttonProps?.tabIndex}
      aria-label={ariaLabel}
      aria-haspopup="dialog"
      aria-expanded={open?.anchor === anchor}
      title={title ?? ariaLabel ?? `Mécaniques de la réponse ${num}`}
      onClick={toggle(anchor)}
      // ENTRÉE et ESPACE activent le bouton seulement : ni la carte ni le bloc ne les reçoivent.
      onKeyDown={stopPropagation}
      style={{ ...buttonStyle, cursor: 'pointer' }}
    >
      {label}
    </button>
  )

  return (
    <div
      ref={rowRef}
      data-testid="mechanic-chips"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: touch ? MECHANIC_CHIPS_TOUCH_GAP_PX : 5,
        ...style,
      }}
    >
      {items.map((item) => {
        const style = item.title
          ? {
              ...chipStyle,
              ...summaryChipStyle,
              ...(touch && typeof chipStyle.height === 'number' ? { lineHeight: `${chipStyle.height - 2}px` } : null),
            }
          : chipStyle
        return editable ? (
          chipButton(item.anchor, item.label, style, undefined, item.title)
        ) : (
          <span key={item.anchor} data-testid="mechanic-chip" title={item.title} style={style}>
            {item.label}
          </span>
        )
      })}
      {extra}
      {editable && canAdd && chipButton(ADD_MECHANIC_ANCHOR, '+', addStyle, ADD_MECHANIC_LABEL)}
      {open && shown && (
        <ChoiceMechanicsPopover
          // Une autre puce de la rangée : le popover repart, rangée de cette puce dépliée.
          // Pas la clé nue : le « + » voisin porte déjà `add`.
          key={`popover:${open.anchor}`}
          nodeId={nodeId}
          choiceKey={choiceKey}
          num={num}
          anchor={open.anchor}
          getAnchorElement={anchorElement}
          isInsideOwner={(target) => rowRef.current?.contains(target) ?? false}
          onClose={close}
        />
      )}
    </div>
  )
}
