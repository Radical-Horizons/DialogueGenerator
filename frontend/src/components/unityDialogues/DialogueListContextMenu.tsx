/**
 * Menu contextuel d'une scène dans l'Accueil.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { COPYING_SCENE } from '../../hooks/useCopyScene'
import { useGraphStore } from '../../store/graphStore'
import { theme } from '../../theme'
import type { UnityDialogueMetadata } from '../../types/api'
import { getErrorMessage } from '../../types/errors'
import { clampContextMenuToViewport } from '../../utils/contextMenuPlacement'
import { getDialogueDisplayTitle } from '../../utils/formatDialogueTitle'
import { OWNER_ONLY_REASON } from '../../utils/inactiveReasons'
import { moveMenuFocus } from '../../utils/menuKeyboard'
import { confirmDialogueDeletion, deleteDialogueAndNotify } from '../../utils/dialogueDeletion'
import { InactiveAction } from '../shared/InactiveAction'
import { redesignShadow } from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'

export interface DialogueListContextMenuState {
  dialogue: UnityDialogueMetadata
  clientX: number
  clientY: number
}

interface DialogueListContextMenuProps {
  state: DialogueListContextMenuState
  onClose: () => void
  onSelect?: (dialogue: UnityDialogueMetadata) => void
  onValidateSchema?: (dialogue: UnityDialogueMetadata) => void
  onDownload?: (dialogue: UnityDialogueMetadata) => void
  /** Copie de la scène ; proposée à qui peut l'écrire. */
  onDuplicate?: (dialogue: UnityDialogueMetadata) => void
  /** Une copie est en cours : l'entrée le dit et ne relance rien. */
  duplicating?: boolean
  onDeleted?: () => void | Promise<void>
  /** Suppression refusée par le serveur : en plus du message dans le menu (Accueil : toast). */
  onDeleteError?: (message: string) => void
  /** Ouvert au clavier (bouton « ⋯ ») : le focus va sur la première entrée. */
  autoFocusFirstItem?: boolean
}

const MENU_ITEM_SIZE = { padding: '0.5rem 0.75rem', fontSize: '0.85rem' } as const

export function DialogueListContextMenu({
  state,
  onClose,
  onSelect,
  onValidateSchema,
  onDownload,
  onDuplicate,
  duplicating = false,
  onDeleted,
  onDeleteError,
  autoFocusFirstItem = false,
}: DialogueListContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const { dialogue } = state
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const hasUnsavedChanges = useGraphStore((store) => store.hasUnsavedChanges)
  const openDocumentId = useGraphStore((store) => store.documentId)

  const { left, top } = clampContextMenuToViewport(
    state.clientX,
    state.clientY,
    220,
    onValidateSchema ? 230 : 150,
  )

  const title = getDialogueDisplayTitle(dialogue)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (!target.closest('[data-testid="dialogue-list-context-menu"]')) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('mousedown', onMouseDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('mousedown', onMouseDown)
    }
  }, [onClose])

  useEffect(() => {
    if (!autoFocusFirstItem) return
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
  }, [autoFocusFirstItem])

  const handleDelete = useCallback(async () => {
    if (isDeleting) return
    const dialogueId = dialogue.filename.replace(/\.json$/i, '')
    const deletesOpenDirtyDialogue =
      hasUnsavedChanges &&
      openDocumentId?.replace(/\.json$/i, '') === dialogueId
    if (!confirmDialogueDeletion(title, deletesOpenDirtyDialogue)) return
    setIsDeleting(true)
    setError(null)
    try {
      await deleteDialogueAndNotify(dialogue.filename)
      if (onDeleted) {
        await Promise.resolve(onDeleted())
      }
      onClose()
    } catch (err) {
      const message = getErrorMessage(err)
      setError(message)
      setIsDeleting(false)
      onDeleteError?.(message)
    }
  }, [
    dialogue.filename,
    hasUnsavedChanges,
    isDeleting,
    onClose,
    onDeleted,
    onDeleteError,
    openDocumentId,
    title,
  ])

  return (
    <div
      ref={menuRef}
      data-testid="dialogue-list-context-menu"
      role="menu"
      onKeyDown={moveMenuFocus}
      aria-label={`Actions sur ${title}`}
      style={{
        position: 'fixed',
        top,
        left,
        zIndex: layer.contextMenu,
        minWidth: '200px',
        backgroundColor: theme.background.tertiary,
        border: `1px solid ${theme.border.primary}`,
        borderRadius: '8px',
        boxShadow: `0 4px 12px ${redesignShadow.a25}`,
        padding: '4px 0',
      }}
    >
      {onSelect && (
        <button
          type="button"
          role="menuitem"
          className="dg-menu-item"
          style={MENU_ITEM_SIZE}
          onClick={() => {
            onSelect(dialogue)
            onClose()
          }}
        >
          Ouvrir la scène
        </button>
      )}
      {onValidateSchema && (
        <button
          type="button"
          role="menuitem"
          data-testid="dialogue-list-context-validate-schema"
          className="dg-menu-item"
          style={MENU_ITEM_SIZE}
          onClick={() => {
            onValidateSchema(dialogue)
            onClose()
          }}
        >
          Vérifier l'export Unity
        </button>
      )}
      {onDownload && (
        <button
          type="button"
          role="menuitem"
          data-testid="dialogue-list-context-download"
          className="dg-menu-item"
          style={MENU_ITEM_SIZE}
          onClick={() => {
            onDownload(dialogue)
            onClose()
          }}
        >
          Télécharger
        </button>
      )}
      {onDuplicate && dialogue.capabilities?.can_edit === true && (
        <button
          type="button"
          role="menuitem"
          data-testid="dialogue-list-context-duplicate"
          disabled={duplicating}
          className="dg-menu-item"
          style={MENU_ITEM_SIZE}
          onClick={() => {
            onDuplicate(dialogue)
            onClose()
          }}
        >
          {duplicating ? COPYING_SCENE : 'Dupliquer la scène'}
        </button>
      )}
      {dialogue.capabilities && (
        <InactiveAction reason={dialogue.capabilities.can_delete ? null : OWNER_ONLY_REASON}>
          <button
            type="button"
            role="menuitem"
            data-testid="dialogue-list-context-delete"
            disabled={isDeleting}
            className="dg-menu-item"
            data-tone="danger"
            style={MENU_ITEM_SIZE}
            onClick={() => void handleDelete()}
          >
            {isDeleting ? 'Suppression…' : 'Supprimer la scène'}
          </button>
        </InactiveAction>
      )}
      {error && (
        <div
          style={{
            padding: '0.35rem 0.75rem',
            fontSize: '0.75rem',
            color: theme.state.error.color,
          }}
        >
          {error}
        </div>
      )}
    </div>
  )
}
