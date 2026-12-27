/**
 * ? RACCOURCIS de la barre d'état : feuille « RACCOURCIS » (board `Gestes` 05), générée depuis la
 * table, cherchable et groupée par contexte (story 20.14). « ? » hors d'un champ l'ouvre aussi.
 */
import { SCENE_TOUCH_TARGET_PX } from './binderStyles'
import { useSceneTouchTargets } from '../../../hooks/useSceneBinderLayout'
import { ShortcutsSheet } from '../../shared/ShortcutsSheet'
import { redesignAccent } from '../../../theme/redesignTokens'
import { HelpLink } from '../../help/HelpLink'
import { StatusBarPopover, StatusPopoverHeader } from './StatusBarPopover'

export const SCENE_SHORTCUTS_POPOVER_ID = 'scene-shortcuts-popover'

interface Props {
  open: boolean
  onToggle: () => void
  onClose: () => void
  /** Barre d'état réduite (< 768 px) : popover tenu dans la fenêtre. */
  compact?: boolean
}

export function SceneShortcutsPopover({ open, onToggle, onClose, compact = false }: Props) {
  // Barre de 44 px : « ? » seul, même nom accessible.
  const touch = useSceneTouchTargets()
  return (
    <StatusBarPopover
      id={SCENE_SHORTCUTS_POPOVER_ID}
      label="Raccourcis"
      open={open}
      onToggle={onToggle}
      onClose={onClose}
      align="right"
      width={380}
      buttonTestId="scene-shortcuts-button"
      buttonContent={touch ? '?' : '? RACCOURCIS'}
      buttonLabel={touch ? '? RACCOURCIS' : undefined}
      compact={compact}
    >
      <div style={{ padding: '11px 14px', display: 'flex', flexDirection: 'column', gap: 7 }}>
        <StatusPopoverHeader title="RACCOURCIS" onClose={onClose} />
        {open && <ShortcutsSheet autoFocus />}
        {open && (
          <HelpLink
            data-testid="shortcuts-help-link"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: compact ? SCENE_TOUCH_TARGET_PX : 32,
              fontSize: '13px',
              color: redesignAccent.text,
              textDecoration: 'none',
            }}
          >
            Ouvrir l'aide
            <span aria-hidden="true">›</span>
          </HelpLink>
        )}
      </div>
    </StatusBarPopover>
  )
}
