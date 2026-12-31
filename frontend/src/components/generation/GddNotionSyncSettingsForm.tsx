/** Paramètres de la synchro GDD : intervalle, rétention, bases, token. Écrits par « Enregistrer sans synchroniser ». */
import { theme } from '../../theme'
import { PasswordInput } from '../shared/PasswordInput'
import { GddNotionSyncDatabaseList, type GddNotionSyncDatabaseListProps } from './GddNotionSyncDatabaseList'
import { blockStyle, buttonStyle, inputStyle, labelStyle } from './gddNotionSyncStyles'

export function GddNotionSyncSettingsForm({
  onSave,
  ...list
}: GddNotionSyncDatabaseListProps & { onSave: () => Promise<void> }) {
  const { settings, busy } = list
  const {
    config,
    intervalMin,
    setIntervalMin,
    autoSync,
    setAutoSync,
    tokenInput,
    setTokenInput,
    archiveRetentionSetting,
    setArchiveRetentionSetting,
    saving,
    saveMessage,
    saveError,
    loadConfig,
  } = settings
  return (
    <div style={blockStyle}>
      <p style={{ margin: '0 0 0.75rem 0', color: theme.text.primary, fontWeight: 'bold' }}>
        Paramètres
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <label style={labelStyle}>
          <span>Intervalle de la synchronisation automatique (minutes)</span>
          <input
            type="number"
            min={1}
            disabled={!config || saving || busy}
            value={intervalMin}
            onChange={(e) => setIntervalMin(Number(e.target.value))}
            style={inputStyle}
          />
        </label>
        <label style={{ ...labelStyle, flexDirection: 'row', alignItems: 'center', gap: '0.5rem' }}>
          <input
            type="checkbox"
            disabled={!config || saving || busy}
            checked={autoSync}
            onChange={(e) => setAutoSync(e.target.checked)}
          />
          <span>Synchronisation automatique (par le serveur)</span>
        </label>
        <label style={labelStyle}>
          <span>Nombre de sauvegardes automatiques gardées</span>
          <input
            type="number"
            min={1}
            disabled={!config || saving || busy}
            value={archiveRetentionSetting}
            onChange={(e) => setArchiveRetentionSetting(Number(e.target.value))}
            style={inputStyle}
          />
        </label>
        <GddNotionSyncDatabaseList {...list} />
        <label style={labelStyle}>
          <span>Nouveau token Notion (laisser vide pour ne pas changer)</span>
          <PasswordInput
            autoComplete="off"
            disabled={!config || saving || busy}
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="secret…"
            showLabel="Afficher le token"
            hideLabel="Masquer le token"
            style={inputStyle}
          />
        </label>
        <p
          style={{
            margin: 0,
            fontSize: '0.8rem',
            color: theme.text.secondary,
            lineHeight: 1.45,
          }}
        >
          <strong style={{ color: theme.text.primary }}>Enregistrer sans synchroniser</strong> : enregistre tous ces
          réglages, token et bases cochées compris.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            disabled={!config || saving || busy}
            onClick={() => void onSave()}
            style={buttonStyle(saving || busy)}
          >
            {saving ? 'Enregistrement…' : 'Enregistrer sans synchroniser'}
          </button>
          <button
            type="button"
            disabled={!config || saving || busy}
            onClick={() => void loadConfig()}
            style={buttonStyle(saving || busy)}
          >
            Recharger les réglages
          </button>
          {saveMessage && (
            <span style={{ color: theme.state.success.color, fontSize: '0.88rem' }}>
              {saveMessage}
            </span>
          )}
        </div>
        {saveError && (
          <p style={{ color: theme.state.error.color, fontSize: '0.85rem', margin: 0 }}>{saveError}</p>
        )}
      </div>
    </div>
  )
}
