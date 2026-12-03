/**
 * ? RACCOURCIS de la barre d'état : feuille « RACCOURCIS » (board `Gestes` 05), liste des
 * raccourcis enregistrés au moment de l'ouverture. L'aide cherchable vient en 20.14.
 */
import { useMemo } from 'react'
import { formatShortcut, getAllShortcuts } from '../../../hooks/useKeyboardShortcuts'
import { redesignAccent, redesignFont, redesignText } from '../../../theme/redesignTokens'
import { StatusBarPopover, StatusPopoverHeader } from './StatusBarPopover'

export const SCENE_SHORTCUTS_POPOVER_ID = 'scene-shortcuts-popover'

interface Props {
  open: boolean
  onToggle: () => void
  onClose: () => void
  /** Barre d'état réduite (< 768 px) : « ? » seul, même nom accessible. */
  compact?: boolean
}

export function SceneShortcutsPopover({ open, onToggle, onClose, compact = false }: Props) {
  // Relue à chaque ouverture : le registre change avec les écrans montés.
  const shortcuts = useMemo(() => (open ? getAllShortcuts() : []), [open])

  return (
    <StatusBarPopover
      id={SCENE_SHORTCUTS_POPOVER_ID}
      label="Raccourcis"
      open={open}
      onToggle={onToggle}
      onClose={onClose}
      align="right"
      width={340}
      buttonTestId="scene-shortcuts-button"
      buttonContent={compact ? '?' : '? RACCOURCIS'}
      buttonLabel={compact ? '? RACCOURCIS' : undefined}
      compact={compact}
    >
      <div style={{ padding: '11px 14px', display: 'flex', flexDirection: 'column', gap: 7 }}>
        <StatusPopoverHeader title="RACCOURCIS" onClose={onClose} />
        {shortcuts.length === 0 ? (
          <p style={{ margin: 0, fontSize: '12px', color: redesignText.secondary }}>
            Aucun raccourci actif sur cet écran.
          </p>
        ) : (
          <dl
            style={{
              margin: 0,
              display: 'grid',
              gridTemplateColumns: 'auto minmax(0, 1fr)',
              gap: '4px 11px',
              fontSize: '12px',
              lineHeight: 1.35,
              maxHeight: '60vh',
              overflowY: 'auto',
            }}
          >
            {shortcuts.map((s, index) => (
              <div key={`${index}:${s.key}:${s.description}`} style={{ display: 'contents' }}>
                <dt
                  style={{
                    fontFamily: redesignFont.mono,
                    fontSize: '10px',
                    letterSpacing: '0.04em',
                    lineHeight: '16px',
                    color: redesignAccent.text,
                  }}
                >
                  {formatShortcut(s.key).toUpperCase()}
                </dt>
                <dd style={{ margin: 0, color: redesignText.body }}>{s.description}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </StatusBarPopover>
  )
}
