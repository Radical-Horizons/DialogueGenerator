import type { ContextSelection } from '../../types/api'
import type { TemplateConfiguration } from '../../types/template'
import { templateMono, useTemplateWindowStyles } from './templateWindowStyles'

/** Fiches distinctes d'un type, complètes ou en extrait. */
function ficheCount(selections: ContextSelection, type: 'items' | 'species' | 'communities'): number {
  return new Set([...(selections[`${type}_full`] ?? []), ...(selections[`${type}_excerpt`] ?? [])]).size
}

/** Ce que le template emporte de la scène, figé à l'ouverture de la fenêtre. */
export function TemplateSnapshotPreview({ snapshot }: { snapshot: TemplateConfiguration }) {
  const { labelStyle, blockStyle } = useTemplateWindowStyles()
  const { characters, locations, contextSelections } = snapshot
  return (
    <div data-testid="template-form-preview" style={blockStyle}>
      <span style={labelStyle}>Aperçu de la configuration (lecture seule)</span>
      <div>Instructions : {snapshot.instructions || '—'}</div>
      <div>Personnages : {characters.join(', ') || '—'}</div>
      <div>Lieux : {locations.join(', ') || '—'}</div>
      <div>Région : {snapshot.region || '—'}</div>
      {snapshot.subLocation && <div>Sous-lieu : {snapshot.subLocation}</div>}
      <div>Scène : {snapshot.sceneType}</div>
      <div>Modèle : {snapshot.llmModel || '—'}</div>
      {snapshot.llmProvider && <div>Fournisseur : {snapshot.llmProvider}</div>}
      {contextSelections && (
        <>
          <div>Objets : <span style={templateMono}>{ficheCount(contextSelections, 'items')}</span></div>
          <div>Espèces : <span style={templateMono}>{ficheCount(contextSelections, 'species')}</span></div>
          <div>Communautés : <span style={templateMono}>{ficheCount(contextSelections, 'communities')}</span></div>
        </>
      )}
    </div>
  )
}
