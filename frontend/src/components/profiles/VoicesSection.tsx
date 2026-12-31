/**
 * Section « Voix d'écriture » de `/profils` (story 20.27 lot B) : trois groupes mono (MES VOIX,
 * ÉQUIPE, VOIX FOURNIES) et l'éditeur de la voix choisie. « Nouvelle voix » crée et ouvre
 * l'éditeur ; une voix fournie se lit et se duplique (« Dupliquer en voix »), sans s'éditer. Sous
 * 1024 px, la voix choisie s'ouvre sous sa ligne : après la liste, elle s'ouvrait hors de l'écran.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  createAuthorProfileApi,
  listAuthorProfilesApi,
  listPrebuiltAuthorProfilesApi,
  type AuthorProfile,
  type PrebuiltAuthorProfile,
} from '../../api/authorProfiles'
import { useSceneProfileStore } from '../../store/sceneProfileStore'
import { failureMessage } from '../../types/errors'
import { RetryNotice } from '../shared/RetryNotice'
import { migrateLocalAuthorProfiles } from '../../utils/migrateLocalAuthorProfiles'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import {
  redesignAccent,
  redesignFont,
  redesignRadius,
  redesignState,
  redesignText,
} from '../../theme/redesignTokens'
import type { SettingsSaveState } from '../../utils/settingsModel'
import { settingsHairline, settingsMonoLabel, settingsOutlineButton } from '../settings/settingsStyles'
import { useVoiceDetailHost } from './useVoiceDetailHost'
import { VoiceDetailSlot } from './VoiceDetailSlot'
import { VoiceEditor, type VoiceDraft } from './VoiceEditor'
import { duplicatedVoiceName, groupVoices, type VoiceSelection } from './profilesModel'

export const NEW_VOICE_NAME = 'Nouvelle voix'
export const VOICES_EMPTY_TEXT = 'Choisir une voix pour la lire ou la modifier.'

export interface VoicesSectionProps {
  stacked: boolean
  onSaveStateChange: (state: SettingsSaveState) => void
}

interface VoiceRowProps {
  label: string
  sub?: string
  selected: boolean
  touch: boolean
  testId: string
  onSelect: () => void
  /** Colonnes empilées : la voix choisie, ouverte sous sa ligne. */
  children?: ReactNode
}

function VoiceRow({ label, sub, selected, touch, testId, onSelect, children }: VoiceRowProps) {
  return (
    <li>
      <button
        type="button"
        className="dg-list-row"
        data-selected={selected}
        data-testid={testId}
        aria-current={!touch && selected ? 'true' : undefined}
        aria-expanded={touch ? selected : undefined}
        onClick={onSelect}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 9,
          minHeight: touch ? TOUCH_TARGET_MIN_PX : 32,
          padding: touch ? '13px 14px' : '7px 14px',
          border: 'none',
          borderTop: settingsHairline,
          borderRadius: 0,
          boxShadow: selected ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
          textAlign: 'left',
          fontFamily: 'inherit',
          fontSize: '13.5px',
          color: selected ? redesignText.strong : redesignText.row,
          cursor: 'pointer',
        }}
      >
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
        {sub && (
          <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.04em', color: redesignText.muted }}>
            {sub}
          </span>
        )}
      </button>
      {touch && selected && <div style={{ padding: '14px 14px 20px' }}>{children}</div>}
    </li>
  )
}

