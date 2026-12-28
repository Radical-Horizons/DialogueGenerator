/**
 * Réglages › Notion et GDD (story 20.27) : synchronisation Notion (avec la bannière de reprise),
 * champs de contexte, métadonnées, vocabulaire et guides, « Réinitialiser ». Panneaux repris de
 * l'ancienne modale Options.
 */
import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useContextConfigStore } from '../../store/contextConfigStore'
import * as configAPI from '../../api/config'
import { GDD_FULL_SYNC_CHECKPOINT_QUERY_KEY } from '../../api/gddNotionSync'
import { ContextFieldSelector } from '../generation/ContextFieldSelector'
import { GddNotionSyncSection } from '../generation/GddNotionSyncSection'
import { VocabularyGuidesTab } from '../generation/VocabularyGuidesTab'
import { ErrorBoundary } from '../shared/ErrorBoundary'
import { RetryNotice } from '../shared/RetryNotice'
import { StyledSelect } from '../shared/StyledSelect'
import { HELP_TERMS } from '../../utils/helpTerms'
import { theme } from '../../theme'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { SettingsBlock } from './SettingsBlock'
import { settingsHairline, settingsOutlineButton } from './settingsStyles'

const ELEMENT_TYPES = [
  { id: 'character', label: 'Personnages' },
  { id: 'location', label: 'Lieux' },
  { id: 'item', label: 'Objets' },
  { id: 'species', label: 'Espèces' },
  { id: 'community', label: 'Communautés' },
]

function LoadError({ what }: { what: string }) {
  return (
    <p role="alert" style={{ margin: 0, fontSize: '13px', color: redesignText.secondary }}>
      Une erreur s&apos;est produite lors du chargement {what}. Rechargez la page pour réessayer.
    </p>
  )
}

export function SettingsNotionSection({ notionResumeAvailable }: { notionResumeAvailable: boolean }) {
  const queryClient = useQueryClient()
  const detectFields = useContextConfigStore((s) => s.detectFields)
  const loadSuggestions = useContextConfigStore((s) => s.loadSuggestions)
  const resetToDefault = useContextConfigStore((s) => s.resetToDefault)
  const [resetDone, setResetDone] = useState(false)

  const handleDetectAll = useCallback(async () => {
    // Invalider le cache pour forcer une nouvelle détection.
    try {
      await configAPI.invalidateContextFieldsCache()
    } catch (err) {
      console.warn("Impossible d'invalider le cache:", err)
    }
    for (const { id } of ELEMENT_TYPES) {
      try {
        await detectFields(id)
        await loadSuggestions(id, 'dialogue')
      } catch (err) {
        console.error(`Erreur lors de la détection pour ${id}:`, err)
      }
    }
  }, [detectFields, loadSuggestions])

  return (
    <>
      <SettingsBlock id="notion" title="NOTION">
        {notionResumeAvailable && (
          <p
            data-testid="settings-notion-resume"
            style={{
              margin: '0 0 14px',
              padding: '9px 14px',
              background: redesignAccent.selectedBg,
              boxShadow: `inset 2px 0 0 ${redesignAccent.base}`,
              fontSize: '13px',
              lineHeight: 1.5,
              color: redesignText.body,
            }}
          >
            Synchronisation Notion complète en pause sur le serveur. Reprenez-la ici, même après avoir
            fermé le navigateur : <strong>Reprendre la sync</strong>.
          </p>
        )}
        <ErrorBoundary fallback={<LoadError what="de la synchronisation GDD Notion" />}>
          <GddNotionSyncSection
            onCheckpointDiskChanged={() => {
              void queryClient.invalidateQueries({ queryKey: GDD_FULL_SYNC_CHECKPOINT_QUERY_KEY })
            }}
          />
        </ErrorBoundary>
      </SettingsBlock>
      <SettingsBlock id="context" title={HELP_TERMS.settingsContext.name} hint={HELP_TERMS.settingsContext.definition}>
        <ContextFields onDetectAll={handleDetectAll} showOnlyEssential={false} />
      </SettingsBlock>
      <SettingsBlock id="metadata" title={HELP_TERMS.settingsMetadata.name} hint={HELP_TERMS.settingsMetadata.definition}>
        <ContextFields onDetectAll={handleDetectAll} showOnlyEssential />
      </SettingsBlock>
      <SettingsBlock id="vocabulary" title={HELP_TERMS.settingsVocabulary.name} hint={HELP_TERMS.settingsVocabulary.definition}>
        <ErrorBoundary fallback={<LoadError what="du vocabulaire et des guides" />}>
          <VocabularyGuidesTab />
        </ErrorBoundary>
      </SettingsBlock>
      <SettingsBlock
        id="reset"
        title="RÉINITIALISER"
        hint="Remet les champs de contexte et de métadonnées, l'organisation du prompt et l'optimisation du contexte à leur configuration par défaut."
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => {
              resetToDefault()
              setResetDone(true)
            }}
            style={settingsOutlineButton}
          >
            Réinitialiser
          </button>
          {resetDone && (
            <span role="status" style={{ fontFamily: redesignFont.mono, fontSize: '10.5px', letterSpacing: '0.05em', color: redesignText.muted }}>
              CONFIGURATION PAR DÉFAUT RÉTABLIE
            </span>
          )}
        </div>
      </SettingsBlock>
    </>
  )
}

