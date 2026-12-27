import { useLayoutEffect, useRef, useState } from 'react'
import { redesignControl, redesignFont, redesignRadius, redesignSurface, redesignText } from '../../theme/redesignTokens'
import type { GddFicheDetail } from '../../types/gddFiches'
import { FicheDigits } from './FicheDigits'
import { fichesSectionTitle } from './fichesStyles'
import { parseSectionText } from './gddFichesModel'

const SECTIONS_MAX_HEIGHT_PX = 520

/** Sections de la fiche Notion : au-delà de 520 px, un fondu et « Lire la fiche entière ». */
export function FicheSections({ sections }: { sections: GddFicheDetail['sections'] }) {
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)
  const sectionsRef = useRef<HTMLDivElement>(null)

  // Largeur, passage en compact et chargement tardif des polices changent la hauteur du texte.
  useLayoutEffect(() => {
    const el = sectionsRef.current
    if (!el) return
    const measure = () => setOverflowing(el.scrollHeight > SECTIONS_MAX_HEIGHT_PX)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    for (const child of Array.from(el.children)) observer.observe(child)
    return () => observer.disconnect()
  }, [sections])

  const clipped = overflowing && !expanded

  return (
    <>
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
              <h2 style={fichesSectionTitle}>{section.title.toUpperCase()}</h2>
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
                    <FicheDigits text={paragraph} monoSize="14px" />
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
    </>
  )
}
