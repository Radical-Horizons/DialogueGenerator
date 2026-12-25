/**
 * Composant pour afficher le prompt structuré avec sections dépliables.
 */
import { useState, useMemo } from 'react'
import { parsePromptSections, parsePromptFromJson, type PromptSection } from '../../utils/promptSections'
import { renderMarkdown } from '../../utils/markdownRenderer'
import { prettifyJsonInText } from '../../utils/jsonPrettifier'
import { theme } from '../../theme'
import {
  redesignDisclosureArrow,
  redesignFont,
  redesignHairline,
  redesignText,
} from '../../theme/redesignTokens'
import type { PromptStructure } from '../../types/prompt'

/**
 * Nettoie le titre pour l'affichage en retirant les préfixes "SECTION X".
 * Ne modifie pas le titre original, uniquement utilisé pour l'affichage.
 */
function cleanSectionTitle(title: string): string {
  // Retirer les préfixes "SECTION X." ou "SECTION XA." etc.
  return title.replace(/^SECTION \d+[A-Z]?\.\s*/i, '').trim()
}

export interface StructuredPromptViewProps {
  /** Le prompt complet à afficher (texte brut, fallback si structuredPrompt absent) */
  prompt: string
  /** Structure JSON du prompt (prioritaire si disponible) */
  structuredPrompt?: PromptStructure | null
}

/**
 * Composant accordéon pour une section du prompt (récursif pour supporter l'imbrication).
 */
function AccordionSection({
  section,
  level,
  sectionKey,
  expandedKeys,
  onToggleKey,
}: {
  section: PromptSection
  level: number
  sectionKey: string
  expandedKeys: ReadonlySet<string>
  onToggleKey: (key: string) => void
}) {
  const isExpanded = expandedKeys.has(sectionKey)

  // Détecter si le contenu est principalement du JSON
  const isMainlyJson = useMemo(() => {
    try {
      JSON.parse(section.content.trim())
      return true
    } catch {
      return false
    }
  }, [section.content])
  
  // Prettifier le JSON si présent
  const processedContent = useMemo(() => {
    // Si le contenu est entièrement du JSON, formater directement
    if (isMainlyJson) {
      try {
        const parsed = JSON.parse(section.content.trim())
        return JSON.stringify(parsed, null, 2)
      } catch {
        // En cas d'erreur, retourner le contenu original
        return section.content
      }
    }
    // Sinon, utiliser prettifyJsonInText pour les blocs JSON dans le texte
    if (section.hasJson) {
      return prettifyJsonInText(section.content)
    }
    return section.content
  }, [section.content, section.hasJson, isMainlyJson])
  
  const hasChildren = section.children && section.children.length > 0
  const hasContent = section.content.trim().length > 0
  
  return (
    <div
      style={{
        borderBottom: `1px solid ${redesignHairline.standard}`,
        marginLeft: level > 0 ? `${level * 0.75}rem` : '0',
        overflow: 'hidden',
        backgroundColor: 'transparent',
      }}
    >
      <button
        type="button"
        onClick={() => onToggleKey(sectionKey)}
        style={{
          width: '100%',
          padding: '10px 0',
          backgroundColor: 'transparent',
          border: 'none',
          color: redesignText.row,
          textAlign: 'left',
          cursor: 'pointer',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: '10px',
          fontSize: '12.5px',
          transition: 'color var(--dg-motion-fast, 100ms)',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.color = theme.text.primary
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.color = redesignText.row
        }}
      >
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            minWidth: 0,
            flex: 1,
          }}
        >
          {cleanSectionTitle(section.title)}
        </span>
        {section.tokenCount !== undefined && (
          <span
            style={{
              fontFamily: redesignFont.mono,
              fontSize: '11px',
              color: redesignText.muted,
              flexShrink: 0,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {section.tokenCount.toLocaleString('fr-FR')}
          </span>
        )}
        <span
          aria-hidden
          style={{
            fontSize: redesignDisclosureArrow.small,
            lineHeight: 1,
            color: redesignText.label,
            flexShrink: 0,
            display: 'inline-block',
          }}
        >
          {isExpanded ? '▴' : '▾'}
        </span>
      </button>

      {isExpanded && (
        <div
          style={{
            padding: '0.5rem 0 0.9rem',
            backgroundColor: 'transparent',
            color: theme.text.primary,
            fontSize: '0.85rem',
            lineHeight: '1.7',
          }}
        >
          {/* Afficher le contenu (remainingContent) AVANT les enfants pour respecter l'ordre du prompt */}
          {hasContent && (
            <div 
              style={{ 
                marginBottom: hasChildren ? '1.25rem' : '0',
                wordWrap: 'break-word',
                overflowWrap: 'break-word',
              }}
            >
              {isMainlyJson ? (
                <pre
                  style={{
                    margin: 0,
                    padding: '0.75rem',
                    backgroundColor: theme.background.elevated,
                    borderRadius: '4px',
                    overflow: 'auto',
                    fontFamily: 'monospace',
                    fontSize: '0.85rem',
                    color: theme.text.primary,
                    whiteSpace: 'pre-wrap',
                    wordWrap: 'break-word',
                    lineHeight: '1.6',
                  }}
                >
                  {processedContent}
                </pre>
              ) : (
                <div 
                  style={{ 
                    whiteSpace: 'pre-wrap', 
                    wordWrap: 'break-word',
                    overflowWrap: 'break-word',
                    lineHeight: '1.7',
                  }}
                >
                  {renderMarkdown(processedContent)}
                </div>
              )}
            </div>
          )}
          
          {/* Afficher les enfants comme accordéons imbriqués après le contenu */}
          {hasChildren && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {section.children!.map((child, index) => (
                <AccordionSection
                  key={`${child.title}-${index}`}
                  section={child}
                  level={level + 1}
                  sectionKey={`${sectionKey}-${index}`}
                  expandedKeys={expandedKeys}
                  onToggleKey={onToggleKey}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function StructuredPromptView({ prompt, structuredPrompt }: StructuredPromptViewProps) {
  const sections = useMemo(() => {
    // Priorité au JSON structuré si disponible
    if (structuredPrompt) {
      return parsePromptFromJson(structuredPrompt)
    }
    // Fallback sur parsing texte
    return parsePromptSections(prompt)
  }, [prompt, structuredPrompt])
  
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(new Set())

  /** Refermer une section referme aussi ses sous-sections (`0-1` sous `0`). */
  const toggleKey = (key: string) => {
    setExpandedKeys((prev) =>
      prev.has(key)
        ? new Set([...prev].filter((k) => k !== key && !k.startsWith(`${key}-`)))
        : new Set(prev).add(key),
    )
  }
  
  if (sections.length === 0) {
    return (
      <div
        style={{
          padding: '2rem',
          textAlign: 'center',
          color: theme.text.secondary,
        }}
      >
        Aucune section trouvée dans le prompt.
      </div>
    )
  }
  
  return (
    <div style={{ padding: '0.5rem 0' }}>
      {sections.map((section, index) => (
        <AccordionSection
          key={`${section.title}-${index}`}
          section={section}
          level={0}
          sectionKey={`${index}`}
          expandedKeys={expandedKeys}
          onToggleKey={toggleKey}
        />
      ))}
    </div>
  )
}


