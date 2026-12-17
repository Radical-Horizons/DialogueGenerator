/**
 * Section « Voix d'écriture » de `/profils` (story 20.27 lot B) : trois groupes mono (MES VOIX,
 * ÉQUIPE, VOIX FOURNIES) et l'éditeur de la voix choisie. « Nouvelle voix » crée et ouvre
 * l'éditeur ; une voix fournie se lit et se duplique (« Dupliquer en voix »), sans s'éditer.
 * Invité : listes lisibles, aucun champ ni bouton d'écriture.
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import {
  createAuthorProfileApi,
  listAuthorProfilesApi,
  listPrebuiltAuthorProfilesApi,
  type AuthorProfile,
  type PrebuiltAuthorProfile,
} from '../../api/authorProfiles'
import { useSceneProfileStore } from '../../store/sceneProfileStore'
import { getErrorMessage } from '../../types/errors'
import { migrateLocalAuthorProfiles } from '../../utils/migrateLocalAuthorProfiles'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import {
  redesignAccent,
  redesignFont,
  redesignState,
  redesignText,
} from '../../theme/redesignTokens'
import type { SettingsSaveState } from '../settings/settingsModel'
import { settingsHairline, settingsMonoLabel, settingsOutlineButton } from '../settings/settingsStyles'
import { VoiceEditor } from './VoiceEditor'
import { duplicatedVoiceName, groupVoices, type VoiceSelection } from './profilesModel'
import { theme } from '../../theme'

export const NEW_VOICE_NAME = 'Nouvelle voix'
export const VOICES_EMPTY_TEXT = 'Choisissez une voix pour la lire ou la modifier.'

export interface VoicesSectionProps {
  readOnly: boolean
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
}

function VoiceRow({ label, sub, selected, touch, testId, onSelect }: VoiceRowProps) {
  return (
    <li>
      <button
        type="button"
        data-testid={testId}
        aria-current={selected ? 'true' : undefined}
        onClick={onSelect}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 9,
          minHeight: touch ? TOUCH_TARGET_MIN_PX : 32,
          padding: '7px 14px',
          border: 'none',
          borderTop: settingsHairline,
          background: selected ? redesignAccent.selectedBg : 'transparent',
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
    </li>
  )
}

export function VoicesSection({ readOnly, stacked, onSaveStateChange }: VoicesSectionProps) {
  const [profiles, setProfiles] = useState<AuthorProfile[]>([])
  const [prebuilt, setPrebuilt] = useState<PrebuiltAuthorProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selection, setSelection] = useState<VoiceSelection | null>(null)
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null)
  const clearJustCreated = useCallback(() => setJustCreatedId(null), [])
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const [own, provided] = await Promise.allSettled([listAuthorProfilesApi(), listPrebuiltAuthorProfilesApi()])
    if (own.status === 'fulfilled') setProfiles(own.value)
    if (provided.status === 'fulfilled') setPrebuilt(provided.value)
    const failed = [own, provided].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
    setLoadError(failed ? getErrorMessage(failed.reason) : null)
    setLoading(false)
  }, [])

  useEffect(() => {
    // Les profils nommés du navigateur rejoignent le serveur au premier passage (un invité n'écrit rien).
    const migrate = readOnly ? Promise.resolve() : migrateLocalAuthorProfiles().then(() => undefined)
    void migrate
      .catch((err) => console.warn('Migration des profils locaux différée:', err))
      .finally(() => {
        void reload()
      })
  }, [readOnly, reload])

  const groups = useMemo(() => groupVoices(profiles, prebuilt), [profiles, prebuilt])
  const selectedOwn = selection?.kind === 'own' ? profiles.find((p) => p.id === selection.id) ?? null : null
  const selectedPrebuilt =
    selection?.kind === 'prebuilt' ? prebuilt.find((p) => p.id === selection.id) ?? null : null

  const afterCreate = (created: AuthorProfile) => {
    setProfiles((current) => [...current.filter((p) => p.id !== created.id), created])
    setSelection({ kind: 'own', id: created.id })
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
      const reason = getErrorMessage(err)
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
      const reason = getErrorMessage(err)
      setActionError(reason)
      onSaveStateChange({ status: 'error', reason })
    } finally {
      setBusy(false)
    }
  }

  const touch = stacked
  const groupLabel: CSSProperties = { ...settingsMonoLabel, display: 'block', padding: '14px 14px 5px' }
  const groupEmpty: CSSProperties = { margin: 0, padding: '5px 14px 9px', fontSize: '12.5px', color: redesignText.secondary }

  const list = (
    <nav aria-label="Voix" data-testid="voices-list" style={{ display: 'flex', flexDirection: 'column' }}>
      {!readOnly && (
        <div style={{ padding: '0 14px 9px' }}>
          <button
            type="button"
            data-testid="voices-new"
            onClick={() => void handleCreate()}
            disabled={busy}
            aria-busy={busy || undefined}
            style={{
              ...settingsOutlineButton,
              minHeight: touch ? TOUCH_TARGET_MIN_PX : 32,
              width: '100%',
              border: 'none',
              background: redesignAccent.fill,
              color: theme.button.primary.color,
              fontWeight: 500,
              cursor: busy ? 'progress' : 'pointer',
            }}
          >
            Nouvelle voix
          </button>
        </div>
      )}
      {actionError && (
        <p role="alert" data-testid="voices-action-error" style={{ ...groupEmpty, color: redesignState.error }}>
          {actionError}
        </p>
      )}
      {loading && <p style={groupEmpty}>Chargement des voix…</p>}
      {loadError && (
        <p role="alert" style={groupEmpty}>
          Une partie des voix n'a pas pu être lue : {loadError}
        </p>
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
                  label={voice.name}
                  sub={voice.visibility === 'private' ? 'PRIVÉE' : 'PARTAGÉE'}
                  selected={selection?.kind === 'own' && selection.id === voice.id}
                  touch={touch}
                  onSelect={() => setSelection({ kind: 'own', id: voice.id })}
                />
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
                  label={voice.name}
                  selected={selection?.kind === 'own' && selection.id === voice.id}
                  touch={touch}
                  onSelect={() => setSelection({ kind: 'own', id: voice.id })}
                />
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
                  selected={selection?.kind === 'prebuilt' && selection.id === voice.id}
                  touch={touch}
                  onSelect={() => setSelection({ kind: 'prebuilt', id: voice.id })}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </nav>
  )

  let detail: ReactNode
  if (selectedOwn) {
    detail = (
      <VoiceEditor
        key={selectedOwn.id}
        profile={selectedOwn}
        readOnly={readOnly}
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
        <h2 style={{ margin: '0 0 5px', fontSize: '17px', fontWeight: 500, color: redesignText.strong }}>
          {selectedPrebuilt.name}
        </h2>
        <span style={settingsMonoLabel}>VOIX FOURNIE · LECTURE SEULE</span>
        {selectedPrebuilt.description && (
          <p style={{ margin: '9px 0 0', fontSize: '13px', color: redesignText.secondary }}>{selectedPrebuilt.description}</p>
        )}
        <p style={{ margin: '14px 0', whiteSpace: 'pre-wrap', fontSize: '14px', lineHeight: 1.55, color: redesignText.body }}>
          {selectedPrebuilt.content}
        </p>
        {!readOnly && (
          <button
            type="button"
            data-testid="prebuilt-voice-duplicate"
            onClick={() => void handleDuplicate(selectedPrebuilt)}
            disabled={busy}
            style={{ ...settingsOutlineButton, minHeight: touch ? TOUCH_TARGET_MIN_PX : 32, cursor: busy ? 'progress' : 'pointer' }}
          >
            Dupliquer en voix
          </button>
        )}
      </section>
    )
  } else {
    detail = (
      <p data-testid="voices-empty-detail" style={{ margin: 0, fontSize: '13px', color: redesignText.secondary }}>
        {VOICES_EMPTY_TEXT}
      </p>
    )
  }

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
          borderBottom: stacked ? settingsHairline : 'none',
        }}
      >
        {list}
      </div>
      <div style={{ flex: 1, minWidth: 0, padding: stacked ? '20px 0' : '20px 0 20px 34px', maxWidth: 720 }}>{detail}</div>
    </div>
  )
}
