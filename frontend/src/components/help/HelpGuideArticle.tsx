/** Un guide en lecture (board `Aide`, état `guide`) : intro, sections numérotées, et leur sommaire. */
import { useMemo, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import type { HelpGuide } from '../../api/help'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { effectiveTheme, useAppearanceStore } from '../../store/appearanceStore'
import { redesignAccent, redesignFont, redesignHairline, redesignRadius, redesignText } from '../../theme/redesignTokens'
import { helpHref, type HelpLinkState } from '../../utils/helpRoute'
import { AppPageTitle } from '../layout/AppPageShell'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'
import { helpImage } from './helpImages'
import { parseHelpInline, parseHelpText, type HelpBlock, type HelpLinkTarget } from './helpModel'
import { HELP_INTRO_SECTION_ID, summarySections } from './helpSearch'

export type HelpTargetExists = (guideId: string, sectionId: string | null) => boolean

interface ReadingContext {
  guideId: string
  linkState: HelpLinkState
  exists: HelpTargetExists
}

function Inline({ text, reading }: { text: string; reading: ReadingContext }) {
  const target = (link: HelpLinkTarget) => {
    const guideId = link.guideId ?? reading.guideId
    return reading.exists(guideId, link.sectionId) ? helpHref(guideId, link.sectionId) : null
  }
  return (
    <>
      {parseHelpInline(text).map((part, i) => {
        if (part.strong) {
          return (
            <strong key={i} style={{ fontWeight: 600, color: redesignText.strong }}>
              {part.text}
            </strong>
          )
        }
        if (part.code) {
          return (
            <code key={i} style={{ fontFamily: redesignFont.mono, fontSize: '12.5px' }}>
              {part.text}
            </code>
          )
        }
        if (part.direction) return <em key={i} style={{ color: redesignText.secondary }}>{part.text}</em>
        const href = part.link ? target(part.link) : null
        if (!href) return <span key={i}>{part.text}</span>
        return (
          <Link
            key={i}
            to={href}
            state={reading.linkState}
            style={{ color: redesignAccent.text, textDecoration: 'underline', textUnderlineOffset: '3px' }}
          >
            {part.text}
          </Link>
        )
      })}
    </>
  )
}

function HelpFigure({ block, reading }: { block: Extract<HelpBlock, { kind: 'image' }>; reading: ReadingContext }) {
  const appearance = useAppearanceStore((s) => s.appearance)
  const systemDark = useAppearanceStore((s) => s.systemDark)
  const image = helpImage(block.name)
  if (!image) return block.alt ? <p style={textStyle}>{block.alt}</p> : null
  return (
    <figure style={{ margin: '14px 0' }}>
      <img
        src={image.src[effectiveTheme({ appearance, systemDark })]}
        alt={block.alt}
        width={image.width}
        height={image.height}
        loading="lazy"
        style={{
          display: 'block',
          maxWidth: '100%',
          height: 'auto',
          boxSizing: 'border-box',
          border: `1px solid ${redesignHairline.strong}`,
          borderRadius: 8,
        }}
      />
      {block.caption && (
        <figcaption style={{ paddingTop: 7, fontSize: '12.5px', color: redesignText.secondary }}>
          <Inline text={block.caption} reading={reading} />
        </figcaption>
      )}
    </figure>
  )
}

const textStyle: CSSProperties = { margin: '0 0 9px', fontSize: '14.5px', lineHeight: 1.6, color: redesignText.body, overflowWrap: 'break-word' }
const cellStyle: CSSProperties = { padding: '7px 20px 7px 0', borderBottom: settingsHairline, textAlign: 'left', verticalAlign: 'baseline' }

function Block({ block, reading }: { block: HelpBlock; reading: ReadingContext }) {
  if (block.kind === 'image') return <HelpFigure block={block} reading={reading} />
  if (block.kind === 'table') {
    return (
      <div style={{ overflowX: 'auto', margin: '0 0 14px' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '14px', lineHeight: 1.5, color: redesignText.body }}>
          <thead>
            <tr>
              {block.head.map((cell, i) => (
                <th key={i} scope="col" style={{ ...cellStyle, fontWeight: 500, fontSize: '12.5px', color: redesignText.secondary }}>
                  <Inline text={cell} reading={reading} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} style={cellStyle}>
                    <Inline text={cell} reading={reading} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  if (block.kind === 'list') {
    const List = block.ordered ? 'ol' : 'ul'
    return (
      <List style={{ ...textStyle, paddingLeft: 20 }}>
        {block.items.map((item, i) => (
          <li key={i} style={{ marginBottom: 3 }}>
            <Inline text={item} reading={reading} />
          </li>
        ))}
      </List>
    )
  }
  return (
    <p style={textStyle}>
      <Inline text={block.text} reading={reading} />
    </p>
  )
}

export function HelpGuideArticle({
  guide,
  anchor,
  compact,
  linkState,
  exists,
}: {
  guide: HelpGuide
  /** Section visée par l'adresse : marquée. */
  anchor: string
  compact: boolean
  linkState: HelpLinkState
  exists: HelpTargetExists
}) {
  const sections = useMemo(() => guide.sections.map((s) => ({ ...s, blocks: parseHelpText(s.text) })), [guide])
  const reading: ReadingContext = { guideId: guide.id, linkState, exists }
  let number = 0
  return (
    <article data-testid="help-guide" data-guide={guide.id} style={{ maxWidth: 720, minWidth: 0 }}>
      <AppPageTitle compact={compact}>{guide.title}</AppPageTitle>
      {sections.map((section) => {
        const intro = section.id === HELP_INTRO_SECTION_ID
        const target = section.id === anchor
        if (!intro) number += 1
        return (
          <section
            key={section.id}
            id={section.id}
            tabIndex={-1}
            aria-labelledby={intro ? undefined : `${section.id}-titre`}
            data-testid={`help-section-${section.id}`}
            aria-current={target ? 'location' : undefined}
            style={{
              scrollMarginTop: 14,
              outline: 'none',
              padding: intro ? '11px 0' : '14px 0 9px',
              borderTop: intro ? 'none' : settingsHairline,
              boxShadow: target && !intro ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
              paddingLeft: target && !intro ? 14 : 0,
            }}
          >
            {!intro && (
              <h2 id={`${section.id}-titre`} style={{ margin: '0 0 9px', fontSize: '17px', fontWeight: 500, color: redesignText.strong }}>
                <span
                  aria-hidden="true"
                  style={{ fontFamily: redesignFont.mono, fontSize: '13px', fontWeight: 400, color: redesignAccent.text, marginRight: 9 }}
                >
                  {number}
                </span>
                {section.title}
              </h2>
            )}
            {section.blocks.map((block, i) => (
              <Block key={i} block={block} reading={reading} />
            ))}
          </section>
        )
      })}
    </article>
  )
}

export type HelpSummaryLayout = 'rail' | 'list'

/** « Dans ce guide » : rail à droite de l'article, ou liste dépliée au-dessus. */
export function HelpSummary({
  guide,
  readingId,
  layout,
  touch,
  linkState,
  onPick,
}: {
  guide: HelpGuide
  /** Section en cours de lecture. */
  readingId: string | null
  layout: HelpSummaryLayout
  touch: boolean
  linkState: HelpLinkState
  onPick: (sectionId: string) => void
}) {
  const rail = layout === 'rail'
  const pad = touch ? 16 : 14
  return (
    <nav aria-label="Dans ce guide" data-testid="help-summary">
      {rail && <span style={{ ...settingsMonoLabel, display: 'block', padding: '0 0 9px 14px' }}>DANS CE GUIDE</span>}
      {summarySections(guide).map((section, index) => {
        const current = section.id === readingId
        return (
          <Link
            key={section.id}
            to={helpHref(guide.id, section.id)}
            state={linkState}
            onClick={() => onPick(section.id)}
            aria-current={current ? 'location' : undefined}
            data-testid={`help-summary-${section.id}`}
            style={{
              display: 'grid',
              gridTemplateColumns: rail ? '18px 1fr' : '24px 1fr',
              alignItems: rail ? 'baseline' : 'center',
              minHeight: touch ? TOUCH_TARGET_MIN_PX : 24,
              boxSizing: 'border-box',
              padding: rail ? '6px 0 6px 14px' : `6px ${pad}px`,
              borderLeft: rail ? `2px solid ${current ? redesignAccent.base : redesignHairline.standard}` : 'none',
              borderRadius: rail ? 0 : redesignRadius.control,
              fontSize: touch ? '14px' : '13px',
              lineHeight: 1.4,
              color: current ? redesignText.strong : redesignText.secondary,
              textDecoration: 'none',
            }}
          >
            <span aria-hidden="true" style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.label }}>
              {index + 1}
            </span>
            <span>{section.title}</span>
          </Link>
        )
      })}
    </nav>
  )
}
