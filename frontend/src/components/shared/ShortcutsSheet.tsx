/**
 * Feuille des raccourcis (story 20.14, board `Gestes` 05) : générée depuis `GENERAL_SHORTCUTS`,
 * champ « Chercher un raccourci » (casse et accents ignorés), groupes par contexte. Montrée par
 * l'aide « ? » de la scène ; un invité n'y lit pas les gestes réservés aux comptes, ni un lecteur ceux de
 * l'écriture.
 */
import { useId, useMemo, useState } from 'react'
import { getAllShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useSceneReadOnly } from '../../hooks/useSceneReadOnly'
import { useAuthStore } from '../../store/authStore'
import { redesignAccent, redesignControl, redesignFont, redesignRadius, redesignText } from '../../theme/redesignTokens'
import { collectHelpShortcuts, formatShortcutLabel, groupHelpShortcuts, openToGuests, openToReaders } from '../../utils/generalShortcuts'

interface Props {
  autoFocus?: boolean
}

export function ShortcutsSheet({ autoFocus = false }: Props) {
  const [query, setQuery] = useState('')
  const inputId = useId()
  // Lue au montage : le registre change avec les écrans montés.
  const all = useMemo(() => collectHelpShortcuts(getAllShortcuts()), [])
  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  const readOnly = useSceneReadOnly()
  const entries = useMemo(
    () => (isGuest ? all.filter(openToGuests) : readOnly ? all.filter(openToReaders) : all),
    [all, isGuest, readOnly],
  )
  const groups = useMemo(() => groupHelpShortcuts(entries, query, formatShortcutLabel), [entries, query])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9, minHeight: 0 }}>
      <label htmlFor={inputId} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        Chercher un raccourci
      </label>
      <input
        id={inputId}
        type="search"
        data-testid="shortcuts-search"
        value={query}
        placeholder="Chercher un raccourci"
        autoFocus={autoFocus}
        onChange={(event) => setQuery(event.target.value)}
        style={{
          height: 30,
          padding: '0 9px',
          borderRadius: redesignRadius.control,
          border: `1px solid ${redesignControl.inputBorder}`,
          background: 'transparent',
          color: redesignText.body,
          fontSize: '12.5px',
          boxSizing: 'border-box',
          width: '100%',
        }}
      />
      {/* Défile au clavier : la liste ne contient aucun contrôle. */}
      <div role="group" aria-label="Liste des raccourcis" tabIndex={0} style={{ maxHeight: '60vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {groups.length === 0 ? (
          <p data-testid="shortcuts-empty" style={{ margin: 0, fontSize: '12px', color: redesignText.secondary }}>
            Aucun raccourci ne correspond à « {query.trim()} ».
          </p>
        ) : (
          groups.map((group) => (
            <section key={group.context} data-testid="shortcuts-group" aria-label={group.context}>
              <h3
                style={{
                  margin: '0 0 5px',
                  fontFamily: redesignFont.mono,
                  fontSize: '10px',
                  fontWeight: 400,
                  letterSpacing: '0.12em',
                  color: redesignText.label,
                }}
              >
                {group.context.toLocaleUpperCase('fr-FR')}
              </h3>
              <dl
                style={{
                  margin: 0,
                  display: 'grid',
                  gridTemplateColumns: 'auto minmax(0, 1fr)',
                  gap: '4px 11px',
                  fontSize: '12px',
                  lineHeight: 1.35,
                }}
              >
                {group.entries.map((entry) => (
                  <div key={`${entry.keys.join(',')}|${entry.description}`} style={{ display: 'contents' }}>
                    <dt
                      data-testid="shortcuts-key"
                      style={{
                        fontFamily: redesignFont.mono,
                        fontSize: '10px',
                        letterSpacing: '0.04em',
                        lineHeight: '16px',
                        color: redesignAccent.text,
                      }}
                    >
                      {entry.keys.map(formatShortcutLabel).join(' / ')}
                    </dt>
                    <dd style={{ margin: 0, color: redesignText.body }}>{entry.description}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))
        )}
      </div>
    </div>
  )
}