/** Sélecteur de champs d'un type de fiche (contexte narratif ou métadonnées). */
function ContextFields({ onDetectAll, showOnlyEssential }: { onDetectAll: () => void; showOnlyEssential: boolean }) {
  const [selectedElementType, setSelectedElementType] = useState('character')
  const detecting = useContextConfigStore((s) => s.isLoading)
  const fieldErrors = useContextConfigStore((s) => s.fieldErrors)
  // Le type affiché dit son échec lui-même, avec sa cause.
  const otherFailures = ELEMENT_TYPES.filter(({ id }) => id !== selectedElementType && fieldErrors[id])
  const selectAllFields = useContextConfigStore((s) => s.selectAllFields)
  const selectEssentialFields = useContextConfigStore((s) => s.selectEssentialFields)
  const selectEssentialMetadataFields = useContextConfigStore((s) => s.selectEssentialMetadataFields)

  const buttonStyle = { ...settingsOutlineButton, fontSize: '12.5px' }
  const kind = showOnlyEssential ? 'métadonnées' : 'contexte'

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ marginBottom: 14, display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
        <StyledSelect
          aria-label={`Type de fiche (${kind})`}
          value={selectedElementType}
          onChange={(e) => setSelectedElementType(e.target.value)}
          style={{
            padding: '0.5rem',
            border: `1px solid ${theme.input.border}`,
            borderRadius: '4px',
            backgroundColor: theme.input.background,
            color: theme.input.color,
          }}
          wrapperStyle={{ width: 'auto' }}
        >
          {ELEMENT_TYPES.map((et) => (
            <option key={et.id} value={et.id}>
              {et.label}
            </option>
          ))}
        </StyledSelect>
        <button type="button" onClick={onDetectAll} style={buttonStyle}>
          Détecter automatiquement tous les champs
        </button>
        <button
          type="button"
          onClick={() =>
            showOnlyEssential
              ? selectEssentialMetadataFields(selectedElementType)
              : selectEssentialFields(selectedElementType)
          }
          style={buttonStyle}
        >
          Sélectionner essentiels
        </button>
        <button type="button" onClick={() => selectAllFields(selectedElementType)} style={buttonStyle}>
          Tout sélectionner
        </button>
      </div>
      {otherFailures.length > 0 && (
        <RetryNotice
          message={`Champs non détectés : ${otherFailures.map(({ label }) => label).join(', ')}.`}
          onRetry={onDetectAll}
          busy={detecting}
          style={{ marginBottom: 14 }}
        />
      )}
      <div style={{ borderTop: settingsHairline, paddingTop: 9 }}>
        <ContextFieldSelector elementType={selectedElementType} showOnlyEssential={showOnlyEssential} />
      </div>
    </div>
  )
}
