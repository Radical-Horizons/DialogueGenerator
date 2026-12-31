/**
 * Catalogue des templates de Profils d'auteur, sur le modèle des voix d'écriture : liste dense
 * groupée par catégorie, détail et actions du template choisi, Suggestions pour la scène ouverte
 * et Essai A/B. Rien ne s'applique d'ici : un template s'applique depuis la fiche de scène, et
 * s'y crée.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { TOUCH_TARGET_MIN_PX } from '../../constants';
import { useHeldFailure } from '../../hooks/useHeldFailure';
import { useGraphStore } from '../../store/graphStore';
import { effectiveSceneSheet } from '../../store/slices/sceneSlice';
import { useTemplateStore } from '../../store/templateStore';
import { redesignText } from '../../theme/redesignTokens';
import type { Template, TemplateSuggestionRequest } from '../../types/template';
import { migrateLocalBriefsToTemplates } from '../../utils/migrateLocalBriefsToTemplates';
import { buildTemplateCatalog } from '../../utils/templateCatalog';
import { sceneSuggestionRequest } from '../../utils/templateSuggestionRequest';
import { settingsHairline, settingsMonoLabel, settingsOutlineButton } from '../settings/settingsStyles';
import { ConfirmDialog } from '../shared';
import { RetryNotice } from '../shared/RetryNotice';
import { CatalogueFilterBar } from './catalog/CatalogueFilterBar';
import { CatalogueNoMatch } from './catalog/CatalogueNoMatch';
import { TemplateDetail } from './catalog/TemplateDetail';
import { useCatalogueFilters } from './catalog/useCatalogueFilters';
import { useTemplateRowActions } from './catalog/useTemplateRowActions';
import { TemplateABTestingModal } from './TemplateABTestingModal';
import { TemplateCatalogRow } from './TemplateCatalogRow';
import { TemplateEditorModal } from './TemplateEditorModal';
import { TemplateSuggestionsModal } from './TemplateSuggestionsModal';

const noteStyle: CSSProperties = {
  margin: 0,
  padding: '14px',
  fontSize: '13px',
  lineHeight: 1.5,
  color: redesignText.secondary,
};

export function TemplateCatalog({ stacked }: { stacked: boolean }) {
  const {
    templates,
    prebuiltTemplates,
    loadTemplates,
    loadPrebuiltTemplates,
    isLoading,
    error,
    prebuiltError,
    prebuiltLoading,
  } = useTemplateStore();
  const templateFailure = useHeldFailure(error, isLoading);
  const prebuiltFailure = useHeldFailure(prebuiltError, prebuiltLoading);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { filters, changeFilter, clearQuery, clearFilters, groups, counts } = useCatalogueFilters(
    templates,
    stacked ? selectedId : null,
  );
  const { changeVisibility, toDelete, askDelete, cancelDelete, confirmDelete } = useTemplateRowActions();
  const [editing, setEditing] = useState<Template | null>(null);
  /** Scénario cherché, lu à l'ouverture des Suggestions ; `null` : fenêtre fermée. */
  const [suggestionRequest, setSuggestionRequest] = useState<TemplateSuggestionRequest | null>(null);
  const [isAbTestOpen, setIsAbTestOpen] = useState(false);

  useEffect(() => {
    void loadPrebuiltTemplates();
    // Les briefs du navigateur rejoignent les templates serveur au premier passage.
    // La migration copie et se reprend d'elle-même : un échec n'empêche pas la liste
    // de s'afficher, il laisse simplement la migration ouverte pour la prochaine fois.
    void migrateLocalBriefsToTemplates()
      .catch((err) => console.warn('Migration des briefs locaux différée:', err))
      .finally(() => {
        void loadTemplates();
      });
  }, [loadTemplates, loadPrebuiltTemplates]);

  // Une autre puce relit la liste : le template ouvert sous sa ligne se referme.
  const handleFilter: typeof changeFilter = (change) => {
    if (stacked && change.visibility) setSelectedId(null);
    changeFilter(change);
  };

  const buttonStyle: CSSProperties = {
    ...settingsOutlineButton,
    minHeight: stacked ? TOUCH_TARGET_MIN_PX : settingsOutlineButton.minHeight,
    whiteSpace: 'nowrap',
  };

  // Lu dans la liste entière : passé en privé sous la puce PARTAGÉS, un template garde son détail ouvert.
  const selectedTemplate = templates.find((template) => template.id === selectedId);
  const detail = selectedTemplate && (
    <TemplateDetail
      item={buildTemplateCatalog([selectedTemplate])[0]}
      stacked={stacked}
      onChangeVisibility={(template, next) => void changeVisibility(template, next)}
      onEdit={setEditing}
      onDelete={askDelete}
    />
  );

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9, alignItems: 'center', marginBottom: 14 }}>
        <CatalogueFilterBar filters={filters} counts={counts} onChange={handleFilter} touch={stacked} />
        <div style={{ display: 'flex', gap: 9, marginLeft: stacked ? 0 : 'auto' }}>
          <button
            type="button"
            data-testid="suggestions-open-btn"
            onClick={() =>
              setSuggestionRequest(sceneSuggestionRequest(effectiveSceneSheet(useGraphStore.getState())))
            }
            style={buttonStyle}
          >
            Suggestions
          </button>
          <button
            type="button"
            data-testid="ab-test-open-btn"
            onClick={() => setIsAbTestOpen(true)}
            style={buttonStyle}
          >
            Essai A/B
          </button>
        </div>
      </div>

      {templateFailure && (
        <RetryNotice
          testId="mes-templates-error"
          message={templateFailure}
          onRetry={() => void loadTemplates()}
          busy={isLoading}
          style={{ marginBottom: 14 }}
        />
      )}
      {prebuiltFailure && (
        <RetryNotice
          testId="prebuilt-templates-error"
          message={prebuiltFailure}
          onRetry={() => void loadPrebuiltTemplates()}
          busy={prebuiltLoading}
          style={{ marginBottom: 14 }}
        />
      )}

      <div data-testid="template-catalog" style={{ display: 'flex', alignItems: 'stretch', borderTop: settingsHairline }}>
        <nav
          aria-label="Templates"
          style={{
            flex: stacked ? '1 1 auto' : '0 0 min(52%, 400px)',
            minWidth: 0,
            paddingBottom: 20,
            borderRight: stacked ? 'none' : settingsHairline,
          }}
        >
          {/* Une erreur de chargement se dit une fois, en haut : ne pas la doubler d'un
              « rien à afficher » qui laisserait croire que la liste est simplement vide. */}
          {templates.length === 0 && !templateFailure && (
            <p data-testid="template-catalog-empty" style={noteStyle}>
              {isLoading ? 'Chargement des templates…' : "Les vôtres et ceux de l'équipe s'affichent ici."}
            </p>
          )}
          {templates.length > 0 && groups.length === 0 && (
            <CatalogueNoMatch filters={filters} buttonStyle={buttonStyle} onClear={clearFilters} />
          )}
          {groups.map(([category, items]) => (
            <div key={category} data-testid="template-category-group" data-category={category}>
              <span style={{ ...settingsMonoLabel, display: 'block', padding: '14px 14px 5px' }}>
                {category.toUpperCase()} · {items.length}
              </span>
              <ul aria-label={category} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {items.map((item) => {
                  const selected = item.id === selectedId;
                  return (
                    <TemplateCatalogRow
                      key={item.key}
                      item={item}
                      selected={selected}
                      stacked={stacked}
                      onSelect={() => setSelectedId(stacked && selected ? null : item.id)}
                    >
                      {stacked && selected && <div style={{ padding: '14px 14px 20px' }}>{detail}</div>}
                    </TemplateCatalogRow>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        {!stacked && (
          // Collé en haut : une ligne choisie en bas de liste montre son détail sans remonter.
          <div
            style={{
              flex: 1,
              minWidth: 0,
              maxWidth: 754,
              position: 'sticky',
              top: 0,
              alignSelf: 'flex-start',
              maxHeight: 'calc(100vh - 110px)',
              overflowY: 'auto',
              boxSizing: 'border-box',
              padding: '20px 5px 20px 34px',
            }}
          >
            {detail ?? (
              <p data-testid="template-empty-detail" style={{ ...noteStyle, padding: 0 }}>
                Choisir un template pour le lire, l'éditer ou le supprimer.
              </p>
            )}
          </div>
        )}
      </div>

      <TemplateEditorModal
        key={editing?.id ?? 'closed'}
        isOpen={editing != null}
        template={editing}
        onSaved={clearQuery}
        onClose={() => setEditing(null)}
      />
      {suggestionRequest && (
        <TemplateSuggestionsModal request={suggestionRequest} onClose={() => setSuggestionRequest(null)} />
      )}
      <TemplateABTestingModal
        isOpen={isAbTestOpen}
        onClose={() => setIsAbTestOpen(false)}
        templates={templates}
        prebuiltTemplates={prebuiltTemplates}
      />
      <ConfirmDialog
        isOpen={toDelete != null}
        title="Supprimer ce template ?"
        message={toDelete ? `Le template « ${toDelete.name} » sera retiré définitivement.` : ''}
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        variant="danger"
        onConfirm={() => void confirmDelete()}
        onCancel={cancelDelete}
      />
    </>
  );
}
