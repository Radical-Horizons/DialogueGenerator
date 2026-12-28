/**
 * Options côte à côte (écran 2b, vue « côte à côte »).
 *
 * Une colonne par option, une rangée par critère : réplique, didascalie, réponses,
 * flags, fiches citées, longueur. Comparer, c'est lire en travers une même rangée —
 * d'où la grille alignée plutôt que N cartes posées côte à côte. La colonne retenue
 * porte le filet accent et le seul bouton plein (« Garder ») ; les autres se retiennent.
 *
 * Maquette : artifact « Points ouverts — comparaison et tiroir », planche A.
 */
import type { CSSProperties, ReactNode } from 'react'
import { theme } from '../../theme'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignText,
} from '../../theme/redesignTokens'
import {
  OPTIONS_COLUMNS_LABEL_WIDTH_PX,
  OPTIONS_COLUMN_MIN_WIDTH_PX,
} from '../../theme/responsiveChrome'
import { formatOptionMeta, type OptionDiagnostics } from '../../utils/generationOptionDiagnostics'
import { DialogueLineText } from '../shared/DialogueLineText'
import { InactiveAction } from '../shared/InactiveAction'

export interface GenerationOptionsColumnsProps {
  /** Une colonne par option, dans l'ordre. */
  diagnostics: OptionDiagnostics[]
  /** Option retenue : celle qui porte « Garder ». */
  retainedIndex: number
  /** Pourquoi « Variante » est inactive ; `null` : elle peut partir. */
  variantReason: string | null
  onRetain: (index: number) => void
  onKeep: (index: number) => void
  onEdit: (index: number) => void
  onVariant: () => void
}

const rowLabelStyle: CSSProperties = {
  padding: '11px 0',
  borderTop: `1px solid ${redesignHairline.standard}`,
  fontFamily: redesignFont.mono,
  fontSize: '9.5px',
  letterSpacing: '0.1em',
  color: redesignText.label,
}

const buttonBox: CSSProperties = {
  height: 30,
  padding: '0 12px',
  borderRadius: redesignRadius.control,
  fontSize: '12.5px',
  whiteSpace: 'nowrap',
  flexShrink: 0,
}

const ghostButtonStyle: CSSProperties = {
  ...buttonBox,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
  cursor: 'pointer',
}

