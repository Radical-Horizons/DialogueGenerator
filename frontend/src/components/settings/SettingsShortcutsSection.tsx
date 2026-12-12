/**
 * Réglages › Raccourcis (story 20.27) : la table `GENERAL_SHORTCUTS`, en CTRL. Lisible par l'invité.
 */
import { formatShortcut } from '../../hooks/useKeyboardShortcuts'
import { GENERAL_SHORTCUTS } from '../shared/generalShortcuts'
import { redesignFont, redesignText } from '../../theme/redesignTokens'
import { SettingsBlock } from './SettingsBlock'
import { settingsHairline } from './settingsStyles'

export function SettingsShortcutsSection() {
  return (
    <SettingsBlock
      id="shortcuts"
      title="RACCOURCIS CLAVIER"
      hint="Hors d'un champ de saisie ; CTRL+K, ÉCHAP et CTRL+/ fonctionnent aussi dans un champ."
    >
      <table style={{ width: '100%', maxWidth: 900, borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th scope="col" style={headStyle}>
              TOUCHE
            </th>
            <th scope="col" style={headStyle}>
              ACTION
            </th>
          </tr>
        </thead>
        <tbody>
          {GENERAL_SHORTCUTS.map((shortcut) => (
            <tr key={shortcut.key} data-testid="settings-shortcut">
              <td
                style={{
                  padding: '9px 20px 9px 0',
                  borderTop: settingsHairline,
                  verticalAlign: 'baseline',
                  whiteSpace: 'nowrap',
                  fontFamily: redesignFont.mono,
                  fontSize: '11px',
                  letterSpacing: '0.04em',
                  color: redesignText.strong,
                }}
              >
                <kbd style={{ fontFamily: 'inherit' }}>{formatSettingsShortcut(shortcut.key)}</kbd>
              </td>
              <td
                style={{
                  padding: '9px 0',
                  borderTop: settingsHairline,
                  fontSize: '13px',
                  lineHeight: 1.5,
                  color: redesignText.body,
                }}
              >
                {shortcut.description}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </SettingsBlock>
  )
}

const headStyle = {
  padding: '0 20px 7px 0',
  textAlign: 'left' as const,
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  fontWeight: 400,
  letterSpacing: '0.12em',
  color: redesignText.label,
}

// Le formateur de l'ancien onglet Raccourcis, avec les noms de touches que l'app écrit ailleurs
// (ÉCHAP, MAJ+TAB, ENTRÉE) ; CTRL reste CTRL, jamais ⌘.
const FRENCH_KEY_NAMES: Record<string, string> = {
  Esc: 'ÉCHAP',
  Shift: 'MAJ',
  Enter: 'ENTRÉE',
  Space: 'ESPACE',
  BACKSPACE: 'RETOUR ARRIÈRE',
}

function formatSettingsShortcut(key: string): string {
  return formatShortcut(key)
    .split(' + ')
    .map((part) => FRENCH_KEY_NAMES[part] ?? part.toUpperCase())
    .join('+')
}
