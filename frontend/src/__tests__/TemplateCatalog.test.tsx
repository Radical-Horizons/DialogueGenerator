/**
 * Catalogue des templates (Profils › Templates).
 */
import { describe, it, expect, vi, beforeEach, Mock } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import { TemplateCatalog } from '../components/generation/TemplateCatalog';
import { TemplatesNarrowProvider } from '../components/generation/TemplatesNarrowContext';
import { useTemplateStore } from '../store/templateStore';
import { useGraphStore } from '../store/graphStore';
import { suggestTemplatesApi } from '../api/templates';
import type { Template, PrebuiltTemplate } from '../types/template';

const { authState } = vi.hoisted(() => ({
  authState: {
    isAuthenticated: true,
    user: { id: 'writer-a', username: 'writer-a', role: 'writer' as string },
  },
}));

vi.mock('../store/templateStore');
vi.mock('../store/authStore', () => ({
  useAuthStore: Object.assign(
    (selector?: (state: typeof authState) => unknown) =>
      typeof selector === 'function' ? selector(authState) : authState,
    { getState: () => authState, subscribe: () => () => {} },
  ),
}));
vi.mock('../api/templates', () => ({
  listAbTestsApi: vi.fn().mockResolvedValue([]),
  startAbTestApi: vi.fn(),
  getAbTestApi: vi.fn(),
  patchAbTestFeedbackApi: vi.fn(),
  rerunAbTestApi: vi.fn(),
  suggestTemplatesApi: vi.fn().mockResolvedValue([]),
  listTemplateVersionsApi: vi.fn().mockResolvedValue([]),
  restoreTemplateVersionApi: vi.fn(),
}));
vi.mock('../api/graph', () => ({
  getContextDroppingRules: vi.fn().mockResolvedValue({
    rules_profile: 'strict',
    tolerance: null,
    mandatory_info: [],
    dialogue_type_overrides: {},
    schema_version: '1.0',
  }),
}));
describe('TemplateCatalog', () => {
  const mockLoadTemplates = vi.fn();
  const mockLoadPrebuiltTemplates = vi.fn();
  const mockCreateTemplate = vi.fn();
  const mockUpdateTemplate = vi.fn();
  const mockDeleteTemplate = vi.fn();

  const mockTemplates: Template[] = [
    {
      id: 'tpl-1',
      name: 'Salut A',
      description: 'Première rencontre',
      category: 'Salutation',
      icon: '👋',
      metadata: { created: '2026-08-16T10:00:00Z', modified: '2026-08-16T10:00:00Z' },
      relation: 'owned' as const,
      configuration: {
        characters: ['char-alpha'],
        locations: ['loc-alpha'],
        region: 'loc-alpha',
        sceneType: 'Generic',
        instructions: 'Brief A',
      },
    },
    {
      id: 'tpl-2',
      name: 'Combat B',
      description: 'Affrontement',
      category: 'Confrontation',
      icon: '⚔️',
      metadata: { created: '2026-08-16T10:00:00Z', modified: '2026-08-16T10:00:00Z' },
      relation: 'owned' as const,
      configuration: {
        characters: ['char-beta'],
        locations: [],
        region: '',
        sceneType: 'Generic',
        instructions: 'Brief B',
      },
    },
    {
      id: 'tpl-3',
      name: 'Salut C',
      description: '',
      category: 'Salutation',
      icon: '🙂',
      metadata: { created: '2026-08-16T10:00:00Z', modified: '2026-08-16T10:00:00Z' },
      relation: 'owned' as const,
      configuration: {
        characters: [],
        locations: ['loc-beta'],
        region: 'loc-beta',
        sceneType: 'Generic',
        instructions: '',
      },
    },
  ];

  function mockTemplateStore(templates: Template[] = mockTemplates): void {
    const state = {
      templates,
      prebuiltTemplates: [] as PrebuiltTemplate[],
      isLoading: false,
      error: null,
      prebuiltError: null,
      prebuiltLoading: false,
      loadTemplates: mockLoadTemplates,
      loadPrebuiltTemplates: mockLoadPrebuiltTemplates,
      createTemplate: mockCreateTemplate,
      updateTemplate: mockUpdateTemplate,
      deleteTemplate: mockDeleteTemplate,
      reset: vi.fn(),
    };
    (useTemplateStore as unknown as Mock).mockImplementation(
      (selector?: (store: typeof state) => unknown) =>
        typeof selector === 'function' ? selector(state) : state
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { id: 'writer-a', username: 'writer-a', role: 'writer' };
    useGraphStore.setState({ scene: null, nodes: [] });
    mockCreateTemplate.mockResolvedValue({ warnings: [] });
    mockUpdateTemplate.mockResolvedValue({ warnings: [] });
    mockDeleteTemplate.mockResolvedValue(undefined);

    mockTemplateStore();
  });

  describe('Rendering', () => {
    it('affiche l’erreur template au lieu d’une liste vide', () => {
      mockTemplateStore([]);
      const state = {
        templates: [] as Template[],
        prebuiltTemplates: [] as PrebuiltTemplate[],
        isLoading: false,
        error: 'Échec du chargement des templates : 500',
        prebuiltError: null,
        prebuiltLoading: false,
        loadTemplates: mockLoadTemplates,
        loadPrebuiltTemplates: mockLoadPrebuiltTemplates,
        createTemplate: mockCreateTemplate,
        updateTemplate: vi.fn(),
        deleteTemplate: vi.fn(),
        reset: vi.fn(),
      };
      (useTemplateStore as unknown as Mock).mockImplementation(
        (selector?: (store: typeof state) => unknown) =>
          typeof selector === 'function' ? selector(state) : state
      );

      render(<TemplateCatalog />);

      expect(screen.getByTestId('mes-templates-error')).toHaveTextContent(
        'Échec du chargement des templates : 500'
      );
      expect(screen.queryByTestId('template-catalog-empty')).not.toBeInTheDocument();
    });

    /**
     * Critère d'acceptation principal de la story 6.8.
     *
     * Régression : `templates.filter(t => t.relation !== 'team')` écartait ce template
     * et aucune section ne l'affichait — donc invisible, alors que « partagé » est le
     * statut par défaut. Ce test échoue sur l'implémentation précédente.
     */
    it("affiche et rend éditable le template partagé d'un collègue", () => {
      mockTemplateStore([
        ...mockTemplates,
        {
          id: 'tpl-equipe',
          name: 'Négociation collègue',
          description: "Écrit par quelqu'un d'autre",
          category: 'Négociation',
          icon: '🤝',
          metadata: { created: '2026-08-20T10:00:00Z', modified: '2026-08-20T10:00:00Z' },
          ownerId: 'writer-b',
          visibility: 'shared' as const,
          relation: 'team' as const,
          configuration: {
            characters: [],
            locations: [],
            region: '',
            sceneType: 'Generic',
            instructions: 'Brief équipe',
          },
        },
      ]);
      render(<TemplateCatalog />);

      const ligne = screen
        .getAllByTestId('template-item')
        .find((el) => el.getAttribute('data-template-name') === 'Négociation collègue');

      expect(ligne).toBeDefined();
      expect(ligne).toHaveAttribute('data-catalogue-badge', 'partagé');

      // Ce qui est partagé appartient à l'équipe qui le voit : elle l'édite. Un verrou
      // de propriété par-dessus rendait la moitié de la liste inerte, admin compris.
      const dansLaLigne = within(ligne as HTMLElement);
      expect(dansLaLigne.getByTestId('template-item-edit-btn')).toBeInTheDocument();
      expect(dansLaLigne.getByTestId('template-item-delete-btn')).toBeInTheDocument();
      expect(dansLaLigne.getByTestId('template-visibility-toggle')).toBeInTheDocument();
    });

    it('groupe les templates par catégorie dans la liste unique', () => {
      render(<TemplateCatalog />);

      // Plus de titre de section : la visibilité est un statut, pas un découpage.
      expect(screen.queryByText('Mes templates')).not.toBeInTheDocument();
      expect(screen.queryByText('Templates pré-built')).not.toBeInTheDocument();
      expect(screen.getByTestId('template-catalog')).toBeInTheDocument();
      const groups = screen.getAllByTestId('template-category-group');
      expect(groups).toHaveLength(2);
      expect(groups[0]).toHaveAttribute('data-category', 'Salutation');
      expect(groups[1]).toHaveAttribute('data-category', 'Confrontation');
      expect(screen.getByText('Salut A')).toBeInTheDocument();
      expect(screen.getByText('Combat B')).toBeInTheDocument();
      expect(screen.getByText('Salut C')).toBeInTheDocument();
      expect(screen.getByText(/Contexte : char-alpha/i)).toBeInTheDocument();
      expect(screen.getAllByTestId('template-item-modified')).toHaveLength(3);
      expect(screen.getAllByTestId('template-item-modified')[0]).toHaveTextContent(/Modifié le/i);
    });

    it('ouvre l’éditeur prérempli au clic Éditer', () => {
      render(<TemplateCatalog />);

      fireEvent.click(screen.getAllByTestId('template-item-edit-btn')[0]);

      expect(screen.getByTestId('template-editor-modal')).toBeInTheDocument();
      expect(screen.getByTestId('template-edit-name')).toHaveValue('Salut A');
      expect(screen.getByTestId('template-edit-instructions')).toHaveValue('Brief A');
    });

    it('annuler la suppression laisse l’item', () => {
      render(<TemplateCatalog />);

      fireEvent.click(screen.getAllByTestId('template-item-delete-btn')[0]);
      expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));

      expect(mockDeleteTemplate).not.toHaveBeenCalled();
      expect(screen.getByText('Salut A')).toBeInTheDocument();
    });

    it('confirmer la suppression appelle deleteTemplate', async () => {
      render(<TemplateCatalog />);

      fireEvent.click(screen.getAllByTestId('template-item-delete-btn')[0]);
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

      await waitFor(() => {
        expect(mockDeleteTemplate).toHaveBeenCalledWith('tpl-1');
      });
    });

    it('n’envoie qu’un seul DELETE si on double-clique confirmer', async () => {
      let resolveDelete: (() => void) | undefined;
      mockDeleteTemplate.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolveDelete = resolve;
          }),
      );

      render(<TemplateCatalog />);

      fireEvent.click(screen.getAllByTestId('template-item-delete-btn')[0]);
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

      expect(mockDeleteTemplate).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveDelete?.();
      });
    });
  });

  describe('Mes templates suite', () => {
    it('reset les filtres après un enregistrement de l’éditeur', async () => {
      render(<TemplateCatalog />);

      fireEvent.change(screen.getByTestId('template-filter-name'), {
        target: { value: 'Salut A' },
      });
      expect(screen.queryByText('Combat B')).not.toBeInTheDocument();

      fireEvent.click(screen.getAllByTestId('template-item-edit-btn')[0]);
      // L'éditeur s'enregistre seul (story 20.27 lot B) : au blur, sans bouton.
      fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Salut A bis' } });
      fireEvent.blur(screen.getByTestId('template-edit-name'));

      await waitFor(() => {
        expect(mockUpdateTemplate).toHaveBeenCalled();
      });
      expect(screen.getByText('Combat B')).toBeInTheDocument();
    });
  });

  describe('Statut', () => {
    it('la pastille bascule le statut ; un template sans statut enregistré est partagé', async () => {
      mockTemplateStore([
        { ...mockTemplates[0], visibility: undefined },
        { ...mockTemplates[1], visibility: 'private' },
      ]);
      render(<TemplateCatalog />);

      const [salut, combat] = screen.getAllByTestId('template-visibility-toggle');
      fireEvent.click(salut);
      await waitFor(() => expect(mockUpdateTemplate).toHaveBeenLastCalledWith('tpl-1', { visibility: 'private' }));
      fireEvent.click(combat);
      await waitFor(() => expect(mockUpdateTemplate).toHaveBeenLastCalledWith('tpl-2', { visibility: 'shared' }));
    });

    it('le filtre de statut survit à un enregistrement de l’éditeur, les filtres de texte non', async () => {
      mockTemplateStore([mockTemplates[0], { ...mockTemplates[1], visibility: 'private' }]);
      render(<TemplateCatalog />);
      fireEvent.change(screen.getByTestId('template-filter-visibility'), { target: { value: 'shared' } });
      fireEvent.change(screen.getByTestId('template-filter-name'), { target: { value: 'Salut' } });
      expect(screen.queryByText('Combat B')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('template-item-edit-btn'));
      fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Salut A bis' } });
      fireEvent.blur(screen.getByTestId('template-edit-name'));

      await waitFor(() => expect(screen.getByTestId('template-filter-name')).toHaveValue(''));
      expect(screen.getByTestId('template-filter-visibility')).toHaveValue('shared');
      expect(screen.queryByText('Combat B')).not.toBeInTheDocument();
    });
  });

  describe('Template filters', () => {
    it('filtre par nom (saisie partielle)', () => {
      render(<TemplateCatalog />);

      fireEvent.change(screen.getByTestId('template-filter-name'), { target: { value: 'salut' } });

      expect(screen.getByText('Salut A')).toBeInTheDocument();
      expect(screen.getByText('Salut C')).toBeInTheDocument();
      expect(screen.queryByText('Combat B')).not.toBeInTheDocument();
      expect(screen.getAllByTestId('template-category-group')).toHaveLength(1);
    });

    it('filtre par catégorie → une section', () => {
      render(<TemplateCatalog />);

      fireEvent.change(screen.getByTestId('template-filter-category'), {
        target: { value: 'Confrontation' },
      });

      expect(screen.getByText('Combat B')).toBeInTheDocument();
      expect(screen.queryByText('Salut A')).not.toBeInTheDocument();
      const groups = screen.getAllByTestId('template-category-group');
      expect(groups).toHaveLength(1);
      expect(groups[0]).toHaveAttribute('data-category', 'Confrontation');
    });

    it('filtre par contexte GDD (ID personnage)', () => {
      render(<TemplateCatalog />);

      fireEvent.change(screen.getByTestId('template-filter-context'), {
        target: { value: 'char-alpha' },
      });

      expect(screen.getByText('Salut A')).toBeInTheDocument();
      expect(screen.queryByText('Combat B')).not.toBeInTheDocument();
      expect(screen.queryByText('Salut C')).not.toBeInTheDocument();
    });

    it('filtre par nom et contexte en ET', () => {
      render(<TemplateCatalog />);

      fireEvent.change(screen.getByTestId('template-filter-name'), { target: { value: 'salut' } });
      fireEvent.change(screen.getByTestId('template-filter-context'), {
        target: { value: 'loc-beta' },
      });

      expect(screen.getByText('Salut C')).toBeInTheDocument();
      expect(screen.queryByText('Salut A')).not.toBeInTheDocument();
      expect(screen.queryByText('Combat B')).not.toBeInTheDocument();
    });

    it('statut seul sans résultat : le rappel des filtres le nomme', () => {
      mockTemplateStore(mockTemplates.map((template) => ({ ...template, visibility: 'shared' as const })));
      render(<TemplateCatalog />);

      fireEvent.change(screen.getByTestId('template-filter-visibility'), { target: { value: 'private' } });

      expect(screen.getByTestId('template-catalog-active-filters')).toHaveTextContent('Filtres : statut « Privés »');
    });

    it('aucun match → liste vide dédiée, pas « Aucun template sauvegardé »', () => {
      render(<TemplateCatalog />);

      fireEvent.change(screen.getByTestId('template-filter-name'), {
        target: { value: 'zzzz-inexistant' },
      });

      expect(screen.getByTestId('template-catalog-no-match')).toHaveTextContent('Aucun résultat');
      expect(screen.getByTestId('mes-templates-filters')).toBeInTheDocument();
      expect(screen.getByTestId('template-catalog-active-filters')).toHaveTextContent(
        'Filtres : nom « zzzz-inexistant »',
      );
      expect(screen.queryByTestId('template-catalog-empty')).not.toBeInTheDocument();
      expect(screen.queryByTestId('template-item')).not.toBeInTheDocument();
    });

    it('ouvre un drawer de filtres en narrow avec cible tactile 44px', () => {
      render(
        <TemplatesNarrowProvider value={true}>
          <TemplateCatalog />
        </TemplatesNarrowProvider>
      );

      expect(screen.queryByTestId('mes-templates-filters')).not.toBeInTheDocument();
      const openBtn = screen.getByTestId('template-filters-open-btn');
      expect(openBtn).toHaveStyle({ minHeight: '44px' });
      fireEvent.click(openBtn);

      const filters = screen.getByTestId('mes-templates-filters');
      expect(filters).toHaveStyle({ flexDirection: 'column' });
      expect(screen.getByTestId('template-filter-name')).toHaveStyle({ minHeight: '44px' });
      expect(screen.getByTestId('narrow-drawer-right')).toBeInTheDocument();
    });

    it('narrow + drawer fermé : les critères actifs restent visibles si aucun match', () => {
      render(
        <TemplatesNarrowProvider value={true}>
          <TemplateCatalog />
        </TemplatesNarrowProvider>
      );

      fireEvent.click(screen.getByTestId('template-filters-open-btn'));
      fireEvent.change(screen.getByTestId('template-filter-name'), {
        target: { value: 'zzzz-inexistant' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Fermer les filtres' }));

      expect(screen.queryByTestId('mes-templates-filters')).not.toBeInTheDocument();
      expect(screen.getByTestId('template-catalog-no-match')).toHaveTextContent('Aucun résultat');
      expect(screen.getByTestId('template-catalog-active-filters')).toHaveTextContent(
        'Filtres : nom « zzzz-inexistant »',
      );
    });
  });

  describe('Suggestions et A/B', () => {
    it('invité : les deux restent, sans statut, édition ni suppression', () => {
      authState.user = { id: 'g', username: 'invité', role: 'guest' };
      render(<TemplateCatalog />);
      expect(screen.getByTestId('suggestions-open-btn')).toBeInTheDocument();
      expect(screen.getByTestId('ab-test-open-btn')).toBeInTheDocument();
      expect(screen.queryByTestId('template-item-edit-btn')).not.toBeInTheDocument();
      expect(screen.queryByTestId('template-item-delete-btn')).not.toBeInTheDocument();
    });

    it('les suggestions portent sur la fiche de la scène ouverte', async () => {
      useGraphStore.setState({
        scene: {
          npcs: [{ name: 'Uresaïr' }],
          pc: { name: 'Voknir' },
          place: { name: 'La Forge' },
          brief: 'Une confrontation tendue.',
          linkedEntries: [],
        } as never,
      });
      vi.mocked(suggestTemplatesApi).mockResolvedValueOnce([
        { source: 'custom', id: 'tpl-1', name: 'Salut A', score: 80, reasons: ['Personnage'], relation: 'owned' } as never,
      ]);
      render(<TemplateCatalog />);
      fireEvent.click(screen.getByTestId('suggestions-open-btn'));
      expect(await screen.findByTestId('suggestion-item')).toBeInTheDocument();
      expect(suggestTemplatesApi).toHaveBeenCalledWith({
        instructions: 'Une confrontation tendue.',
        sceneType: '',
        characters: ['Voknir', 'Uresaïr'],
        locations: ['La Forge'],
      });

      fireEvent.click(screen.getByTestId('suggestions-close-btn'));
      expect(screen.queryByTestId('template-suggestions-modal')).not.toBeInTheDocument();
    });
  });
});