export function GenerationOptionsColumns({
  diagnostics,
  retainedIndex,
  variantReason,
  onRetain,
  onKeep,
  onEdit,
  onVariant,
}: GenerationOptionsColumnsProps) {
  const cellStyle = (index: number): CSSProperties => {
    const retained = index === retainedIndex
    return {
      padding: '11px 12px',
      minWidth: 0,
      // Tags de test et flags sont des mots mono sans espace (« INTELLIGENCE+CONNAISSANCES… ») :
      // sans coupure forcée, ils débordaient sur la colonne voisine.
      overflowWrap: 'anywhere',
      borderTop: `1px solid ${redesignHairline.standard}`,
      borderLeft: `1px solid ${redesignHairline.standard}`,
      background: retained ? redesignAccent.selectedBgStrong : 'transparent',
      boxShadow: retained ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
    }
  }

  /** Une rangée : son libellé, puis une cellule par option. */
  const row = (key: string, label: string, render: (diag: OptionDiagnostics) => ReactNode) => [
    <span key={`${key}-label`} style={rowLabelStyle}>
      {label}
    </span>,
    ...diagnostics.map((diag, index) => (
      <div key={`${key}-${index}`} data-testid={`options-cell-${key}-${index}`} style={cellStyle(index)}>
        {render(diag)}
      </div>
    )),
  ]

  return (
    <div data-testid="options-columns" style={{ overflowX: 'auto', minWidth: 0 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `${OPTIONS_COLUMNS_LABEL_WIDTH_PX}px repeat(${diagnostics.length}, minmax(${OPTIONS_COLUMN_MIN_WIDTH_PX}px, 1fr))`,
          alignItems: 'stretch',
          borderBottom: `1px solid ${redesignHairline.standard}`,
        }}
      >
        <span style={{ ...rowLabelStyle, borderTopColor: redesignHairline.strong }} />
        {diagnostics.map((diag, index) => {
          const retained = index === retainedIndex
          return (
            <div
              key={`head-${index}`}
              data-testid={`options-column-head-${index}`}
              data-retained={retained ? 'true' : 'false'}
              style={{
                ...cellStyle(index),
                borderTopColor: redesignHairline.strong,
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 9 }}>
                <span
                  style={{
                    fontFamily: redesignFont.mono,
                    fontSize: '11px',
                    color: retained ? redesignAccent.text : redesignText.label,
                  }}
                >
                  OPTION {index + 1}
                </span>
                <span
                  style={{
                    fontFamily: redesignFont.mono,
                    fontSize: '9.5px',
                    letterSpacing: '0.08em',
                    color: retained ? redesignAccent.text : theme.state.accepted.border,
                  }}
                >
                  {retained ? 'RETENUE' : 'PRÊTE'}
                </span>
              </span>
              <span style={{ fontSize: '12px', color: redesignText.muted }}>{formatOptionMeta(diag)}</span>
            </div>
          )
        })}

        {row('line', 'RÉPLIQUE', (diag) => (
          <span style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {diag.speaker && (
              <span
                style={{
                  fontFamily: redesignFont.mono,
                  fontSize: '9.5px',
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: redesignText.label,
                }}
              >
                {diag.speaker}
              </span>
            )}
            <span style={{ fontFamily: redesignFont.serif, fontSize: '14.5px', lineHeight: 1.5, color: redesignText.dialogue }}>
              {diag.line ? <DialogueLineText text={diag.line} /> : '—'}
            </span>
          </span>
        ))}

        {row('direction', 'DIDASCALIE', (diag) => (
          <span
            style={{
              fontSize: '12.5px',
              lineHeight: 1.55,
              color: diag.stageDirection ? redesignText.secondary : redesignText.label,
            }}
          >
            {diag.stageDirection ?? 'Aucune didascalie.'}
          </span>
        ))}

        {row('choices', 'RÉPONSES', (diag) =>
          diag.choices.length === 0 ? (
            <span style={{ fontSize: '12.5px', color: redesignText.label }}>Aucune réponse : le dialogue se termine ici.</span>
          ) : (
            <span style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {diag.choices.map((choice) => (
                <span key={choice.index} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ display: 'flex', gap: 9, alignItems: 'baseline' }}>
                    <span style={{ fontFamily: redesignFont.mono, fontSize: '10.5px', color: redesignText.label, flexShrink: 0 }}>
                      {String(choice.index + 1).padStart(2, '0')}
                    </span>
                    <span style={{ fontSize: '12.5px', lineHeight: 1.45, color: redesignText.body }}>
                      <DialogueLineText text={choice.text} />
                    </span>
                  </span>
                  {choice.tag && (
                    <span
                      style={{
                        marginLeft: 25,
                        fontFamily: redesignFont.mono,
                        fontSize: '9.5px',
                        letterSpacing: '0.06em',
                        color: choice.emphasised ? redesignAccent.text : redesignText.label,
                      }}
                    >
                      {choice.tag}
                    </span>
                  )}
                </span>
              ))}
            </span>
          )
        )}

        {row('flags', 'FLAGS', (diag) => (
          <span
            style={{
              fontFamily: redesignFont.mono,
              fontSize: '10.5px',
              lineHeight: 1.6,
              color: diag.flags.length > 0 ? redesignText.muted : redesignText.label,
            }}
          >
            {diag.flags.length > 0 ? diag.flags.join(' · ') : 'Aucun.'}
          </span>
        ))}

        {row('cited', 'FICHES CITÉES', (diag) => (
          <span style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {diag.citedEntities.length > 0 ? (
              <span style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {diag.citedEntities.map((name) => (
                  <span
                    key={name}
                    style={{
                      height: 22,
                      padding: '0 8px',
                      borderRadius: redesignRadius.chip,
                      border: `1px solid ${redesignAccent.chipBorder}`,
                      background: redesignAccent.selectedBg,
                      fontSize: '11px',
                      color: redesignAccent.light,
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                  >
                    {name}
                  </span>
                ))}
              </span>
            ) : (
              <span style={{ fontSize: '12px', color: redesignText.label }}>Aucune.</span>
            )}
            {diag.uncitedCount > 0 && (
              <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.05em', color: redesignText.muted }}>
                {diag.uncitedCount} ENVOYÉE{diag.uncitedCount > 1 ? 'S' : ''} SANS USAGE
              </span>
            )}
          </span>
        ))}

        {row('length', 'LONGUEUR', (diag) => (
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              fontFamily: redesignFont.mono,
              fontSize: '10.5px',
              letterSpacing: '0.05em',
              color: redesignText.secondary,
            }}
          >
            <span
              aria-hidden
              style={{
                width: 6,
                height: 6,
                borderRadius: redesignRadius.chip,
                flexShrink: 0,
                background: diag.withinLengthTarget ? theme.state.accepted.border : theme.state.pending.border,
              }}
            />
            {diag.wordCount} MOTS · {diag.withinLengthTarget ? 'DANS LA CIBLE' : 'HORS CIBLE (40–90)'}
          </span>
        ))}

        <span style={rowLabelStyle} />
        {diagnostics.map((_, index) => (
          <div
            key={`actions-${index}`}
            style={{ ...cellStyle(index), display: 'flex', flexWrap: 'wrap', gap: 9, paddingBottom: 14 }}
          >
            {index === retainedIndex ? (
              <button
                type="button"
                data-testid={`option-keep-${index}`}
                onClick={() => onKeep(index)}
                className="dg-btn-primary"
                style={{ ...buttonBox, padding: '0 14px' }}
              >
                Garder
              </button>
            ) : (
              <button
                type="button"
                data-testid={`option-retain-${index}`}
                onClick={() => onRetain(index)}
                style={ghostButtonStyle}
              >
                Retenir
              </button>
            )}
            <button
              type="button"
              data-testid={`option-edit-${index}`}
              onClick={() => onEdit(index)}
              title="Retenir cette option et corriger sa réplique"
              style={ghostButtonStyle}
            >
              Éditer
            </button>
            <InactiveAction reason={variantReason}>
              <button
                type="button"
                data-testid={`option-variant-${index}`}
                onClick={onVariant}
                title="Régénérer uniquement cette option avec la même requête"
                style={{
                  ...ghostButtonStyle,
                  color: redesignText.secondary,
                  cursor: variantReason ? 'not-allowed' : 'pointer',
                }}
              >
                Variante
              </button>
            </InactiveAction>
          </div>
        ))}
      </div>
    </div>
  )
}
