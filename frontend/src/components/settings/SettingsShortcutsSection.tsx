/**
 * Réglages › Raccourcis (story 20.27) : la table `GENERAL_SHORTCUTS`, en CTRL. Lisible par l'invité.
 */
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { GENERAL_SHORTCUTS, formatShortcutLabel } from '../../utils/generalShortcuts'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { HelpLink } from '../help/HelpLink'
import { SettingsBlock } from './SettingsBlock'
import { settingsHairline } from './settingsStyles'

export function SettingsShortcutsSection() {
  return (
    <SettingsBlock
      id="shortcuts"
      title="RACCOURCIS CLAVIER"
      hint="Une touche seule (L, J, K, G, R, D, P, 1–9, ?) ne part jamais d'un champ de saisie ; CTRL+K et ÉCHAP fonctionnent aussi dans un champ. ? ouvre cette liste dans une scène."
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
            <th scope="col" style={headStyle}>
              OÙ
            </th>
          </tr>
        </thead>
        <tbody>
          {GENERAL_SHORTCUTS.map((shortcut) => (
            <tr key={`${shortcut.context}|${shortcut.keys.join(',')}`} data-testid="settings-shortcut">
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
                <kbd style={{ fontFamily: 'inherit' }}>{shortcut.keys.map(formatShortcutLabel).join(' / ')}</kbd>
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
              <td
                style={{
                  padding: '9px 0 9px 20px',
                  borderTop: settingsHairline,
                  verticalAlign: 'baseline',
                  whiteSpace: 'nowrap',
                  fontFamily: redesignFont.mono,
                  fontSize: '10px',
                  letterSpacing: '0.08em',
                  color: redesignText.muted,
                }}
              >
                {shortcut.context.toLocaleUpperCase('fr-FR')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <HelpLink
        data-testid="settings-shortcuts-help-link"
        style={{ display: 'inline-flex', alignItems: 'center', minHeight: TOUCH_TARGET_MIN_PX, fontSize: '13px', color: redesignAccent.text, textDecoration: 'none' }}
      >
        Ouvrir l'aide ›
      </HelpLink>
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
