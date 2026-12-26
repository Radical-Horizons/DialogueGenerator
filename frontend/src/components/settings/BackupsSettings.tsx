/**
 * Réglages › Sauvegardes (story 10.3, R4 ; board `Reglages`, section `sauvegardes`) : état de la
 * sauvegarde de la nuit, copie hors du serveur, archives, récupération d'une scène.
 * Rien ne s'y remplace, donc aucune confirmation ; tant qu'une sauvegarde ou un envoi court, la
 * liste se relit seule.
 */
import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  SCENE_BACKUPS_QUERY_KEY,
  createSceneBackup,
  downloadSceneArchive,
  getArchivedScenes,
  getSceneBackups,
  recoverArchivedScene,
  type ArchivedScene,
  type SceneArchive,
} from '../../api/sceneBackups'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { getErrorMessage } from '../../types/errors'
import { triggerBlobDownload } from '../../utils/downloadBlob'
import { SCENE_BINDER_QUERY_KEY } from '../../utils/sceneBinderQuery'
import { buildSceneHref } from '../../utils/sceneRoute'
import {
  archiveDate,
  archiveSize,
  archiveTag,
  archivedSceneMeta,
  archivedSceneState,
  backupAlert,
  filterArchivedScenes,
  remoteStatus,
  scenesCount,
  serverStatus,
  type BackupStatus,
  type BackupTone,
} from './backupsModel'
import { settingsHairline, settingsMonoLabel, settingsOutlineButton } from './settingsStyles'

const POLL_MS = 2_000

const TONE_COLOR: Record<BackupTone, string> = {
  ok: redesignState.ok,
  accent: redesignAccent.text,
  pending: redesignState.pending,
  error: redesignState.error,
  muted: redesignText.muted,
}

const secondaryText: CSSProperties = { fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }
const monoValue: CSSProperties = { fontFamily: redesignFont.mono, fontSize: '10.5px', letterSpacing: '0.05em' }

export interface BackupsSettingsProps {
  /** Sous 1024 px : blocs empilés, cibles de 44 px. */
  stacked: boolean
}

