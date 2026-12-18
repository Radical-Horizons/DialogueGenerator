/**
 * Refus d'une saisie hors catalogue (story 20.19, board `Graphe`, prop `inconnu`) : la raison en
 * alerte, la suggestion la plus proche en lien (« Au catalogue : Empathique »), et « annuler » qui
 * rend au champ la valeur du store. Pour une valeur déjà au document, le même bloc la signale sans
 * la dire refusée, avec « Renommer… » (story 20.19 lot B) qui ouvre la fenêtre de renommage
 * préremplie (trait, compétence ou flag ; jamais invité, lecture seule ni téléphone).
 */
import type { CSSProperties } from 'react'
import { useRenameMechanicStore } from '../../store/renameMechanicStore'
import { tokenRef } from '../../theme/publishTokens'
import { redesignFont, redesignState, redesignText } from '../../theme/redesignTokens'
import {
  CATALOG_SUGGESTION_PREFIX,
  catalogPresentUnknownMessage,
  catalogRefusalMessage,
  type CatalogKind,
} from '../../utils/mechanicsCatalog'

const lineStyle: CSSProperties = { fontSize: '11.5px', lineHeight: 1.4 }

const linkStyle: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: redesignFont.mono,
  fontSize: '11px',
  color: tokenRef('ui', 'link'),
  cursor: 'pointer',
}

const cancelStyle: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: 'inherit',
  fontSize: '11.5px',
  color: redesignText.secondary,
  cursor: 'pointer',
}

/** « annuler » d'une saisie refusée : rend au champ la valeur du store. */
export function CatalogCancelButton({ onCancel, style }: { onCancel: () => void; style?: CSSProperties }) {
  return (
    <button
      type="button"
      // Le champ ne perd pas le focus avant le clic : son `blur` ne referme rien sous le pointeur.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onCancel}
      style={{ ...cancelStyle, ...style }}
    >
      annuler
    </button>
  )
}

export function CatalogRefusal({
  kind,
  value,
  suggestion,
  present = false,
  onAccept,
  onCancel,
  readOnly = false,
  message,
  id,
  style,
}: {
  kind: CatalogKind
  /** Saisie refusée, ou valeur du document hors catalogue (`present`). */
  value: string
  suggestion: string | null
  /** Valeur déjà au document : signalée, ni refusée ni réécrite. */
  present?: boolean
  onAccept: (value: string) => void
  /** « annuler » : absent pour une valeur présente (rien à annuler). */
  onCancel?: () => void
  readOnly?: boolean
  /** Raison propre à l'appelant (fenêtre de renommage), à la place du message de saisie. */
  message?: string
  id?: string
  style?: CSSProperties
}) {
  const renameAllowed = useRenameMechanicStore((state) => state.allowed)
  const openRename = useRenameMechanicStore((state) => state.openRename)
  const renameKind = kind === 'attribute' ? null : kind
  const canRename = present && !readOnly && renameAllowed && renameKind !== null && value.trim() !== ''
  return (
    <div id={id} data-testid="catalog-refusal" style={{ display: 'flex', flexDirection: 'column', gap: 5, ...style }}>
      <span
        role={present ? undefined : 'alert'}
        style={{ ...lineStyle, color: present ? redesignState.pending : redesignState.error }}
      >
        {message ?? (present ? catalogPresentUnknownMessage(kind, value) : catalogRefusalMessage(kind, value))}
      </span>
      {(suggestion || onCancel) && (
        <span style={{ ...lineStyle, color: redesignText.secondary }}>
          {suggestion && !readOnly && (
            <>
              {CATALOG_SUGGESTION_PREFIX}{' '}
              <button
                type="button"
                // Le champ ne perd pas le focus avant le clic : son `blur` ne referme rien sous le pointeur.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onAccept(suggestion)}
                style={linkStyle}
              >
                {suggestion}
              </button>
            </>
          )}
          {onCancel && (
            <CatalogCancelButton onCancel={onCancel} style={{ marginLeft: suggestion && !readOnly ? 9 : 0 }} />
          )}
        </span>
      )}
      {canRename && renameKind && (
        <span style={{ ...lineStyle, color: redesignText.secondary }}>
          <button
            type="button"
            data-testid="catalog-refusal-rename"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => openRename({ kind: renameKind, from: value.trim() })}
            style={{ ...cancelStyle, color: tokenRef('ui', 'link') }}
          >
            Renommer…
          </button>
        </span>
      )}
    </div>
  )
}
