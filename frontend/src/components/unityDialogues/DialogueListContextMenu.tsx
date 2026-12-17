/**
 * Menu contextuel pour un dialogue dans la liste / combobox (éditeur de graphe).
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react'

import { useGraphStore } from '../../store/graphStore'
import { theme } from '../../theme'
import type { UnityDialogueMetadata } from '../../types/api'
import { getErrorMessage } from '../../types/errors'
import { clampContextMenuToViewport } from '../../utils/contextMenuPlacement'
import { getDialogueDisplayTitle } from '../../utils/formatDialogueTitle'
import { confirmDialogueDeletion, deleteDialogueAndNotify } from '../../utils/dialogueDeletion'
import { redesignShadow } from '../../theme/redesignTokens'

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
  onDeleted?: () => void | Promise<void>
  /** Suppression refusée par le serveur : en plus du message dans le menu (Accueil : toast). */
  onDeleteError?: (message: string) => void
  /** Ouvert au clavier (bouton « ⋯ ») : le focus va sur la première entrée. */
  autoFocusFirstItem?: boolean
}

/** Flèches, Début et Fin entre les entrées du menu. */
function moveMenuFocus(event: ReactKeyboardEvent<HTMLDivElement>): void {
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])'),
  )
  if (items.length === 0) return
  const index = items.indexOf(document.activeElement as HTMLButtonElement)
  let next: number | null = null
  if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length
  else if (event.key === 'ArrowUp') next = index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = items.length - 1
  if (next === null) return
  event.preventDefault()
  items[next].focus()
}

export function DialogueListContextMenu({
  state,
  onClose,
  onSelect,
  onValidateSchema,
  onDownload,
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
    onValidateSchema ? 200 : 120,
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

  const menuItemStyle: CSSProperties = {
    display: 'block',
    width: '100%',
    padding: '0.5rem 0.75rem',
    border: 'none',
    background: 'transparent',
    color: theme.text.primary,
    textAlign: 'left',
    fontSize: '0.85rem',
    cursor: 'pointer',
  }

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
        zIndex: 10050,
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
          style={menuItemStyle}
          onClick={() => {
            onSelect(dialogue)
            onClose()
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = theme.state.hover.background
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent'
          }}
        >
          Ouvrir le dialogue
        </button>
      )}
      {onValidateSchema && (
        <button
          type="button"
          role="menuitem"
          data-testid="dialogue-list-context-validate-schema"
          style={menuItemStyle}
          onClick={() => {
            onValidateSchema(dialogue)
            onClose()
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = theme.state.hover.background
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent'
          }}
        >
          Valider le schéma Unity
        </button>
      )}
      {onDownload && (
        <button
          type="button"
          role="menuitem"
          data-testid="dialogue-list-context-download"
          style={menuItemStyle}
          onClick={() => {
            onDownload(dialogue)
            onClose()
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = theme.state.hover.background
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent'
          }}
        >
          Télécharger
        </button>
      )}
      {dialogue.capabilities?.can_delete === true && <button
        type="button"
        role="menuitem"
        data-testid="dialogue-list-context-delete"
        disabled={isDeleting}
        style={{
          ...menuItemStyle,
          color: theme.state.error.color,
          cursor: isDeleting ? 'not-allowed' : 'pointer',
          opacity: isDeleting ? 0.6 : 1,
        }}
        onClick={() => void handleDelete()}
        onMouseEnter={(e) => {
          if (!isDeleting) e.currentTarget.style.backgroundColor = theme.state.hover.background
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'transparent'
        }}
      >
        {isDeleting ? 'Suppression…' : 'Supprimer le dialogue'}
      </button>}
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