export function BackupsSettings({ stacked }: BackupsSettingsProps) {
  const queryClient = useQueryClient()
  const [openId, setOpenId] = useState<string | null>(null)
  const query = useQuery({
    queryKey: SCENE_BACKUPS_QUERY_KEY,
    queryFn: getSceneBackups,
    refetchInterval: ({ state }) =>
      state.data?.running || state.data?.remote.status === 'sending' ? POLL_MS : false,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: SCENE_BACKUPS_QUERY_KEY, exact: true })
  const creation = useMutation({ mutationFn: createSceneBackup, onSettled: refresh })
  const button = buttonStyle(stacked)
  const backups = query.data

  if (!backups) {
    return query.isError ? (
      <div role="alert" style={{ borderTop: settingsHairline, padding: '14px 0', display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '13px', color: redesignText.body }}>
          Sauvegardes indisponibles : {getErrorMessage(query.error)}
        </span>
        <button type="button" onClick={() => void query.refetch()} style={button}>
          Réessayer
        </button>
      </div>
    ) : (
      <p role="status" style={{ ...settingsMonoLabel, borderTop: settingsHairline, margin: 0, padding: '14px 0' }}>
        LECTURE DES ARCHIVES…
      </p>
    )
  }

  const busy = creation.isPending || backups.running
  const alert = backupAlert(backups)
  const { archives } = backups

  return (
    <div data-testid="settings-backups" style={{ paddingBottom: 20 }}>
      {alert && (
        <div
          role="alert"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
            marginBottom: 14,
            padding: '9px 14px',
            background: redesignState.pendingBg,
            boxShadow: `inset 2px 0 0 ${redesignState.pending}`,
          }}
        >
          <span style={{ fontSize: '13.5px', fontWeight: 500, color: redesignText.strong }}>
            <span aria-hidden="true" style={{ color: redesignState.pending }}>
              ▲
            </span>{' '}
            {alert.title}
          </span>
          <span style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignText.body }}>{alert.text}</span>
        </div>
      )}

      <StatusRow
        title="Sur le serveur"
        description="Une archive par nuit : scènes et versions, comptes, conversations, templates, profils et images."
        status={serverStatus(backups, busy)}
        stacked={stacked}
        testId="backups-server"
        error={creation.isError && !busy ? getErrorMessage(creation.error) : null}
        action={
          <button type="button" disabled={busy} onClick={() => creation.mutate()} style={{ ...button, cursor: busy ? 'default' : 'pointer' }}>
            {busy ? 'Sauvegarde…' : 'Sauvegarder maintenant'}
          </button>
        }
      />
      <StatusRow
        title="Hors du serveur"
        description="Copie de chaque archive dans un dépôt Git privé, sans les comptes ni les mots de passe."
        status={remoteStatus(backups.remote)}
        stacked={stacked}
        testId="backups-remote"
      />

      <section aria-labelledby="backups-archives" style={{ padding: '14px 0', borderTop: settingsHairline }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '5px 20px',
            paddingBottom: 9,
          }}
        >
          <h2 id="backups-archives" style={{ ...settingsMonoLabel, margin: 0, fontWeight: 400 }}>
            {archives.length > 0 ? `ARCHIVES · ${archives.length}` : 'ARCHIVES'}
          </h2>
          <span style={secondaryText}>
            Gardées : les 14 derniers jours, et la première de chacun des 6 derniers mois. Un téléchargement ne contient
            jamais de mot de passe.
          </span>
        </div>
        {archives.length === 0 ? (
          <p style={{ margin: 0, padding: '14px 0', borderTop: settingsHairline, fontSize: '13px', color: redesignText.secondary }}>
            Aucune archive.
          </p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {archives.map((archive) => (
              <ArchiveRow
                key={archive.id}
                archive={archive}
                open={archive.readable && openId === archive.id}
                onToggle={() => setOpenId((current) => (current === archive.id ? null : archive.id))}
                stacked={stacked}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function buttonStyle(stacked: boolean): CSSProperties {
  return {
    ...settingsOutlineButton,
    boxSizing: 'border-box',
    whiteSpace: 'nowrap',
    ...(stacked ? { minHeight: TOUCH_TARGET_MIN_PX } : {}),
  }
}

interface StatusRowProps {
  title: string
  description: string
  status: BackupStatus
  stacked: boolean
  testId: string
  error?: string | null
  action?: ReactNode
}

function StatusRow({ title, description, status, stacked, testId, error, action }: StatusRowProps) {
  const labelId = useId()
  return (
    <section
      aria-labelledby={labelId}
      style={{
        display: 'grid',
        gridTemplateColumns: stacked ? 'minmax(0, 1fr)' : `240px minmax(0, 1fr)${action ? ' auto' : ''}`,
        gap: stacked ? 9 : '0 20px',
        alignItems: 'center',
        justifyItems: stacked ? 'start' : 'stretch',
        padding: '14px 0',
        borderTop: settingsHairline,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span id={labelId} style={{ fontSize: '14px', fontWeight: 500, color: redesignText.strong }}>
          {title}
        </span>
        <span style={secondaryText}>{description}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <div role="status" data-testid={testId} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span style={{ ...monoValue, color: TONE_COLOR[status.tone] }}>
            <span aria-hidden="true">{status.mark}</span> {status.label}
          </span>
          {status.text && <span style={secondaryText}>{status.text}</span>}
        </div>
        {error && (
          <span role="alert" style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignState.error }}>
            {error}
          </span>
        )}
      </div>
      {action}
    </section>
  )
}

interface ArchiveRowProps {
  archive: SceneArchive
  open: boolean
  onToggle: () => void
  stacked: boolean
}

function ArchiveRow({ archive, open, onToggle, stacked }: ArchiveRowProps) {
  const panelId = useId()
  const date = archiveDate(archive.created_at)
  const tag = archiveTag(archive)
  const button = buttonStyle(stacked)
  const download = useMutation({
    mutationFn: () => downloadSceneArchive(archive.id),
    onSuccess: (blob) => triggerBlobDownload({ blob, filename: `${archive.id}.zip` }),
  })
  const count: CSSProperties = { ...monoValue, color: redesignText.muted, textAlign: stacked ? 'left' : 'right' }
  return (
    <li data-testid={`backup-archive-${archive.id}`} style={{ borderTop: settingsHairline }}>
      <div
        style={{
          display: stacked ? 'flex' : 'grid',
          flexWrap: 'wrap',
          gridTemplateColumns: 'minmax(0, 1fr) 96px 80px auto',
          gap: stacked ? '7px 14px' : '0 20px',
          alignItems: 'center',
          minHeight: 46,
          padding: stacked ? '9px 0' : 0,
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'baseline',
            flexWrap: 'wrap',
            gap: '0 14px',
            minWidth: 0,
            flexBasis: stacked ? '100%' : undefined,
          }}
        >
          <span style={{ fontSize: '14px', color: redesignText.strong }}>{date}</span>
          {tag && (
            <span
              style={{
                fontFamily: redesignFont.mono,
                fontSize: '10px',
                letterSpacing: '0.06em',
                color: tag.tone === 'muted' ? redesignText.label : TONE_COLOR[tag.tone],
              }}
            >
              {tag.label}
            </span>
          )}
        </span>
        <span style={count}>{archive.scene_count === null ? '' : scenesCount(archive.scene_count).toUpperCase()}</span>
        <span style={count}>{archiveSize(archive.size_bytes).toUpperCase()}</span>
        <span
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 9,
            justifyContent: stacked ? 'flex-start' : 'flex-end',
            minWidth: stacked ? 0 : 290,
            flexBasis: stacked ? '100%' : undefined,
          }}
        >
          {archive.readable && (
            <>
              <button
                type="button"
                aria-label={`Télécharger l’archive du ${date.toLowerCase()}`}
                disabled={download.isPending}
                onClick={() => download.mutate()}
                style={button}
              >
                {download.isPending ? 'Téléchargement…' : 'Télécharger'}
              </button>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                onClick={onToggle}
                style={{ ...button, background: open ? redesignSurface.nodeHeader : 'transparent' }}
              >
                Récupérer une scène <span aria-hidden="true">{open ? '▴' : '▾'}</span>
              </button>
            </>
          )}
        </span>
      </div>
      {download.isError && (
        <p role="alert" style={{ margin: '0 0 9px', fontSize: '12.5px', color: redesignState.error }}>
          Téléchargement impossible : {getErrorMessage(download.error)}
        </p>
      )}
      {open && <ArchivedScenes archiveId={archive.id} panelId={panelId} stacked={stacked} />}
    </li>
  )
}

function ArchivedScenes({ archiveId, panelId, stacked }: { archiveId: string; panelId: string; stacked: boolean }) {
  const [search, setSearch] = useState('')
  const query = useQuery({
    queryKey: [...SCENE_BACKUPS_QUERY_KEY, archiveId, 'scenes'],
    queryFn: () => getArchivedScenes(archiveId),
  })
  const shown = filterArchivedScenes(query.data ?? [], search)
  return (
    <div
      id={panelId}
      style={{
        margin: '0 0 14px',
        padding: stacked ? '14px' : '14px 20px',
        border: `1px solid ${redesignHairline.strong}`,
        borderRadius: redesignRadius.node,
        background: redesignSurface.panel,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: stacked ? 'wrap' : 'nowrap', gap: '9px 20px', paddingBottom: 9 }}>
        <input
          type="search"
          aria-label="Chercher une scène dans l'archive"
          placeholder="Chercher une scène"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          style={{
            width: stacked ? '100%' : 280,
            flex: 'none',
            height: stacked ? TOUCH_TARGET_MIN_PX : 32,
            boxSizing: 'border-box',
            padding: '0 12px',
            borderRadius: redesignRadius.control,
            border: `1px solid ${redesignControl.inputBorder}`,
            background: redesignSurface.base,
            color: redesignText.body,
            fontFamily: 'inherit',
            fontSize: stacked ? '16px' : '13px',
          }}
        />
        <span style={secondaryText}>
          Une scène absente revient à l'Accueil de son propriétaire. Une scène encore présente ne change pas : son état
          d'alors s'ajoute à ses versions.
        </span>
      </div>
      {query.isPending && (
        <p role="status" style={{ ...settingsMonoLabel, margin: 0, padding: '14px 0', borderTop: settingsHairline }}>
          LECTURE DE L’ARCHIVE…
        </p>
      )}
      {query.isError && (
        <p role="alert" style={{ margin: 0, padding: '14px 0', borderTop: settingsHairline, fontSize: '13px', color: redesignState.error }}>
          {getErrorMessage(query.error)}
        </p>
      )}
      {query.data && shown.length === 0 && (
        <p style={{ margin: 0, padding: '14px 0', borderTop: settingsHairline, fontSize: '13px', color: redesignText.secondary }}>
          {query.data.length === 0 ? 'Aucune scène dans cette archive.' : 'Aucune scène à ce titre dans cette archive.'}
        </p>
      )}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {shown.map((scene) => (
          <ArchivedSceneRow key={scene.document_id} archiveId={archiveId} scene={scene} stacked={stacked} />
        ))}
      </ul>
    </div>
  )
}

function ArchivedSceneRow({ archiveId, scene, stacked }: { archiveId: string; scene: ArchivedScene; stacked: boolean }) {
  const queryClient = useQueryClient()
  const recovery = useMutation({
    mutationFn: () => recoverArchivedScene(archiveId, scene.document_id),
    onSuccess: () => {
      // L'Accueil, le classeur et la palette lisent cette même liste.
      void queryClient.invalidateQueries({ queryKey: SCENE_BINDER_QUERY_KEY })
    },
    // Présence de la scène, et archive devenue illisible : le serveur vient de les relire.
    onSettled: () => queryClient.invalidateQueries({ queryKey: SCENE_BACKUPS_QUERY_KEY }),
  })
  const done = recovery.data
  const state = archivedSceneState(scene, done)
  const button = buttonStyle(stacked)
  // D'un contenu illisible, aucune version ne peut être tirée.
  const recoverable = scene.readable || !scene.on_server
  return (
    <li
      data-testid={`backup-scene-${scene.document_id}`}
      style={{
        display: 'grid',
        gridTemplateColumns: stacked ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) fit-content(45%) 230px',
        gap: stacked ? 7 : '0 20px',
        alignItems: 'center',
        minHeight: 46,
        padding: stacked ? '9px 0' : 0,
        borderTop: settingsHairline,
      }}
    >
      <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
        <span
          title={scene.title}
          style={{ fontSize: '13.5px', color: redesignText.strong, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {scene.title}
        </span>
        <span style={{ ...monoValue, fontSize: '10px', color: redesignText.muted }}>{archivedSceneMeta(scene)}</span>
        {recovery.isError && (
          <span role="alert" style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignState.error }}>
            {getErrorMessage(recovery.error)}
          </span>
        )}
      </span>
      <span
        role="status"
        style={{
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.06em',
          color: state.tone === 'muted' ? redesignText.label : TONE_COLOR[state.tone],
        }}
      >
        {state.label}
      </span>
      <span style={{ display: 'flex', justifyContent: stacked ? 'flex-start' : 'flex-end' }}>
        {done ? (
          done.can_open && (
            <Link
              to={buildSceneHref(scene.document_id, 'script')}
              aria-label={`Ouvrir la scène « ${scene.title} »`}
              style={{ ...button, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}
            >
              Ouvrir la scène
            </Link>
          )
        ) : (
          recoverable && (
            <button
              type="button"
              disabled={recovery.isPending}
              aria-label={`${scene.on_server ? 'Ajouter à ses versions' : 'Récupérer la scène'} : ${scene.title}`}
              onClick={() => recovery.mutate()}
              style={button}
            >
              {recovery.isPending ? 'Récupération…' : scene.on_server ? 'Ajouter à ses versions' : 'Récupérer la scène'}
            </button>
          )
        )}
      </span>
    </li>
  )
}
