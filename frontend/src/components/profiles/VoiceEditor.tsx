/**
 * Éditeur d'une voix enregistrée (story 20.27 lot B) : nom, texte, Partagée / Privée, Supprimer.
 * Aucun bouton Enregistrer : nom et texte partent 800 ms après la dernière frappe et au blur
 * (modèle `BudgetSettings`), le statut au changement. Un nom vide est dit en place, sans envoi ;
 * un échec garde la saisie et repart au blur. Les droits sont ceux du serveur : qui voit une voix
 * la modifie. Invité : lecture seule, aucun champ.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  deleteAuthorProfileApi,
  updateAuthorProfileApi,
  type AuthorProfile,
  type AuthorProfileUpdate,
} from '../../api/authorProfiles'
import { useSceneProfileStore } from '../../store/sceneProfileStore'
import { getErrorMessage } from '../../types/errors'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import type { SettingsSaveState } from '../settings/settingsModel'
import { settingsMonoLabel, settingsOutlineButton } from '../settings/settingsStyles'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { VOICE_CONTENT_MAX_LENGTH, VOICE_NAME_REQUIRED, VOICE_SAVE_DELAY_MS } from './profilesModel'

type Visibility = AuthorProfile['visibility']

interface Draft {
  name: string
  content: string
  visibility: Visibility
}

export interface VoiceEditorProps {
  profile: AuthorProfile
  readOnly: boolean
  /** Cibles de 44 px (sous 1024 px). */
  touch?: boolean
  /** Écriture acquittée : la liste reprend la voix renvoyée par le serveur. */
  onChanged: (profile: AuthorProfile) => void
  onDeleted: (id: string) => void
  onSaveStateChange?: (state: SettingsSaveState) => void
  /** Ouvre le champ du nom (voix qu'on vient de créer). */
  autoFocusName?: boolean
  /** Le nom a été ouvert : la demande est servie, une réouverture de la voix ne le resélectionne pas. */
  onNameAutoFocused?: () => void
}

function diff(draft: Draft, saved: Draft): AuthorProfileUpdate | null {
  const body: AuthorProfileUpdate = {}
  if (draft.name.trim() !== saved.name) body.name = draft.name.trim()
  if (draft.content !== saved.content) body.content = draft.content
  if (draft.visibility !== saved.visibility) body.visibility = draft.visibility
  return Object.keys(body).length > 0 ? body : null
}

/** Les voix servent aussi au sélecteur de la fiche de scène : il relit après chaque écriture. */
function refreshSceneVoices() {
  void useSceneProfileStore.getState().load()
}

