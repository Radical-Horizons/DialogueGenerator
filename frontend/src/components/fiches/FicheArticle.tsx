/**
 * Fiche en lecture seule (board `Fiches`, colonne centrale) : état Notion, synchro, faits,
 * « UTILISÉE DANS », sections bornées à 520 px et historique local replié.
 * Story 20.20 lot B : portrait de 96 px en tête quand la fiche a une image (Ambiance Pleine) ;
 * « Image… » (et « Retirer l'image » pour un dépôt manuel connu de l'index) pour un écrivain,
 * quelle que soit l'ambiance.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import type { GddFicheDetail, GddFicheSummary } from '../../types/gddFiches'
import { GddEntityHistoryViewer } from '../context/GddEntityHistoryViewer'
import { buildSceneHref } from '../scene/shell/sceneRoute'
import {
  formatNotionDate,
  formatSyncedAt,
  notionStateLabel,
  notionStateTone,
  parseSectionText,
  replyCountLabel,
  splitDigits,
} from './gddFichesModel'
import { fichesHairline, fichesMonoLabel, notionToneColor } from './fichesStyles'
import { GddPortrait } from '../shared/GddPortrait'
import { GddImageButton } from '../shared/GddImageButton'
import { useAmbianceLevel } from '../../hooks/useSceneAmbiance'

export const SECTIONS_MAX_HEIGHT_PX = 520
export const NO_USES_TEXT =
  "Aucune scène ne l'utilise encore. Les scènes qui lient cette fiche s'afficheront ici."

export interface FicheArticleProps {
  /** Résumé de la liste : affiché tout de suite, le détail complète. */
  summary: GddFicheSummary
  detail: GddFicheDetail | null
  detailError: boolean
  categoryKey: string
  singular: string
  /** Absent pour l'invité : pas de « Synchroniser ». */
  onSync?: () => void
  syncing: boolean
  syncError: string | null
  /** Sous 1024 px : la ligne de synchro passe à la ligne au lieu d'être coupée. */
  compact?: boolean
  /** Écrivain (jamais l'invité) : déposer ou retirer l'image de la fiche. */
  canEditImage?: boolean
}

