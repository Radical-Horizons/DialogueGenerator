/** Fenêtres des collections de l'Accueil des scènes : formulaire et confirmation de suppression. */
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { DialogueCollection } from '../../api/collections'
import { theme } from '../../theme'
import {
  redesignAccent,
  redesignBackdrop,
  redesignControl,
  redesignRadius,
  redesignSpacing,
} from '../../theme/redesignTokens'
import { remSize } from '../../theme/uiTypography'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { COLLECTION_ICON_PALETTE } from './collectionIconPalette'
import { getErrorMessage } from '../../types/errors'

interface CollectionFormState {
  name: string
  description: string
  icon: string
}

const EMPTY_FORM: CollectionFormState = {
  name: '',
  description: '',
  icon: '',
}

type CollectionPayload = {
  name: string
  description: string | null
  icon: string | null
}

export interface CollectionFormDialogProps {
  mode: 'create' | 'edit'
  /** Collection modifiée (`mode="edit"`) : le formulaire part de ses valeurs. */
  collection?: DialogueCollection | null
  /** Lève en cas d'échec : le message s'affiche dans le formulaire, qui reste ouvert. */
  onSubmit: (payload: CollectionPayload) => Promise<void>
  onClose: () => void
}

/**
 * Formulaire de collection (nom, description, icône) en fenêtre modale. ÉCHAP ou clic dehors
 * ferme ; le focus revient à l'élément qui l'a ouverte.
 */
export function CollectionFormDialog({ mode, collection = null, onSubmit, onClose }: CollectionFormDialogProps) {
  // Lu au premier rendu : à la validation, `autoFocus` a déjà mis le focus dans le formulaire.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null))
  const [form, setForm] = useState<CollectionFormState>(() =>
    collection
      ? {
          name: collection.name,
          description: collection.description ?? '',
          icon: collection.icon ?? '',
        }
      : EMPTY_FORM
  )
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (opener?.isConnected) opener.focus()
    }
  }, [opener])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const name = form.name.trim()
    if (!name) {
      setFormError('Le nom est requis')
      return
    }
    if (isSubmitting) return
    setIsSubmitting(true)
    setFormError(null)
    try {
      await onSubmit({
        name,
        description: form.description.trim() || null,
        icon: form.icon.trim() || null,
      })
      onClose()
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      data-testid="collection-modal"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'create' ? 'Nouvelle collection' : 'Modifier collection'}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: redesignBackdrop.a55,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
      onClick={onClose}
    >
      <form
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          void handleSubmit(event)
        }}
        style={{
          width: 'min(22rem, 92vw)',
          backgroundColor: theme.background.elevated,
          border: `1px solid ${theme.border.secondary}`,
          borderRadius: redesignRadius.frame,
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
        }}
      >
        <strong style={{ color: theme.text.primary }}>
          {mode === 'create' ? 'Nouvelle collection' : 'Modifier la collection'}
        </strong>
        <label style={{ fontSize: remSize('small'), color: theme.text.secondary }}>
          Nom
          <input
            data-testid="collection-form-name"
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            required
            maxLength={120}
            autoFocus
            style={{
              display: 'block',
              width: '100%',
              marginTop: '0.25rem',
              padding: '0.4rem',
              boxSizing: 'border-box',
              backgroundColor: theme.input.background,
              color: theme.input.color,
              border: `1px solid ${theme.input.border}`,
              borderRadius: redesignRadius.control,
            }}
          />
        </label>
        <label style={{ fontSize: remSize('small'), color: theme.text.secondary }}>
          Description (optionnel)
          <textarea
            data-testid="collection-form-description"
            value={form.description}
            onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
            rows={3}
            maxLength={2000}
            style={{
              display: 'block',
              width: '100%',
              marginTop: '0.25rem',
              padding: '0.4rem',
              boxSizing: 'border-box',
              backgroundColor: theme.input.background,
              color: theme.input.color,
              border: `1px solid ${theme.input.border}`,
              borderRadius: redesignRadius.control,
              resize: 'vertical',
            }}
          />
        </label>
        <CollectionIconPicker value={form.icon} onChange={(icon) => setForm((prev) => ({ ...prev, icon }))} />
        {formError && (
          <div
            data-testid="collection-form-error"
            role="alert"
            style={{ color: theme.state.error.color, fontSize: remSize('small') }}
          >
            {formError}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '0.35rem 0.7rem',
              border: `1px solid ${theme.button.default.border}`,
              borderRadius: redesignRadius.control,
              background: 'transparent',
              color: theme.text.secondary,
              cursor: 'pointer',
            }}
          >
            Annuler
          </button>
          <button
            type="submit"
            data-testid="collection-form-submit"
            disabled={isSubmitting}
            style={{
              padding: '0.35rem 0.7rem',
              border: 'none',
              borderRadius: redesignRadius.control,
              backgroundColor: theme.button.primary.background,
              color: theme.button.primary.color,
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
            }}
          >
            {isSubmitting ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  )
}

