/**
 * Aperçu d'une fiche du GDD citée dans la scène (board `Fiche`), puis son détail complet
 * en fenêtre. ÉCHAP ferme et rend le focus à ce qui l'a ouvert. Le catalogue de la scène n'a
 * que de quoi reconnaître une fiche : son contenu se demande à l'ouverture.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import * as contextAPI from '../../api/context'
import { mentionCatalogs, useSceneCatalogStore } from '../../store/sceneCatalogStore'
import { failureMessage } from '../../types/errors'
import { ContextDetail } from '../context/ContextDetail'
import { RetryNotice } from '../shared/RetryNotice'
import { extractTextFromGddValue, getGddEntitySummary } from '../../utils/gddSummary'
import { entityInitials } from '../../utils/entityInitials'
import type { GddCatalogEntry } from '../../utils/gddEntityNames'
import { speakerKey } from '../../utils/sceneDramatis'
import type { MentionCategory } from '../../utils/sceneSheet'
import {
  redesignAccent,
  redesignBackdrop,
  redesignHairline,
  redesignRadius,
  redesignShadow,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import { buttonStyle, initialsStyle, monoLabel } from './sceneStyles'

export interface ScenePreviewTarget {
  category: MentionCategory
  name: string
  /** Mention ou puce qui a ouvert l'aperçu : le focus y revient. */
  anchor: HTMLElement
}

const GDD_CATEGORY_NAMES: Record<MentionCategory, string> = {
  characters: 'Personnages',
  locations: 'Lieux',
  items: 'Objets',
  species: 'Espèces',
  communities: 'Communautés',
}

/** Fiche entière d'une catégorie, par son nom au catalogue. */
const FETCH_ENTRY: Record<
  MentionCategory,
  (name: string) => Promise<{ data: Record<string, unknown> }>
> = {
  characters: (name) => contextAPI.getCharacter(name),
  locations: (name) => contextAPI.getLocation(name),
  items: (name) => contextAPI.getItem(name),
  species: (name) => contextAPI.getSpecies(name),
  communities: (name) => contextAPI.getCommunity(name),
}

const LOADING = 'Chargement de la fiche…'
const FAILED = "La fiche n'a pas pu être chargée"

interface FetchedEntry {
  /** Entrée du catalogue demandée : une autre fiche, ou un GDD rechargé, remet en attente. */
  entry: GddCatalogEntry
  /** Fiche entière ; `null` si la lecture a échoué. */
  item: { name: string; data: Record<string, unknown> } | null
  failure: string | null
}

const WIDTH = 340
const MARGIN = 9
const SUMMARY_LENGTH = 420

const linkStyle = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: 'inherit',
  fontSize: '12.5px',
  color: redesignAccent.text,
  cursor: 'pointer',
} as const

