/**
 * Catalogue des templates de Profils d'auteur (story 20.27 lot B) : filtres, statut, édition,
 * suppression, Suggestions pour la scène ouverte et Essai A/B. Rien ne s'applique d'ici : un
 * template s'applique depuis la fiche de scène, et s'y crée.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { useTemplateStore } from '../../store/templateStore';
import { migrateLocalBriefsToTemplates } from '../../utils/migrateLocalBriefsToTemplates';
import type { Template, TemplateSuggestionRequest } from '../../types/template';
import { theme } from '../../theme';
import { ConfirmDialog } from '../shared';
import { RetryNotice } from '../shared/RetryNotice';
import { TemplateEditorModal } from './TemplateEditorModal';
import { TemplateSuggestionsModal } from './TemplateSuggestionsModal';
import { TemplateABTestingModal } from './TemplateABTestingModal';
import { NarrowOverlayDrawer } from '../layout/NarrowOverlayDrawer';
import { TemplateCatalogRow } from './TemplateCatalogRow';
import { CatalogueFilterFields } from './catalog/CatalogueFilterFields';
import { CatalogueNoMatch } from './catalog/CatalogueNoMatch';
import { useCatalogChrome } from './catalog/catalogChrome';
import { useCatalogueFilters } from './catalog/useCatalogueFilters';
import { useTemplateRowActions } from './catalog/useTemplateRowActions';
import { useGraphStore } from '../../store/graphStore';
import { effectiveSceneSheet } from '../../store/slices/sceneSlice';
import { sceneSuggestionRequest } from '../../utils/templateSuggestionRequest';
import { useHeldFailure } from '../../hooks/useHeldFailure';

export function TemplateCatalog() {
  const { isNarrow, chrome, gap, buttonStyle, labelStyle } = useCatalogChrome();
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
  const { filters, changeFilter, clearTextFilters, groups, categoryOptions } = useCatalogueFilters(templates);
  const { toggleVisibility, toDelete, askDelete, cancelDelete, confirmDelete } = useTemplateRowActions();
  const [editing, setEditing] = useState<Template | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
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

  const toolStyle: CSSProperties = {
    ...buttonStyle,
    whiteSpace: 'nowrap',
    flex: isNarrow ? '1 1 auto' : undefined,
  };
  const filterFields = (
    <CatalogueFilterFields filters={filters} onChange={changeFilter} categoryOptions={categoryOptions} />
  );

  return (
    <div style={{ marginBottom: '1rem' }}>
      {templateFailure && (
        <RetryNotice
          testId="mes-templates-error"
          message={templateFailure}
          onRetry={() => void loadTemplates()}
          busy={isLoading}
          style={{ marginBottom: '0.5rem' }}
        />
      )}

      <div style={{ display: 'flex', flexWrap: isNarrow ? 'wrap' : 'nowrap', gap, alignItems: 'center' }}>
        <button
          type="button"
          data-testid="suggestions-open-btn"
          onClick={() =>
            setSuggestionRequest(sceneSuggestionRequest(effectiveSceneSheet(useGraphStore.getState())))
          }
          style={toolStyle}
        >
          Suggestions
        </button>
        <button
          type="button"
          data-testid="ab-test-open-btn"
          onClick={() => setIsAbTestOpen(true)}
          style={toolStyle}
        >
          A/B tester
        </button>
      </div>

      <TemplateEditorModal
        key={editing?.id ?? 'closed'}
        isOpen={editing != null}
        template={editing}
        onSaved={clearTextFilters}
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

      <section data-testid="template-catalog" style={{ marginTop: gap }}>
        {isNarrow ? (
          <>
            <button
              type="button"
              data-testid="template-filters-open-btn"
              onClick={() => setFiltersOpen(true)}
              style={{ ...buttonStyle, marginBottom: gap, width: '100%' }}
            >
              Filtrer
            </button>
            <NarrowOverlayDrawer
              open={filtersOpen}
              titleId="template-catalog-filters-title"
              title="Filtrer les templates"
              closeLabel="Fermer les filtres"
              onClose={() => setFiltersOpen(false)}
            >
              {filterFields}
            </NarrowOverlayDrawer>
          </>
        ) : (
          filterFields
        )}

        {prebuiltFailure && (
          <RetryNotice
            testId="prebuilt-templates-error"
            message={prebuiltFailure}
            onRetry={() => void loadPrebuiltTemplates()}
            busy={prebuiltLoading}
          />
        )}

        {/* Le catalogue fourni arrive après les templates : on montre ce qu'on a déjà
            plutôt que de remplacer la liste par un indicateur. */}
        {prebuiltLoading && !prebuiltFailure && (
          <div data-testid="template-catalog-loading" style={{ color: theme.text.secondary }}>
            Chargement…
          </div>
        )}

        {/* Une erreur de chargement se dit une fois, en haut : ne pas la doubler d'un
            « rien à afficher » qui laisserait croire que la liste est simplement vide. */}
        {templates.length === 0 && !templateFailure && !prebuiltFailure && (
          <div data-testid="template-catalog-empty" style={{ color: theme.text.secondary }}>
            Vos templates et ceux de l'équipe s'afficheront ici.
          </div>
        )}
        {templates.length > 0 && groups.length === 0 && <CatalogueNoMatch filters={filters} />}
        {groups.map(([category, items]) => (
          <div
            key={category}
            data-testid="template-category-group"
            data-category={category}
            style={{ marginBottom: gap }}
          >
            <div style={{ ...labelStyle, marginBottom: '0.35rem', fontWeight: 600 }}>{category}</div>
            {items.map((item) => (
              <TemplateCatalogRow
                key={item.key}
                item={item}
                chrome={chrome}
                onToggleVisibility={(template) => void toggleVisibility(template)}
                onEdit={setEditing}
                onDelete={askDelete}
              />
            ))}
          </div>
        ))}
      </section>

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
    </div>
  );
}