function Digits({ text, monoSize }: { text: string; monoSize: string }) {
  return (
    <>
      {splitDigits(text).map((segment, index) =>
        segment.mono ? (
          <span key={index} style={{ fontFamily: redesignFont.mono, fontSize: monoSize }}>
            {segment.text}
          </span>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  )
}

const sectionTitleStyle: CSSProperties = {
  ...fichesMonoLabel,
  margin: '0 0 9px',
  fontWeight: 400,
  textTransform: 'uppercase',
}

export function FicheArticle({
  summary,
  detail,
  detailError,
  categoryKey,
  singular,
  onSync,
  syncing,
  syncError,
  compact = false,
  canEditImage = false,
}: FicheArticleProps) {
  const fiche = detail ?? summary
  const imagesShown = useAmbianceLevel().level === 'pleine'
  const sections = detail?.sections ?? []
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)
  const sectionsRef = useRef<HTMLDivElement>(null)

  // Largeur, passage en compact et chargement tardif des polices changent la hauteur du texte.
  useLayoutEffect(() => {
    const el = sectionsRef.current
    if (!el) {
      setOverflowing(false)
      return
    }
    const measure = () => setOverflowing(el.scrollHeight > SECTIONS_MAX_HEIGHT_PX)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    for (const child of Array.from(el.children)) observer.observe(child)
    return () => observer.disconnect()
  }, [detail])

  const clipped = overflowing && !expanded
  const tone = notionStateTone(fiche.notion_state)
  const syncedAt = formatSyncedAt(fiche.synced_at)
  const modifiedAt = formatNotionDate(fiche.notion_modified_at)
  const uses = fiche.uses

  return (
    <article
      data-testid="fiche-article"
      style={{ maxWidth: 620, margin: '0 auto', padding: '34px 0 60px' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
        <span style={fichesMonoLabel}>
          {singular.toUpperCase()}
          {fiche.type ? ` · ${fiche.type.toUpperCase()}` : ''}
        </span>
        <span
          data-testid="fiche-notion-state"
          style={{
            height: 22,
            boxSizing: 'border-box',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            padding: '0 9px',
            borderRadius: redesignRadius.chip,
            border: `1px solid ${redesignHairline.chip}`,
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.06em',
            color: redesignText.secondary,
          }}
        >
          <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: 99, background: notionToneColor(tone) }} />
          NOTION · {notionStateLabel(fiche.notion_state)}
        </span>
      </div>
      {imagesShown ? (
        <GddPortrait
          entryId={fiche.id}
          size={96}
          alt={fiche.name}
          fallback={null}
          testId="fiche-portrait"
          style={{ marginTop: 20, boxShadow: `0 0 0 1px ${redesignHairline.chip}` }}
        />
      ) : null}
      <h1
        style={{
          margin: '14px 0 0',
          fontFamily: redesignFont.serif,
          fontWeight: 400,
          fontSize: '46px',
          lineHeight: 1.05,
          color: redesignText.strong,
          overflowWrap: 'anywhere',
        }}
      >
        {fiche.name}
      </h1>
      {canEditImage ? (
        <div data-testid="fiche-image-actions" style={{ marginTop: 9 }}>
          <GddImageButton entryId={fiche.id} name={fiche.name} allowRemove />
        </div>
      ) : null}
      {fiche.epithet && (
        <p
          style={{
            margin: '9px 0 0',
            fontFamily: redesignFont.serif,
            fontStyle: 'italic',
            fontSize: '21px',
            lineHeight: 1.3,
            color: redesignText.secondary,
          }}
        >
          {fiche.epithet}
        </p>
      )}
      {detail?.aliases && (
        <p style={{ margin: '9px 0 0', fontSize: '13px', lineHeight: 1.55, color: redesignText.muted }}>
          Aussi appelé {detail.aliases}.
        </p>
      )}

      <div
        style={{
          marginTop: 20,
          minHeight: 36,
          padding: compact ? '5px 0' : 0,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          borderTop: fichesHairline,
          borderBottom: fichesHairline,
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.05em',
          color: redesignText.muted,
        }}
      >
        <span
          data-testid="fiche-sync-line"
          style={{ display: compact ? 'block' : 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 7, minWidth: 0, flex: 1, lineHeight: 1.6 }}
        >
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: 6,
              height: 6,
              flex: 'none',
              marginRight: compact ? 7 : 0,
              verticalAlign: 'middle',
              borderRadius: 99,
              background: syncing ? redesignAccent.base : notionToneColor(fiche.synced_at ? 'ok' : 'neutral'),
            }}
          />
          {syncing ? (
            <span role="status">SYNCHRONISATION…</span>
          ) : (
            <>
              <span style={{ whiteSpace: compact ? 'normal' : 'nowrap' }}>
                NOTION · {syncedAt ? `SYNCHRONISÉE LE ${syncedAt}` : 'JAMAIS SYNCHRONISÉE'}
              </span>
              {compact && modifiedAt ? ' ' : null}
              {modifiedAt && (
                <span
                  title={`Modifiée dans Notion le ${modifiedAt}`}
                  style={{ whiteSpace: compact ? 'normal' : 'nowrap' }}
                >
                  · MODIFIÉE DANS NOTION LE {modifiedAt}
                </span>
              )}
            </>
          )}
        </span>
        {onSync && (
          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            aria-busy={syncing || undefined}
            style={{
              height: 24,
              flex: 'none',
              padding: '0 9px',
              borderRadius: redesignRadius.control,
              border: `1px solid ${redesignControl.border}`,
              background: 'transparent',
              color: redesignText.body,
              fontFamily: redesignFont.sans,
              fontSize: '12px',
              letterSpacing: 0,
              cursor: syncing ? 'progress' : 'pointer',
            }}
          >
            Synchroniser
          </button>
        )}
      </div>
      {syncError && (
        <p role="alert" style={{ margin: '9px 0 0', fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>
          {syncError}
        </p>
      )}

      {detail && detail.facts.length > 0 && (
        <dl
          style={{
            margin: '20px 0 0',
            display: 'grid',
            gridTemplateColumns: '128px minmax(0, 1fr)',
            gap: '9px 14px',
            fontSize: '13.5px',
            lineHeight: 1.45,
          }}
        >
          {detail.facts.map((fact) => (
            <div key={fact.label} style={{ display: 'contents' }}>
              <dt style={{ ...fichesMonoLabel, letterSpacing: '0.1em', lineHeight: '20px' }}>{fact.label}</dt>
              <dd style={{ margin: 0, color: redesignText.body, overflowWrap: 'anywhere' }}>
                <Digits text={fact.value} monoSize="12.5px" />
              </dd>
            </div>
          ))}
        </dl>
      )}

      <section aria-label="Utilisée dans" style={{ marginTop: 34 }}>
        <h2 style={sectionTitleStyle}>UTILISÉE DANS — {uses.length}</h2>
        {uses.length > 0 ? (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: fichesHairline }}>
            {uses.map((use) => (
              <li key={use.scene_id} style={{ borderBottom: fichesHairline }}>
                <Link
                  to={buildSceneHref(use.scene_id)}
                  data-testid="fiche-use-link"
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 14,
                    padding: '11px 9px',
                    margin: '0 -9px',
                    textDecoration: 'none',
                    color: 'inherit',
                    borderRadius: redesignRadius.control,
                  }}
                >
                  <span
                    style={{
                      fontFamily: redesignFont.serif,
                      fontSize: '18px',
                      color: redesignText.strong,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      minWidth: 0,
                    }}
                  >
                    {use.title}
                  </span>
                  <span style={{ flex: 1 }} />
                  <span
                    style={{
                      flex: 'none',
                      fontFamily: redesignFont.mono,
                      fontSize: '10px',
                      letterSpacing: '0.06em',
                      color: redesignText.muted,
                    }}
                  >
                    {use.role} · {replyCountLabel(use.reply_count)}
                  </span>
                  <span aria-hidden="true" style={{ flex: 'none', color: redesignText.secondary }}>
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p
            style={{
              margin: 0,
              padding: '11px 0',
              borderTop: fichesHairline,
              borderBottom: fichesHairline,
              fontSize: '13px',
              lineHeight: 1.55,
              color: redesignText.secondary,
            }}
          >
            {NO_USES_TEXT}
          </p>
        )}
      </section>

      {detailError && (
        <p role="alert" style={{ marginTop: 34, fontSize: '13px', color: redesignText.secondary }}>
          Le contenu de la fiche n'a pas pu être lu.
        </p>
      )}
      {!detail && !detailError && (
        <p style={{ marginTop: 34, fontSize: '13px', color: redesignText.secondary }}>Lecture de la fiche…</p>
      )}
      {detail && sections.length === 0 && (
        <p style={{ marginTop: 34, fontSize: '13px', lineHeight: 1.55, color: redesignText.secondary }}>
          Cette fiche n'a pas encore de contenu. Les sections de la fiche Notion s'afficheront ici.
        </p>
      )}
      {sections.length > 0 && (
        <div
          ref={sectionsRef}
          data-testid="fiche-sections"
          style={{
            position: 'relative',
            marginTop: 34,
            maxHeight: clipped ? SECTIONS_MAX_HEIGHT_PX : 'none',
            overflow: 'hidden',
          }}
        >
          {sections.map((section, index) => {
            const block = parseSectionText(section.text)
            return (
              <section key={`${section.title}-${index}`} style={{ marginBottom: 34 }}>
                <h2 style={sectionTitleStyle}>{section.title.toUpperCase()}</h2>
                {block.kind === 'quotes' ? (
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 9 }}>
                    {block.quotes.map((quote, i) => (
                      <li
                        key={i}
                        style={{ fontFamily: redesignFont.serif, fontSize: '19px', lineHeight: 1.45, color: redesignText.dialogue }}
                      >
                        « {quote} »
                      </li>
                    ))}
                  </ul>
                ) : (
                  block.paragraphs.map((paragraph, i) => (
                    <p
                      key={i}
                      style={{
                        margin: i === 0 ? 0 : '9px 0 0',
                        maxWidth: 600,
                        fontSize: '16px',
                        lineHeight: 1.65,
                        color: redesignText.body,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      <Digits text={paragraph} monoSize="14px" />
                    </p>
                  ))
                )}
              </section>
            )
          })}
          {clipped && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: 90,
                background: `linear-gradient(to bottom, ${redesignSurface.baseClear}, ${redesignSurface.base})`,
              }}
            />
          )}
        </div>
      )}
      {clipped && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          style={{
            height: 30,
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            padding: '0 12px',
            borderRadius: redesignRadius.control,
            border: `1px solid ${redesignControl.border}`,
            background: 'transparent',
            color: redesignText.body,
            fontFamily: 'inherit',
            fontSize: '12.5px',
            cursor: 'pointer',
          }}
        >
          Lire la fiche entière
          <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.05em', color: redesignText.label }}>
            {sections.length} {sections.length === 1 ? 'SECTION' : 'SECTIONS'}
          </span>
        </button>
      )}

      {detail && (
        <GddEntityHistoryViewer
          key={`${fiche.id}:${fiche.synced_at ?? ''}`}
          categoryStem={categoryKey}
          entityName={detail.name}
        />
      )}
    </article>
  )
}
