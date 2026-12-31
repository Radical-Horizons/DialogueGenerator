import { describe, expect, it } from 'vitest'
import type { ArchivedScene, SceneArchive, SceneBackups } from '../../api/sceneBackups'
import {
  archiveDate,
  archiveSize,
  archiveTag,
  archivedSceneMeta,
  archivedSceneState,
  backupAlert,
  filterArchivedScenes,
  homeBackupAlert,
  remoteStatus,
  serverStatus,
  statusDate,
} from './backupsModel'

const NOW = new Date('2026-12-24T09:00:00Z')

const archive = (over: Partial<SceneArchive> = {}): SceneArchive => ({
  id: 'scenes-20261224T030000Z',
  created_at: '2026-12-24T03:00:00Z',
  size_bytes: 412 * 1024,
  readable: true,
  scene_count: 35,
  unreadable_scene_count: 0,
  has_author_data: true,
  kept_as: 'daily',
  ...over,
})

const backups = (over: Partial<SceneBackups> = {}): SceneBackups => ({
  archives: [archive()],
  late: false,
  late_days: 0,
  failure: null,
  running: false,
  remote: { status: 'off', at: null, reason: null },
  ...over,
})

const scene = (over: Partial<ArchivedScene> = {}): ArchivedScene => ({
  document_id: 'forgeron',
  title: 'Rencontre avec le forgeron itinérant',
  reply_count: 19,
  version_count: 6,
  readable: true,
  updated_at: '2026-12-23T10:00:00Z',
  on_server: true,
  ...over,
})

describe('dates à l’heure de Paris', () => {
  it('écrit la date du board, « 1er » et l’année passée compris', () => {
    expect(archiveDate('2026-12-24T03:00:00Z', NOW)).toBe('Jeudi 24 décembre, 04:00')
    expect(archiveDate('2026-12-01T03:00:00Z', NOW)).toBe('Mardi 1er décembre, 04:00')
    // Heure d'été, puis année précédente.
    expect(archiveDate('2026-07-01T02:00:00Z', NOW)).toBe('Mercredi 1er juillet, 04:00')
    expect(archiveDate('2025-12-01T03:00:00Z', NOW)).toBe('Lundi 1er décembre 2025, 04:00')
  })

  it('compte les jours de Paris, pas des tranches de 24 h', () => {
    expect(statusDate('2026-12-24T03:00:00Z', NOW)).toBe('AUJOURD’HUI, 04:00')
    // 22 h 30 UTC le 23, c'est encore le 23 à Paris ; 23 h 30 UTC, déjà le 24.
    expect(statusDate('2026-12-23T22:30:00Z', NOW)).toBe('HIER, 23:30')
    expect(statusDate('2026-12-23T23:30:00Z', NOW)).toBe('AUJOURD’HUI, 00:30')
    expect(statusDate('2026-12-21T03:00:00Z', NOW)).toBe('LUNDI 21 DÉCEMBRE, 04:00')
  })
})

