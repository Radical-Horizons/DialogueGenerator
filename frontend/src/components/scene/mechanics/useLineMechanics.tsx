/**
 * Boutons de la réplique en vue technique (story 20.9 lot B, board `Graphe`) : COND. dans la
 * rangée d'id, ENTRÉE et POSE dans le pied. Chacun est un bouton de 24 px, arrêt de la chaîne de
 * la carte (18.9) dans l'ordre du DOM, qui ouvre le popover « Mécaniques de la réplique » sous
 * lui. Invité, lecture seule ou multi-sélection : du texte, aucun popover.
 *
 * Le popover vit dans le store (`mechanicsPopover`, `choiceKey: null`) : un seul dans l'app, celui
 * d'une réponse se ferme quand celui de la réplique s'ouvre. Démontés (carte hors du palier
 * « écrire », lentille TEXTE) ou inactifs (canvas masqué), les boutons le ferment.
 */
import { useCallback, useEffect, useId, useRef, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { redesignFont, redesignHairline, redesignRadius, redesignText } from '../../../theme/redesignTokens'
import { chainStopProps } from '../fieldChain'
import { LineMechanicsPopover } from './LineMechanicsPopover'
import { LINE_MECHANICS_ANCHOR, type LineMechanicsAnchor } from './lineMechanicsModel'

const stopPropagation = (event: SyntheticEvent) => event.stopPropagation()

export interface LineMechanicsControls {
  /** Bouton (ou texte, en lecture seule) qui ouvre le popover de la réplique sous lui. */
  anchor: (
    anchor: LineMechanicsAnchor,
    content: ReactNode,
    label: string,
    style: CSSProperties,
    /** Valeur hors catalogue (story 20.19) : `data-out-of-catalog`, libellé inchangé. */
    outOfCatalog?: boolean,
  ) => ReactNode
  /** Le popover ouvert d'ici, ou rien. */
  popover: ReactNode
}

export function useLineMechanics(
  nodeId: string,
  { editable, active }: { editable: boolean; active: boolean }
): LineMechanicsControls {
  const owner = useId()
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const open = useGraphViewStore((s) => (s.mechanicsPopover?.owner === owner ? s.mechanicsPopover : null))
  const shown = editable && active

  useEffect(() => {
    if (!shown) useGraphViewStore.getState().closeMechanics(owner)
  }, [shown, owner])
  useEffect(() => () => useGraphViewStore.getState().closeMechanics(owner), [owner])

  const anchorElement = useCallback(
    (): HTMLElement | null => (open ? (buttons.current.get(open.anchor) ?? null) : null),
    [open]
  )

  const close = useCallback(
    (restoreFocus: boolean) => {
      // COND. disparaît quand la condition est retirée : le focus revient alors à ENTRÉE.
      const target = anchorElement() ?? buttons.current.get(LINE_MECHANICS_ANCHOR.entry) ?? null
      useGraphViewStore.getState().closeMechanics(owner)
      if (restoreFocus) target?.focus({ preventScroll: true })
    },
    [anchorElement, owner]
  )

  const isInsideOwner = useCallback(
    (target: Node) => Array.from(buttons.current.values()).some((button) => button.contains(target)),
    []
  )

  const anchor: LineMechanicsControls['anchor'] = (key, content, label, style, outOfCatalog = false) => {
    const outside = outOfCatalog ? 'true' : undefined
    if (!editable) {
      return (
        <span data-testid={key} data-out-of-catalog={outside} title={label} style={style}>
          {content}
        </span>
      )
    }
    return (
      <button
        ref={(element) => {
          if (element) buttons.current.set(key, element)
          else buttons.current.delete(key)
        }}
        type="button"
        className="nodrag nopan"
        data-testid={key}
        data-out-of-catalog={outside}
        {...chainStopProps}
        tabIndex={-1}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open?.anchor === key}
        title={label}
        onClick={(event) => {
          event.stopPropagation()
          const store = useGraphViewStore.getState()
          if (open?.anchor === key) store.closeMechanics(owner)
          else store.openMechanics({ nodeId, choiceKey: null, owner, anchor: key })
        }}
        // ENTRÉE et ESPACE activent le bouton seulement : ni la carte ni React Flow ne les reçoivent.
        onKeyDown={stopPropagation}
        style={{ ...style, cursor: 'pointer' }}
      >
        {content}
      </button>
    )
  }

  const popover =
    open && shown ? (
      <LineMechanicsPopover
        key={`popover:${open.anchor}`}
        nodeId={nodeId}
        anchor={open.anchor}
        getAnchorElement={anchorElement}
        isInsideOwner={isInsideOwner}
        onClose={close}
      />
    ) : null

  return { anchor, popover }
}

/** COND. de la rangée d'id (board `Graphe`) : puce de 24 px. */
export const lineConditionChipStyle: CSSProperties = {
  height: 24,
  flex: 'none',
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  padding: '0 7px',
  border: `1px solid ${redesignHairline.chip}`,
  borderRadius: redesignRadius.chip,
  background: 'transparent',
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
  color: redesignText.secondary,
}