export function VoiceEditor({
  profile,
  readOnly,
  touch = false,
  onChanged,
  onDeleted,
  onSaveStateChange,
  autoFocusName = false,
  onNameAutoFocused,
}: VoiceEditorProps) {
  const [name, setName] = useState(profile.name)
  const [content, setContent] = useState(profile.content)
  const [visibility, setVisibility] = useState<Visibility>(profile.visibility)
  const [nameError, setNameError] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Lus par le minuteur, le blur et le démontage : toujours la dernière saisie.
  const draftRef = useRef<Draft>({ name: profile.name, content: profile.content, visibility: profile.visibility })
  const savedRef = useRef<Draft>({ name: profile.name, content: profile.content, visibility: profile.visibility })
  const inFlightRef = useRef(false)
  const queuedRef = useRef(false)
  /** Envoi en cours (et ceux en file derrière lui) : la suppression l'attend. */
  const inFlightPromiseRef = useRef<Promise<void> | null>(null)
  const deletingRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const callbacksRef = useRef({ onChanged, onSaveStateChange })
  callbacksRef.current = { onChanged, onSaveStateChange }
  const profileId = profile.id

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const save = useCallback(async (): Promise<void> => {
    clearTimer()
    if (readOnly || deletingRef.current) return
    const draft = draftRef.current
    if (!draft.name.trim()) {
      setNameError(true)
      callbacksRef.current.onSaveStateChange?.({ status: 'error', reason: 'NOM VIDE' })
      return
    }
    setNameError(false)
    if (inFlightRef.current) {
      queuedRef.current = true
      return
    }
    const body = diff(draft, savedRef.current)
    if (!body) {
      callbacksRef.current.onSaveStateChange?.({ status: 'idle' })
      return
    }
    inFlightRef.current = true
    callbacksRef.current.onSaveStateChange?.({ status: 'saving' })
    const send = (async () => {
      try {
        const updated = await updateAuthorProfileApi(profileId, body)
        savedRef.current = { name: updated.name, content: updated.content, visibility: updated.visibility }
        callbacksRef.current.onChanged(updated)
        refreshSceneVoices()
        if (!diff(draftRef.current, savedRef.current)) {
          callbacksRef.current.onSaveStateChange?.({ status: 'saved', at: new Date() })
        }
      } catch (err) {
        callbacksRef.current.onSaveStateChange?.({ status: 'error', reason: getErrorMessage(err) })
        // Le statut affiché suit le serveur : un clic refusé revient en arrière (le texte, lui, reste).
        const savedVisibility = savedRef.current.visibility
        if (draftRef.current.visibility !== savedVisibility) {
          draftRef.current = { ...draftRef.current, visibility: savedVisibility }
          setVisibility(savedVisibility)
        }
      } finally {
        inFlightRef.current = false
        if (queuedRef.current) {
          queuedRef.current = false
          await save()
        }
      }
    })()
    inFlightPromiseRef.current = send
    await send
    if (inFlightPromiseRef.current === send) inFlightPromiseRef.current = null
  }, [profileId, readOnly])

  const saveRef = useRef(save)
  saveRef.current = save
  // Changer de voix ou quitter l'écran n'abandonne pas la frappe (minuteur en cours ou envoi raté).
  useEffect(
    () => () => {
      const draft = draftRef.current
      if (draft.name.trim() && diff(draft, savedRef.current)) void saveRef.current()
    },
    [],
  )

  const nameInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (autoFocusName && !readOnly) {
      nameInputRef.current?.focus()
      nameInputRef.current?.select()
      onNameAutoFocused?.()
    }
  }, [autoFocusName, readOnly, onNameAutoFocused])

  const scheduleText = (patch: Partial<Draft>) => {
    draftRef.current = { ...draftRef.current, ...patch }
    clearTimer()
    if (!draftRef.current.name.trim()) {
      setNameError(true)
      callbacksRef.current.onSaveStateChange?.({ status: 'error', reason: 'NOM VIDE' })
      return
    }
    setNameError(false)
    if (!diff(draftRef.current, savedRef.current) && !inFlightRef.current) {
      callbacksRef.current.onSaveStateChange?.({ status: 'idle' })
      return
    }
    callbacksRef.current.onSaveStateChange?.({ status: 'saving' })
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void save()
    }, VOICE_SAVE_DELAY_MS)
  }

  const changeVisibility = (next: Visibility) => {
    if (next === draftRef.current.visibility) return
    setVisibility(next)
    draftRef.current = { ...draftRef.current, visibility: next }
    void save()
  }

  const handleDelete = async () => {
    if (deletingRef.current) return
    // Plus rien ne part vers cette voix : la file est vidée et l'envoi en vol attendu.
    deletingRef.current = true
    setDeleting(true)
    clearTimer()
    queuedRef.current = false
    setDeleteError(null)
    try {
      await inFlightPromiseRef.current
      await deleteAuthorProfileApi(profileId)
      setConfirmDelete(false)
      refreshSceneVoices()
      callbacksRef.current.onSaveStateChange?.({ status: 'saved', at: new Date() })
      onDeleted(profileId)
    } catch (err) {
      deletingRef.current = false
      setDeleteError(getErrorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  const fieldStyle: CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    minHeight: touch ? TOUCH_TARGET_MIN_PX : 32,
    padding: '7px 9px',
    border: `1px solid ${nameError ? redesignState.error : redesignControl.inputBorder}`,
    borderRadius: redesignRadius.control,
    background: redesignSurface.base,
    color: redesignText.strong,
    fontFamily: 'inherit',
    fontSize: '14px',
  }
  const buttonStyle: CSSProperties = {
    ...settingsOutlineButton,
    minHeight: touch ? TOUCH_TARGET_MIN_PX : settingsOutlineButton.minHeight,
  }

  if (readOnly) {
    return (
      <section data-testid="voice-editor" data-readonly="true" aria-label={`Voix ${profile.name}`}>
        <h2 style={{ margin: '0 0 9px', fontSize: '17px', fontWeight: 500, color: redesignText.strong }}>
          {profile.name}
        </h2>
        <span style={settingsMonoLabel}>{profile.visibility === 'private' ? 'PRIVÉE' : 'PARTAGÉE'}</span>
        <p
          data-testid="voice-editor-content"
          style={{ margin: '14px 0 0', whiteSpace: 'pre-wrap', fontSize: '14px', lineHeight: 1.55, color: redesignText.body }}
        >
          {profile.content || 'Cette voix n’a pas encore de texte.'}
        </p>
      </section>
    )
  }

  return (
    <section data-testid="voice-editor" aria-label={`Voix ${profile.name}`} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <label htmlFor="voice-editor-name" style={{ ...settingsMonoLabel, display: 'block', marginBottom: 5 }}>
          NOM
        </label>
        <input
          id="voice-editor-name"
          ref={nameInputRef}
          data-testid="voice-editor-name"
          value={name}
          maxLength={120}
          onChange={(e) => {
            setName(e.target.value)
            scheduleText({ name: e.target.value })
          }}
          onBlur={() => void save()}
          aria-invalid={nameError || undefined}
          aria-describedby={nameError ? 'voice-editor-name-error' : undefined}
          style={fieldStyle}
        />
        {nameError && (
          <div
            id="voice-editor-name-error"
            data-testid="voice-editor-name-error"
            role="alert"
            style={{ marginTop: 5, fontSize: '12px', color: redesignState.error }}
          >
            {VOICE_NAME_REQUIRED}
          </div>
        )}
      </div>
      <div>
        <label htmlFor="voice-editor-content" style={{ ...settingsMonoLabel, display: 'block', marginBottom: 5 }}>
          TEXTE DE LA VOIX
        </label>
        <textarea
          id="voice-editor-content"
          data-testid="voice-editor-content"
          value={content}
          rows={12}
          maxLength={VOICE_CONTENT_MAX_LENGTH}
          onChange={(e) => {
            setContent(e.target.value)
            scheduleText({ content: e.target.value })
          }}
          onBlur={() => void save()}
          placeholder="Ex : phrases courtes, peu d'adjectifs, dialogues qui coupent."
          style={{ ...fieldStyle, border: `1px solid ${redesignControl.inputBorder}`, resize: 'vertical', lineHeight: 1.55 }}
        />
        <div style={{ marginTop: 5, fontSize: '12px', color: redesignText.muted }}>
          Envoyé au modèle avec chaque génération d'une scène qui choisit cette voix. Il s'enregistre seul.
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
        <span id="voice-editor-visibility-label" style={settingsMonoLabel}>
          STATUT
        </span>
        <div role="radiogroup" aria-labelledby="voice-editor-visibility-label" style={{ display: 'flex', gap: 5 }}>
          {(['shared', 'private'] as const).map((value) => {
            const checked = visibility === value
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={checked}
                data-testid={`voice-editor-visibility-${value}`}
                onClick={() => changeVisibility(value)}
                style={{
                  ...buttonStyle,
                  minHeight: touch ? TOUCH_TARGET_MIN_PX : 28,
                  padding: '0 9px',
                  borderRadius: 99,
                  fontFamily: redesignFont.mono,
                  fontSize: '10.5px',
                  letterSpacing: '0.06em',
                  borderColor: checked ? redesignAccent.base : redesignControl.border,
                  background: checked ? redesignAccent.selectedBg : 'transparent',
                  color: checked ? redesignAccent.light : redesignText.secondary,
                }}
              >
                {value === 'shared' ? 'PARTAGÉE' : 'PRIVÉE'}
              </button>
            )
          })}
        </div>
        <span style={{ fontSize: '12px', color: redesignText.muted }}>
          {visibility === 'private' ? 'Visible de vous seul.' : "Visible et modifiable par l'équipe."}
        </span>
      </div>
      <div>
        <button
          type="button"
          data-testid="voice-editor-delete"
          onClick={() => {
            setDeleteError(null)
            setConfirmDelete(true)
          }}
          style={{ ...buttonStyle, color: redesignState.error }}
        >
          Supprimer
        </button>
      </div>
      <ConfirmDialog
        isOpen={confirmDelete}
        title="Supprimer cette voix ?"
        message={`La voix « ${name.trim() || profile.name} » sera retirée définitivement. Une scène qui la choisit génèrera sans profil.`}
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        variant="danger"
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(false)}
        error={deleteError}
        errorTestId="voice-editor-delete-error"
        confirmDisabled={deleting}
      />
    </section>
  )
}
