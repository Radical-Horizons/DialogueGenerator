/**
 * Modal affichée quand on lâche un lien de choix dans le vide (sans le relier à un nœud).
 * Propose de créer un nœud vide, de relier une réplique déjà écrite ou de
 * générer un nœud (IA) relié au parent.
 */
import { memo, useEffect, useRef, useState } from 'react'
import { theme } from '../../theme'
import { useNarrowInlineSize } from '../../hooks/useNarrowInlineSize'
import { modalTypography } from '../../theme/responsiveChrome'
import { GenerationLoaderContent } from './GenerationLoaderContent'
import { LinkTargetPicker } from '../scene/links/LinkTargetPicker'
import { linkResponse, type ResponseLink } from '../scene/links/responseLink'
import { redesignBackdrop, redesignShadow } from '../../theme/redesignTokens'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { layer } from '../../theme/layers'

export interface DropChoiceModalProps {
  isOpen: boolean
  onClose: () => void
  onCreateEmpty: () => void
  onGenerate: () => void
  isGenerating?: boolean
  /** Libellé du bouton de génération ; `null` : rien à générer, le bouton n'est pas proposé. */
  generateLabel?: string | null
  /** Lien tiré, que « Relier à… » mène à une réplique cherchée par son nom. */
  link?: ResponseLink | null
}

export const DropChoiceModal = memo(function DropChoiceModal({
  isOpen,
  onClose,
  onCreateEmpty,
  onGenerate,
  isGenerating = false,
  generateLabel = 'Générer une réplique (IA)',
  link = null,
}: DropChoiceModalProps) {
  const { ref: panelRef, isNarrow } = useNarrowInlineSize(520)
  const typo = isNarrow ? modalTypography.narrow : modalTypography.comfortable
  const [picking, setPicking] = useState(false)
  const linkButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!isOpen) setPicking(false)
  }, [isOpen])
  if (!isOpen) return null

  const closePicker = () => {
    linkButton.current?.focus()
    setPicking(false)
  }

  return (
    <ModalFocusTrap onClose={picking ? closePicker : onClose}>
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: redesignBackdrop.a50,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: layer.dialog,
        }}
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drop-choice-modal-title"
      >
        <div
          style={{
            backgroundColor: theme.background.elevated,
            borderRadius: 8,
            padding: isNarrow ? '0.9rem 1rem' : '1.25rem 1.5rem',
            maxWidth: 360,
            width: '90%',
            boxShadow: `0 4px 20px ${redesignShadow.a30}`,
            border: `1px solid ${theme.border.primary}`,
          }}
          onClick={(e) => e.stopPropagation()}
          ref={panelRef}
        >
          <h3
            id="drop-choice-modal-title"
            style={{
              margin: '0 0 1rem',
              fontSize: `${typo.titleFontRem}rem`,
              color: theme.text.primary,
            }}
          >
            Fil lâché dans le vide
          </h3>
          <p
            style={{
              margin: '0 0 1.25rem',
              fontSize: `${typo.bodyFontRem}rem`,
              color: theme.text.secondary,
            }}
          >
            Créer une réplique ici et la relier à la réponse ?
          </p>
          {isGenerating ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '1rem',
                padding: '0.75rem 0',
              }}
              role="status"
              aria-live="polite"
            >
              <GenerationLoaderContent />
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '0.35rem 0.75rem',
                  border: `1px solid ${theme.border.primary}`,
                  borderRadius: 6,
                  backgroundColor: 'transparent',
                  color: theme.text.secondary,
                  cursor: 'pointer',
                  fontSize: `${typo.smallFontRem}rem`,
                  marginTop: '0.25rem',
                }}
              >
                Annuler
              </button>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  onCreateEmpty()
                  onClose()
                }}
                style={{
                  padding: '0.5rem 1rem',
                  border: `1px solid ${theme.border.primary}`,
                  borderRadius: 6,
                  backgroundColor: theme.button.default.background,
                  color: theme.button.default.color,
                  cursor: 'pointer',
                  fontSize: `${typo.bodyFontRem}rem`,
                  textAlign: 'left',
                }}
              >
                Créer une réplique vide
              </button>
              {link !== null && (
                <button
                  ref={linkButton}
                  type="button"
                  aria-expanded={picking}
                  onClick={() => setPicking(true)}
                  style={{
                    padding: '0.5rem 1rem',
                    border: `1px solid ${theme.border.primary}`,
                    borderRadius: 6,
                    backgroundColor: theme.button.default.background,
                    color: theme.button.default.color,
                    cursor: 'pointer',
                    fontSize: `${typo.bodyFontRem}rem`,
                    textAlign: 'left',
                  }}
                >
                  Relier à…
                </button>
              )}
              {link !== null && picking && (
                <LinkTargetPicker
                  sourceId={link.nodeId}
                  value={null}
                  label="Relier à"
                  onPick={(targetId) => {
                    linkResponse(link, targetId)
                    onClose()
                  }}
                  onClose={(restoreFocus) => {
                    if (restoreFocus) linkButton.current?.focus()
                    setPicking(false)
                  }}
                />
              )}
              {generateLabel !== null && (
                <button
                  type="button"
                  onClick={() => onGenerate()}
                  className="dg-btn-primary"
                  style={{
                    padding: '0.5rem 1rem',
                    borderRadius: 6,
                    fontSize: `${typo.bodyFontRem}rem`,
                    textAlign: 'left',
                  }}
                >
                  {generateLabel}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '0.5rem 1rem',
                  border: `1px solid ${theme.border.primary}`,
                  borderRadius: 6,
                  backgroundColor: 'transparent',
                  color: theme.text.secondary,
                  cursor: 'pointer',
                  fontSize: `${typo.bodyFontRem}rem`,
                  marginTop: '0.25rem',
                }}
              >
                Annuler
              </button>
            </div>
          )}
        </div>
      </div>
    </ModalFocusTrap>
  )
})