describe('alerte et états', () => {
  it('sans archive', () => {
    const empty = backups({ archives: [], late: true, late_days: null })
    expect(backupAlert(empty)?.title).toBe('Aucune sauvegarde')
    expect(serverStatus(empty, false, NOW)).toMatchObject({ mark: '▲', label: 'AUCUNE ARCHIVE' })
  })

  it('trois jours de retard, avec la raison', () => {
    const late = backups({
      archives: [archive({ created_at: '2026-12-21T03:00:00Z' })],
      late: true,
      late_days: 3,
      failure: 'disque du serveur plein',
    })
    expect(backupAlert(late)).toEqual({
      title: 'Dernière sauvegarde il y a 3 jours',
      text: 'Les nuits suivantes n’ont rien gardé : disque du serveur plein. « Sauvegarder maintenant » réessaie aussitôt.',
    })
    expect(serverStatus(late, false, NOW)).toMatchObject({ mark: '▲', tone: 'pending', label: 'LUNDI 21 DÉCEMBRE, 04:00' })
  })

  it('à jour, puis en cours ; une archive illisible ne compte pas comme la dernière', () => {
    expect(backupAlert(backups())).toBeNull()
    expect(serverStatus(backups(), false, NOW)).toEqual({
      mark: '●',
      tone: 'ok',
      label: 'AUJOURD’HUI, 04:00',
      text: '35 scènes · 412 Ko',
    })
    expect(serverStatus(backups(), true, NOW).label).toBe('SAUVEGARDE EN COURS…')
    const broken = archive({ id: 'abîmée', readable: false, scene_count: null })
    const before = archive({ id: 'avant', created_at: '2026-12-23T03:00:00Z' })
    expect(serverStatus(backups({ archives: [broken, before] }), false, NOW).label).toBe('HIER, 04:00')
  })

  it('Accueil : retard et envoi en échec, jamais une installation neuve', () => {
    expect(homeBackupAlert(backups())).toBeNull()
    expect(homeBackupAlert(backups({ archives: [], late: true, late_days: null }))).toBeNull()
    expect(homeBackupAlert(backups({ archives: [], late: true, late_days: null, failure: 'disque du serveur plein' }))).toEqual({
      title: 'Aucune sauvegarde',
      text: 'Dernier essai en échec : disque du serveur plein.',
    })
    expect(homeBackupAlert(backups({ late: true, late_days: 3 }))).toEqual({
      title: 'Dernière sauvegarde il y a 3 jours',
      text: 'Rien n’a été gardé depuis.',
    })
    const failed = { status: 'failed', at: null, reason: 'Accès refusé' } as const
    expect(homeBackupAlert(backups({ remote: failed }))).toEqual({
      title: 'La copie hors du serveur ne part plus',
      text: 'Accès refusé. Les archives restent sur le serveur seulement.',
    })
    // `missing` : jamais réglée sur le serveur de production ; `off`, plus haut, ne dit rien.
    expect(homeBackupAlert(backups({ remote: { status: 'missing', at: null, reason: null } }))?.title).toBe(
      'Aucune copie hors du serveur',
    )
  })

  it('copie hors du serveur : tous les états', () => {
    const at = '2026-12-24T03:01:00Z'
    expect(remoteStatus({ status: 'off', at: null, reason: null }, NOW).label).toBe('PAS ENCORE RÉGLÉE')
    expect(remoteStatus({ status: 'missing', at: null, reason: null }, NOW).label).toBe('PAS ENCORE RÉGLÉE')
    expect(remoteStatus({ status: 'pending', at: null, reason: null }, NOW).label).toBe('ENVOI EN ATTENTE')
    expect(remoteStatus({ status: 'sending', at: null, reason: null }, NOW).label).toBe('ENVOI EN COURS…')
    expect(remoteStatus({ status: 'sent', at, reason: null }, NOW).label).toBe('ENVOYÉE · AUJOURD’HUI, 04:01')
    expect(remoteStatus({ status: 'failed', at, reason: 'Dépôt injoignable' }, NOW)).toEqual({
      mark: '▲',
      tone: 'error',
      label: 'ÉCHEC DE L’ENVOI · AUJOURD’HUI, 04:01',
      text: 'Dépôt injoignable. L’archive est bien sur le serveur ; l’envoi est retenté toutes les heures.',
    })
  })
})

describe('archives et scènes', () => {
  it('étiquettes et tailles', () => {
    expect(archiveTag(archive())).toBeNull()
    expect(archiveTag(archive({ kept_as: 'monthly' }))?.label).toBe('1RE DU MOIS')
    expect(archiveTag(archive({ has_author_data: false }))?.label).toBe('SCÈNES SEULES')
    expect(archiveTag(archive({ kept_as: 'monthly', has_author_data: false }))?.label).toBe('1RE DU MOIS · SCÈNES SEULES')
    expect(archiveTag(archive({ readable: false, kept_as: null }))?.label).toBe('▲ ARCHIVE ILLISIBLE')
    expect(archiveTag(archive({ unreadable_scene_count: 1 }))?.label).toBe('▲ 1 SCÈNE ABÎMÉE')
    expect([archiveSize(10), archiveSize(412 * 1024), archiveSize(1024 * 1024 * 2.5)]).toEqual(['1 Ko', '412 Ko', '2,5 Mo'])
  })

  it('état d’une scène : présence, puis réponse du serveur', () => {
    expect(archivedSceneState(scene()).label).toBe('SUR LE SERVEUR')
    expect(archivedSceneState(scene({ on_server: false })).label).toBe('ABSENTE DU SERVEUR')
    const recovery = { version_name: 'Sauvegarde du 24 décembre 2026', owner_kept: true, can_open: true }
    // Crue absente, trouvée recréée par le serveur : c'est sa réponse qui s'affiche.
    expect(archivedSceneState(scene({ on_server: false }), { ...recovery, outcome: 'version_added' }).label).toBe(
      '✓ « SAUVEGARDE DU 24 DÉCEMBRE 2026 » DANS SES VERSIONS',
    )
    expect(archivedSceneState(scene(), { ...recovery, outcome: 'recreated' }).label).toBe(
      '✓ REVENUE À L’ACCUEIL DE SON PROPRIÉTAIRE',
    )
    expect(archivedSceneState(scene(), { ...recovery, outcome: 'recreated', owner_kept: false }).label).toBe(
      '✓ REVENUE À VOTRE ACCUEIL : PROPRIÉTAIRE INCONNU DU SERVEUR',
    )
    expect(archivedSceneMeta(scene())).toBe('19 RÉPLIQUES · 6 VERSIONS')
    expect(archivedSceneMeta(scene({ readable: false }))).toContain('ILLISIBLE')
  })

  it('cherche dans les titres sans casse ni accents', () => {
    const scenes = [scene(), scene({ document_id: 'ether', title: 'L’Éthérée' })]
    expect(filterArchivedScenes(scenes, "l'etheree").map((s) => s.document_id)).toEqual(['ether'])
    expect(filterArchivedScenes(scenes, ' ')).toHaveLength(2)
  })
})
