/** Journal d'audit : une ligne par action. Actions en clair ; un code inconnu s'affiche tel quel. */
import type { CSSProperties } from 'react'
import { redesignFont, redesignText } from '../../theme/redesignTokens'
import type { AuditLogEntry } from '../../types/api'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'
import { AUDIT_ACTION_LABELS } from './auditActions'

const head: CSSProperties = { ...settingsMonoLabel, fontWeight: 400, textAlign: 'left', padding: '9px 14px 9px 0', borderBottom: settingsHairline }
const cell: CSSProperties = { padding: '9px 14px 9px 0', borderBottom: settingsHairline }
const mono: CSSProperties = { ...cell, fontFamily: redesignFont.mono, fontSize: '12px' }

export function AuditLogsTable({ items }: { items: readonly AuditLogEntry[] }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', color: redesignText.body }}>
        <thead>
          <tr>
            {['DATE', 'COMPTE', 'ACTION', 'CIBLE'].map((label) => (
              <th key={label} scope="col" style={head}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((entry) => (
            <tr key={entry.id}>
              <td style={{ ...mono, whiteSpace: 'nowrap' }}>{new Date(entry.created_at).toLocaleString('fr-FR')}</td>
              <td style={cell}>{entry.actor_username}</td>
              <td style={cell}>{AUDIT_ACTION_LABELS[entry.action] ?? entry.action}</td>
              <td style={mono}>
                {entry.target_type}/{entry.target_id}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