export function VoicesSection({ stacked, onSaveStateChange }: VoicesSectionProps) {
  const [profiles, setProfiles] = useState<AuthorProfile[]>([])
  const [prebuilt, setPrebuilt] = useState<PrebuiltAuthorProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selection, setSelection] = useState<VoiceSelection | null>(null)
  const [openedName, setOpenedName] = useState('')
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null)
  const detailHost = useVoiceDetailHost()
  /** Saisies que le serveur n'a pas encore rendues : une voix rouverte trop vite, ou après un échec, les retrouve. */
  const unsavedRef = useRef(new Map<string, VoiceDraft>())
  const keepUnsaved = useCallback((id: string, draft: VoiceDraft | null) => {
    if (draft) unsavedRef.current.set(id, draft)
    else unsavedRef.current.delete(id)
  }, [])
  const clearJustCreated = useCallback(() => setJustCreatedId(null), [])
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const [own, provided] = await Promise.allSettled([listAuthorProfilesApi(), listPrebuiltAuthorProfilesApi()])
    if (own.status === 'fulfilled') setProfiles(own.value)
    if (provided.status === 'fulfilled') setPrebuilt(provided.value)
    const failed = [own, provided].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
    setLoadError(failed ? failureMessage("Une partie des voix n'a pas pu être lue", failed.reason) : null)
    setLoading(false)
  }, [])

  useEffect(() => {
    // Les profils nommés du navigateur rejoignent le serveur au premier passage.
    void migrateLocalAuthorProfiles()
      .catch((err) => console.warn('Migration des profils locaux différée:', err))
      .finally(() => {
        void reload()
      })
  }, [reload])

  // Ouverte sous sa ligne, une voix renommée garde sa place jusqu'à sa fermeture : la liste retriée
  // déplacerait le champ en cours de frappe, qui perdrait le focus.
  const groups = useMemo(() => {
    const placed = profiles.map((p) => (stacked && p.id === selection?.id ? { ...p, name: openedName } : p))
    return groupVoices(placed, prebuilt)
  }, [profiles, prebuilt, stacked, selection, openedName])
  const currentName = (voice: AuthorProfile) => profiles.find((p) => p.id === voice.id)?.name ?? voice.name
  const selectedOwn = selection?.kind === 'own' ? profiles.find((p) => p.id === selection.id) ?? null : null
  const selectedPrebuilt =
    selection?.kind === 'prebuilt' ? prebuilt.find((p) => p.id === selection.id) ?? null : null

  const open = (kind: VoiceSelection['kind'], voice: { id: string; name: string }) => {
    setOpenedName(voice.name)
    setSelection({ kind, id: voice.id })
  }
  const isOpen = (kind: VoiceSelection['kind'], id: string) => selection?.kind === kind && selection.id === id
  /** Colonnes empilées : un second clic referme la voix. */
  const toggle = (kind: VoiceSelection['kind'], voice: { id: string; name: string }) =>
    stacked && isOpen(kind, voice.id) ? setSelection(null) : open(kind, voice)

  const afterCreate = (created: AuthorProfile) => {
    setProfiles((current) => [...current.filter((p) => p.id !== created.id), created])
    open('own', created)
    setJustCreatedId(created.id)
    onSaveStateChange({ status: 'saved', at: new Date() })
    void useSceneProfileStore.getState().load()
  }

  const handleCreate = async () => {
    if (busy) return
    setBusy(true)
    setActionError(null)
    onSaveStateChange({ status: 'saving' })
    try {
      afterCreate(await createAuthorProfileApi({ name: NEW_VOICE_NAME, content: '' }))
    } catch (err) {
      const reason = failureMessage('Voix non créée', err)
      setActionError(reason)
      onSaveStateChange({ status: 'error', reason })
    } finally {
      setBusy(false)
    }
  }

  const handleDuplicate = async (voice: PrebuiltAuthorProfile) => {
    if (busy) return
    setBusy(true)
    setActionError(null)
    onSaveStateChange({ status: 'saving' })
    try {
      // Une copie démarre privée : c'est un brouillon de son auteur.
      const created = await createAuthorProfileApi({
        name: duplicatedVoiceName(voice.name),
        description: voice.description,
        content: voice.content,
        visibility: 'private',
      })
      afterCreate(created)
    } catch (err) {
      const reason = failureMessage('Voix non créée', err)
      setActionError(reason)
      onSaveStateChange({ status: 'error', reason })
    } finally {
      setBusy(false)
    }
  }

  const touch = stacked
  const groupLabel: CSSProperties = { ...settingsMonoLabel, display: 'block', padding: '14px 14px 5px' }
  const groupEmpty: CSSProperties = { margin: 0, padding: '5px 14px 9px', fontSize: '12.5px', color: redesignText.secondary }

  let detail: ReactNode
  if (selectedOwn) {
    detail = (
      <VoiceEditor
        key={selectedOwn.id}
        profile={selectedOwn}
        unsaved={unsavedRef.current.get(selectedOwn.id)}
        onUnsaved={keepUnsaved}
        touch={touch}
        autoFocusName={justCreatedId === selectedOwn.id}
        onNameAutoFocused={clearJustCreated}
        onChanged={(updated) =>
          setProfiles((current) => current.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)))
        }
        onDeleted={(id) => {
          setProfiles((current) => current.filter((p) => p.id !== id))
          setSelection(null)
        }}
        onSaveStateChange={onSaveStateChange}
      />
    )
  } else if (selectedPrebuilt) {
    detail = (
      <section data-testid="prebuilt-voice-view" aria-label={`Voix fournie ${selectedPrebuilt.name}`}>
        {!stacked && (
          <h2 style={{ margin: '0 0 5px', fontSize: '17px', fontWeight: 500, color: redesignText.strong }}>
            {selectedPrebuilt.name}
          </h2>
        )}
        <span style={settingsMonoLabel}>VOIX FOURNIE · LECTURE SEULE</span>
        {selectedPrebuilt.description && (
          <p style={{ margin: '9px 0 0', fontSize: '13px', color: redesignText.secondary }}>{selectedPrebuilt.description}</p>
        )}
        <p style={{ margin: '14px 0', whiteSpace: 'pre-wrap', fontSize: '14px', lineHeight: 1.55, color: redesignText.body }}>
          {selectedPrebuilt.content}
        </p>
        <button
          type="button"
          data-testid="prebuilt-voice-duplicate"
          onClick={() => void handleDuplicate(selectedPrebuilt)}
          disabled={busy}
          style={{ ...settingsOutlineButton, minHeight: touch ? TOUCH_TARGET_MIN_PX : 32, cursor: busy ? 'progress' : 'pointer' }}
        >
          Dupliquer en voix
        </button>
      </section>
    )
  } else {
    detail = (
      <p data-testid="voices-empty-detail" style={{ margin: 0, fontSize: '13px', color: redesignText.secondary }}>
        {VOICES_EMPTY_TEXT}
      </p>
    )
  }

  const list = (
    <nav aria-label="Voix" data-testid="voices-list" style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '0 14px 9px' }}>
        <button
          type="button"
          data-testid="voices-new"
          onClick={() => void handleCreate()}
          disabled={busy}
          aria-busy={busy || undefined}
          className="dg-btn-primary"
          style={{
            minHeight: touch ? TOUCH_TARGET_MIN_PX : 32,
            width: '100%',
            padding: '0 14px',
            borderRadius: redesignRadius.control,
            fontSize: '13px',
            cursor: busy ? 'progress' : undefined,
          }}
        >
          Nouvelle voix
        </button>
      </div>
      {actionError && (
        <p data-testid="voices-action-error" style={{ ...groupEmpty, color: redesignState.error }}>
          {actionError}
        </p>
      )}
      {loading && <p style={groupEmpty}>Chargement des voix…</p>}
      {loadError && (
        <RetryNotice message={loadError} onRetry={() => void reload()} style={{ padding: '5px 14px 9px' }} />
      )}
      {!loading && (
        <>
          <span style={groupLabel} data-testid="voices-group-mine">
            MES VOIX · {groups.mine.length}
          </span>
          {groups.mine.length === 0 ? (
            <p style={groupEmpty}>Les voix que vous créez s'afficheront ici.</p>
          ) : (
            <ul aria-label="Mes voix" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {groups.mine.map((voice) => (
                <VoiceRow
                  key={voice.id}
                  testId="voice-row"
                  label={currentName(voice)}
                  sub={voice.visibility === 'private' ? 'PRIVÉE' : 'PARTAGÉE'}
                  selected={isOpen('own', voice.id)}
                  touch={touch}
                  onSelect={() => toggle('own', voice)}
                >
                  <VoiceDetailSlot host={detailHost} />
                </VoiceRow>
              ))}
            </ul>
          )}
          <span style={groupLabel} data-testid="voices-group-team">
            ÉQUIPE · {groups.team.length}
          </span>
          {groups.team.length === 0 ? (
            <p style={groupEmpty}>Les voix partagées par l'équipe s'afficheront ici.</p>
          ) : (
            <ul aria-label="Voix de l'équipe" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {groups.team.map((voice) => (
                <VoiceRow
                  key={voice.id}
                  testId="voice-row"
                  label={currentName(voice)}
                  selected={isOpen('own', voice.id)}
                  touch={touch}
                  onSelect={() => toggle('own', voice)}
                >
                  <VoiceDetailSlot host={detailHost} />
                </VoiceRow>
              ))}
            </ul>
          )}
          <span style={groupLabel} data-testid="voices-group-prebuilt">
            VOIX FOURNIES · {groups.prebuilt.length}
          </span>
          {groups.prebuilt.length === 0 ? (
            <p style={groupEmpty}>Les voix fournies avec le projet s'afficheront ici.</p>
          ) : (
            <ul aria-label="Voix fournies" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {groups.prebuilt.map((voice) => (
                <VoiceRow
                  key={voice.id}
                  testId="prebuilt-voice-row"
                  label={voice.name}
                  selected={isOpen('prebuilt', voice.id)}
                  touch={touch}
                  onSelect={() => toggle('prebuilt', voice)}
                >
                  <VoiceDetailSlot host={detailHost} />
                </VoiceRow>
              ))}
            </ul>
          )}
        </>
      )}
    </nav>
  )

  return (
    <div
      data-testid="voices-section"
      style={{
        display: 'flex',
        flexDirection: stacked ? 'column' : 'row',
        borderTop: settingsHairline,
        minHeight: 0,
      }}
    >
      <div
        style={{
          width: stacked ? '100%' : 280,
          flex: 'none',
          boxSizing: 'border-box',
          paddingTop: 14,
          borderRight: stacked ? 'none' : settingsHairline,
        }}
      >
        {list}
      </div>
      {!stacked && (
        <div style={{ flex: 1, minWidth: 0, padding: '20px 0 20px 34px', maxWidth: 720 }}>
          <VoiceDetailSlot host={detailHost} />
        </div>
      )}
      {createPortal(detail, detailHost.element)}
    </div>
  )
}