export interface CollectionDeleteDialogProps {
  /** Collection à supprimer ; `null` : rien d'ouvert. */
  collection: DialogueCollection | null
  /** Lève en cas d'échec : le message s'affiche, la collection est gardée. */
  onConfirm: (collection: DialogueCollection) => Promise<void>
  onClose: () => void
}

/**
 * Confirmation de suppression d'une collection (les dialogues restent). En cas d'échec, le
 * message s'affiche à l'endroit où le composant est monté, sur toute la largeur.
 */
export function CollectionDeleteDialog({ collection, onConfirm, onClose }: CollectionDeleteDialogProps) {
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    setDeleteError(null)
  }, [collection])

  const confirmDelete = async () => {
    if (!collection || isDeleting) return
    setIsDeleting(true)
    setDeleteError(null)
    try {
      await onConfirm(collection)
      onClose()
    } catch (err) {
      setDeleteError(getErrorMessage(err))
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <ConfirmDialog
      isOpen={collection != null}
      title="Supprimer la collection"
      message={collection ? `Supprimer « ${collection.name} » ? Les dialogues ne seront pas effacés.` : ''}
      confirmLabel={isDeleting ? 'Suppression…' : 'Supprimer'}
      variant="danger"
      closeOnEscape
      initialFocus="cancel"
      error={deleteError}
      errorTestId="collection-delete-error"
      onConfirm={() => {
        void confirmDelete()
      }}
      onCancel={() => {
        setDeleteError(null)
        onClose()
      }}
    />
  )
}

interface CollectionIconPickerProps {
  value: string
  onChange: (icon: string) => void
}

/**
 * Choix d'icône parmi la palette, plus « aucune ». Une icône déjà enregistrée
 * hors palette reste proposée (et sélectionnée) pour ne pas être perdue à l'édition.
 */
function CollectionIconPicker({ value, onChange }: CollectionIconPickerProps) {
  const current = value.trim()
  const options: Array<{ icon: string; label: string }> = [
    { icon: '', label: 'Aucune icône' },
    ...COLLECTION_ICON_PALETTE,
  ]
  if (current && !COLLECTION_ICON_PALETTE.some((option) => option.icon === current)) {
    options.push({ icon: current, label: `Icône actuelle ${current}` })
  }
  return (
    <div style={{ fontSize: remSize('small'), color: theme.text.secondary }}>
      <span id="collection-form-icon-label">Icône (optionnel)</span>
      <div
        role="radiogroup"
        aria-labelledby="collection-form-icon-label"
        data-testid="collection-form-icon"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: redesignSpacing.xs,
          marginTop: redesignSpacing.xs,
        }}
      >
        {options.map((option) => {
          const selected = option.icon === current
          return (
            <button
              key={option.icon || 'none'}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={option.label}
              title={option.label}
              data-testid={`collection-icon-option-${option.icon || 'none'}`}
              onClick={() => onChange(option.icon)}
              style={{
                width: '2rem',
                height: '2rem',
                padding: 0,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxSizing: 'border-box',
                border: `1px solid ${selected ? redesignAccent.base : redesignControl.border}`,
                borderRadius: redesignRadius.control,
                backgroundColor: selected ? redesignAccent.selectedBg : 'transparent',
                color: theme.text.secondary,
                fontSize: option.icon ? '1rem' : remSize('small'),
                cursor: 'pointer',
              }}
            >
              {option.icon || '∅'}
            </button>
          )
        })}
      </div>
    </div>
  )
}
