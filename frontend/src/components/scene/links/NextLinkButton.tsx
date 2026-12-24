/**
 * « SUITE → » d'une réplique sans réponse (carte et bloc du Script) : un bouton qui ouvre le popover
 * « Suite de la réplique », avec la même rangée que le popover d'une réponse. Un seul popover dans
 * l'app (`mechanicsPopover`), fermé quand son bouton part ou devient inactif.
 */
import { useCallback, useEffect, useId, useRef, type CSSProperties, type SyntheticEvent } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { textCardLabel } from '../../../utils/textCardLayout'
import { chainStopProps } from '../fieldChain'
import { AnchoredMechanicsPopover } from '../mechanics/AnchoredMechanicsPopover'
import { mechanicsRowsStyle } from '../mechanics/mechanicChipsModel'
import { linkTargetOf } from './responseLink'
import { ResponseLinkRow } from './ResponseLinkRow'

const NEXT_LINK_ANCHOR = 'next-link'
const stopPropagation = (event: SyntheticEvent) => event.stopPropagation()

export function NextLinkButton({
  nodeId,
  active = true,
  showTarget = false,
  buttonProps,
  style,
}: {
  nodeId: string
  /** Faux (canvas masqué) : le popover ouvert d'ici se ferme. */
  active?: boolean
  /** Script : dit où mène la suite ; sur la carte, le fil le montre. */
  showTarget?: boolean
  /** Attributs propres à l'hôte (carte : `tabIndex=-1`, `nodrag nopan`). */
  buttonProps?: { tabIndex?: number; className?: string }
  style: CSSProperties
}) {
  const owner = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const rowsRef = useRef<HTMLDivElement>(null)
  const open = useGraphViewStore((s) => s.mechanicsPopover?.owner === owner)
  const target = useGraphStore((s) =>
    linkTargetOf(s.nodes.find((node) => node.id === nodeId)?.data, { nodeId, choiceKey: null })
  )
  const targetName = useGraphStore((s) => {
    const node = target === null ? undefined : s.nodes.find((candidate) => candidate.id === target)
    return node ? textCardLabel(node) : target
  })
  const title = useGraphStore((s) => {
    const node = s.nodes.find((candidate) => candidate.id === nodeId)
    return node ? textCardLabel(node) : nodeId
  })

  useEffect(() => {
    if (!active) useGraphViewStore.getState().closeMechanics(owner)
  }, [active, owner])
  useEffect(() => () => useGraphViewStore.getState().closeMechanics(owner), [owner])

  const close = useCallback(
    (restoreFocus: boolean) => {
      useGraphViewStore.getState().closeMechanics(owner)
      if (restoreFocus) buttonRef.current?.focus({ preventScroll: true })
    },
    [owner]
  )

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-testid="next-link"
        className={buttonProps?.className}
        {...chainStopProps}
        tabIndex={buttonProps?.tabIndex}
        aria-label={`Suite de la réplique : ${targetName ?? 'à écrire'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Relier la suite à une réplique, ou la délier"
        onClick={(event) => {
          event.stopPropagation()
          const view = useGraphViewStore.getState()
          if (open) view.closeMechanics(owner)
          else view.openMechanics({ nodeId, choiceKey: null, owner, anchor: NEXT_LINK_ANCHOR })
        }}
        // ENTRÉE et ESPACE activent le bouton seulement : ni la carte ni le bloc ne les reçoivent.
        onKeyDown={stopPropagation}
        style={{ border: 'none', background: 'transparent', padding: 0, textAlign: 'left', cursor: 'pointer', ...style }}
      >
        {showTarget ? `SUITE → ${targetName ?? 'À ÉCRIRE'}` : 'SUITE →'}
      </button>
      {open && active && (
        <AnchoredMechanicsPopover
          label="Suite de la réplique"
          testId="next-link-popover"
          title={`Suite — ${title}`}
          footer="ENREGISTRÉ AUSSITÔT"
          footerTestId="next-link-footer"
          closeLabel="Fermer la suite de la réplique (ÉCHAP)"
          getAnchorElement={() => buttonRef.current}
          isInsideOwner={(element) => buttonRef.current?.contains(element) ?? false}
          getInitialFocus={() => rowsRef.current?.querySelector<HTMLElement>('input') ?? rowsRef.current?.querySelector('button') ?? null}
          onClose={close}
        >
          <div ref={rowsRef} style={mechanicsRowsStyle}>
            <ResponseLinkRow
              link={{ nodeId, choiceKey: null }}
              label="Suite"
              subject="la suite"
              // Sans lien, relier est le seul geste possible : la recherche s'ouvre aussitôt.
              defaultPicking={target === null}
            />
          </div>
        </AnchoredMechanicsPopover>
      )}
    </>
  )
}