export function SceneEntryPreview({
  target,
  onClose,
}: {
  target: ScenePreviewTarget
  onClose: () => void
}) {
  const entry = useSceneCatalogStore((state) =>
    mentionCatalogs(state)[target.category].find(
      (item) => speakerKey(item.name) === speakerKey(target.name),
    ),
  )
  const [fetched, setFetched] = useState<FetchedEntry | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [full, setFull] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0 })
  const cardRef = useRef<HTMLDivElement>(null)

  const closeRef = useRef<HTMLButtonElement>(null)
  const answer = fetched && fetched.entry === entry ? fetched : null
  const item = answer?.item ?? null
  const failure = answer?.failure ?? null

  useEffect(() => {
    if (!entry) return
    let cancelled = false
    FETCH_ENTRY[target.category](entry.name).then(
      ({ data }) => {
        if (!cancelled) setFetched({ entry, item: { name: entry.name, data }, failure: null })
      },
      (error: unknown) => {
        if (!cancelled) setFetched({ entry, item: null, failure: failureMessage(FAILED, error) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [entry, target.category, attempt])

  const retry = () => {
    // Dans la fenêtre, « Réessayer » disparaît pendant l'attente : le focus n'y survivrait pas.
    closeRef.current?.focus()
    setFetched(null)
    setAttempt((count) => count + 1)
  }

  const close = () => {
    onClose()
    if (target.anchor.isConnected) target.anchor.focus()
  }

  // Rejoué à l'arrivée de la fiche : son résumé change la hauteur, donc la place.
  useLayoutEffect(() => {
    const rect = target.anchor.getBoundingClientRect()
    const height = cardRef.current?.offsetHeight ?? 0
    const below = rect.bottom + MARGIN
    setPosition({
      left: Math.max(MARGIN, Math.min(rect.left, window.innerWidth - WIDTH - MARGIN)),
      top:
        below + height <= window.innerHeight
          ? below
          : Math.max(MARGIN, rect.top - height - MARGIN),
    })
  }, [target, fetched])

  useEffect(() => {
    if (full) closeRef.current?.focus()
  }, [full, target])

  // Un seul bouton dans l'aperçu, « Ouvrir la fiche » ou « Réessayer » : celui qui paraît prend le focus.
  useEffect(() => {
    if (!full) cardRef.current?.querySelector('button')?.focus()
  }, [full, target, failure])

  // Un clic ailleurs ferme l'aperçu, sans voler le focus à ce qui est cliqué.
  useEffect(() => {
    if (full) return
    const onPointerDown = (event: Event) => {
      const node = event.target as Node
      if (!cardRef.current?.contains(node) && !target.anchor.contains(node)) onClose()
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [full, target, onClose])

  /** La fenêtre est modale : Tab tourne dans ses commandes. */
  const keepFocusInside = (event: KeyboardEvent<HTMLElement>) => {
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button, a[href]')]
    const at = controls.indexOf(document.activeElement as HTMLElement)
    const edge = event.shiftKey ? 0 : controls.length - 1
    // `at` vaut -1 quand le focus est sur la fenêtre elle-même (clic dans le texte).
    if (at !== -1 && at !== edge) return
    event.preventDefault()
    controls[event.shiftKey ? controls.length - 1 : 0].focus()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // L'aperçu vit en fin de page : sans cela, Tab en sortirait du document sans le fermer.
    // `close` rend le focus à ce qui l'a ouvert, d'où le navigateur poursuit la tabulation.
    if (event.key === 'Tab') {
      if (full) keepFocusInside(event)
      else close()
    }
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    close()
  }

  /** Le focus parti ailleurs ferme l'aperçu, sans être ramené. */
  const onCardBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null
    if (next && !event.currentTarget.contains(next) && !target.anchor.contains(next)) onClose()
  }

  if (!entry) return null
  const values = (item?.data.values ?? {}) as Record<string, unknown>
  const epithet = extractTextFromGddValue(values['Épithète'])
  const occupation = extractTextFromGddValue(values['Occupation'])
  const summary = item && getGddEntitySummary(item.data, SUMMARY_LENGTH)

  if (full) {
    return createPortal(
      <div
        onClick={close}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: layer.enlargedPreview,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: redesignBackdrop.a50,
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Fiche ${entry.name}`}
          tabIndex={-1}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={onKeyDown}
          style={{
            width: 'min(720px, 94vw)',
            height: '82vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            background: redesignSurface.node,
            border: `1px solid ${redesignHairline.strong}`,
            borderRadius: redesignRadius.frame,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: `${redesignSpacing.sm}px ${redesignSpacing.md}px`,
              borderBottom: `1px solid ${redesignHairline.strong}`,
            }}
          >
            <span style={monoLabel}>Fiche du GDD · {GDD_CATEGORY_NAMES[target.category]}</span>
            <button ref={closeRef} type="button" onClick={close} style={buttonStyle}>
              Fermer
            </button>
          </div>
          {item ? (
            <ContextDetail item={item} />
          ) : (
            <div style={{ padding: redesignSpacing.md, fontSize: '13px', color: redesignText.body }}>
              {failure ? (
                <RetryNotice message={failure} onRetry={retry} />
              ) : (
                <p role="status" style={{ margin: 0 }}>
                  {LOADING}
                </p>
              )}
            </div>
          )}
        </div>
      </div>,
      document.body,
    )
  }

  return createPortal(
    <div
      ref={cardRef}
      role="dialog"
      aria-label={`Aperçu de la fiche ${entry.name}`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onBlur={onCardBlur}
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        zIndex: layer.fieldMenu,
        width: WIDTH,
        maxWidth: `calc(100vw - ${MARGIN * 2}px)`,
        maxHeight: '70vh',
        overflowY: 'auto',
        boxSizing: 'border-box',
        background: redesignSurface.node,
        color: redesignText.body,
        border: `1px solid ${redesignHairline.strong}`,
        borderRadius: redesignRadius.node,
        boxShadow: `0 18px 44px ${redesignShadow.a50}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '14px 14px 9px' }}>
        <span aria-hidden="true" style={{ ...initialsStyle, width: 32, height: 32, fontSize: '11px' }}>
          {entityInitials(entry.name)}
        </span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
          <span style={{ fontSize: '15px', fontWeight: 500, color: redesignText.strong }}>
            {entry.name}
            {epithet ? (
              <span
                style={{
                  fontWeight: 400,
                  fontSize: '12.5px',
                  fontStyle: 'italic',
                  color: redesignText.secondary,
                }}
              >
                {' '}
                — {epithet}
              </span>
            ) : null}
          </span>
          <span style={{ ...monoLabel, color: redesignText.muted, whiteSpace: 'normal' }}>
            {GDD_CATEGORY_NAMES[target.category]}
            {occupation ? ` · ${occupation}` : ''}
          </span>
        </div>
      </div>
      {failure ? (
        <RetryNotice message={failure} onRetry={retry} style={{ padding: '0 14px 14px' }} />
      ) : (
        <>
          <p
            role={item ? undefined : 'status'}
            style={{ margin: 0, padding: '0 14px 14px', fontSize: '13px', lineHeight: 1.55 }}
          >
            {item ? summary || 'Cette fiche n’a pas de résumé.' : LOADING}
          </p>
          <div style={{ padding: '9px 14px', borderTop: `1px solid ${redesignHairline.strong}` }}>
            <button type="button" onClick={() => setFull(true)} style={linkStyle}>
              Ouvrir la fiche ↗
            </button>
          </div>
        </>
      )}
    </div>,
    document.body,
  )
}
