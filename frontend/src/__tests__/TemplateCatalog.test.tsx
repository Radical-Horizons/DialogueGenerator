/**
 * Catalogue des templates (Profils › Templates).
 */
import { describe, it, expect, vi, beforeEach, Mock } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import { TemplateCatalog } from '../components/generation/TemplateCatalog';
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

/** Choisit une ligne ; ses actions sont dans le détail. */
function selectRow(name: string): HTMLElement {
  const row = screen
    .getAllByTestId('template-item')
    .find((el) => el.getAttribute('data-template-name') === name);
  expect(row).toBeDefined();
  fireEvent.click(row as HTMLElement);
  return screen.getByTestId('template-detail');
}

const rowNames = () => screen.queryAllByTestId('template-item').map((el) => el.getAttribute('data-template-name'));
const search = (query: string) =>
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filtrer les templates' }), { target: { value: query } });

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

  function mockTemplateStore(templates: Template[] = mockTemplates, isLoading = false): void {
    const state = {
      templates,
      prebuiltTemplates: [] as PrebuiltTemplate[],
      isLoading,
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
        error: 'Templates illisibles : serveur injoignable.',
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

      render(<TemplateCatalog stacked={false} />);

      expect(screen.getByTestId('mes-templates-error')).toHaveTextContent(
        'Templates illisibles : serveur injoignable.'
      );
      mockLoadTemplates.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
      expect(mockLoadTemplates).toHaveBeenCalledOnce();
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
      render(<TemplateCatalog stacked={false} />);

      const ligne = screen
        .getAllByTestId('template-item')
        .find((el) => el.getAttribute('data-template-name') === 'Négociation collègue');

      expect(ligne).toBeDefined();
      expect(ligne).toHaveAttribute('data-catalogue-badge', 'partagé');

      // Ce qui est partagé appartient à l'équipe qui le voit : elle l'édite. Un verrou
      // de propriété par-dessus rendait la moitié de la liste inerte, admin compris.
      const detail = within(selectRow('Négociation collègue'));
      expect(detail.getByRole('button', { name: 'Éditer' })).toBeEnabled();
      expect(detail.getByRole('button', { name: 'Supprimer' })).toBeEnabled();
      expect(detail.getByRole('group', { name: 'Statut du template' })).toBeInTheDocument();
    });

    it('groupe les templates par catégorie dans la liste unique', () => {
      render(<TemplateCatalog stacked={false} />);

      // Plus de titre de section : la visibilité est un statut, pas un découpage.
      expect(screen.queryByText('Mes templates')).not.toBeInTheDocument();
      expect(screen.queryByText('Templates pré-built')).not.toBeInTheDocument();
      expect(screen.getByTestId('template-catalog')).toBeInTheDocument();
      const groups = screen.getAllByTestId('template-category-group');
      expect(groups).toHaveLength(2);
      expect(groups[0]).toHaveAttribute('data-category', 'Confrontation');
      expect(groups[1]).toHaveAttribute('data-category', 'Salutation');
      expect(groups[1]).toHaveTextContent('SALUTATION · 2');
      expect(rowNames()).toEqual(['Combat B', 'Salut A', 'Salut C']);
      for (const row of screen.getAllByTestId('template-item')) expect(row).toHaveTextContent('PARTAGÉ16/08/26');
    });

    it('une ligne choisie ouvre son détail, sans emoji ni champ vide', () => {
      render(<TemplateCatalog stacked={false} />);
      expect(screen.getByTestId('template-empty-detail')).toBeInTheDocument();

      const detail = selectRow('Salut A');
      expect(within(detail).getByRole('heading', { name: 'Salut A' })).toBeInTheDocument();
      expect(within(detail).getByText('Première rencontre')).toBeInTheDocument();
      expect(within(detail).getByTestId('template-item-modified')).toHaveTextContent(/Modifié le 16\/08\/2026/i);
      expect(within(detail).getAllByRole('term').map((el) => el.textContent)).toEqual(['PERSONNAGES', 'LIEU', 'BRIEF']);
      expect(within(detail).getAllByRole('definition').map((el) => el.textContent)).toEqual([
        'char-alpha',
        'loc-alpha',
        'Brief A',
      ]);
      expect(screen.getByRole('button', { current: true })).toHaveAttribute('data-template-name', 'Salut A');

      expect(within(selectRow('Combat B')).getAllByRole('term').map((el) => el.textContent)).toEqual([
        'PERSONNAGES',
        'BRIEF',
      ]);
      expect(screen.getByTestId('template-catalog')).not.toHaveTextContent(/[👋⚔🙂]|—/u);
    });

    it('colonnes empilées : le détail s’ouvre sous sa ligne et s’y referme, cibles de 44 px', () => {
      render(<TemplateCatalog stacked />);
      expect(screen.queryByTestId('template-empty-detail')).not.toBeInTheDocument();

      const detail = selectRow('Salut A');
      const row = screen.getByRole('button', { name: /^Salut A/ });
      expect(row).toHaveAttribute('aria-expanded', 'true');
      expect(row.closest('li')).toContainElement(detail);
      expect(row).toHaveStyle({ minHeight: '44px' });
      expect(within(detail).getByRole('button', { name: 'Éditer' })).toHaveStyle({ minHeight: '44px' });
      expect(screen.getByTestId('template-filter-query')).toHaveStyle({ height: '44px' });

      fireEvent.click(row);
      expect(row).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('template-detail')).not.toBeInTheDocument();
    });

    it('pendant la première lecture, la liste ne se dit pas vide', () => {
      mockTemplateStore([], true);
      render(<TemplateCatalog stacked={false} />);
      expect(screen.getByTestId('template-catalog-empty')).toHaveTextContent('Chargement des templates…');
    });

    it('ouvre l’éditeur prérempli au clic Éditer', () => {
      render(<TemplateCatalog stacked={false} />);

      selectRow('Salut A');
      fireEvent.click(screen.getByTestId('template-item-edit-btn'));

      expect(screen.getByTestId('template-editor-modal')).toBeInTheDocument();
      expect(screen.getByTestId('template-edit-name')).toHaveValue('Salut A');
      expect(screen.getByTestId('template-edit-instructions')).toHaveValue('Brief A');
    });

    it('annuler la suppression laisse l’item', () => {
      render(<TemplateCatalog stacked={false} />);

      selectRow('Salut A');
      fireEvent.click(screen.getByTestId('template-item-delete-btn'));
      expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));

      expect(mockDeleteTemplate).not.toHaveBeenCalled();
      expect(rowNames()).toContain('Salut A');
    });

    it('confirmer la suppression appelle deleteTemplate', async () => {
      render(<TemplateCatalog stacked={false} />);

      selectRow('Salut A');
      fireEvent.click(screen.getByTestId('template-item-delete-btn'));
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

      render(<TemplateCatalog stacked={false} />);

      selectRow('Salut A');
      fireEvent.click(screen.getByTestId('template-item-delete-btn'));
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
      render(<TemplateCatalog stacked={false} />);

      search('Salut A');
      expect(rowNames()).not.toContain('Combat B');

      selectRow('Salut A');
      fireEvent.click(screen.getByTestId('template-item-edit-btn'));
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
    it('le détail change le statut ; un template sans statut enregistré est partagé', async () => {
      mockTemplateStore([
        { ...mockTemplates[0], visibility: undefined },
        { ...mockTemplates[1], visibility: 'private' },
      ]);
      render(<TemplateCatalog stacked={false} />);

      let detail = within(selectRow('Salut A'));
      expect(detail.getByRole('button', { name: 'PARTAGÉ' })).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(detail.getByRole('button', { name: 'PARTAGÉ' }));
      expect(mockUpdateTemplate).not.toHaveBeenCalled();
      fireEvent.click(detail.getByRole('button', { name: 'PRIVÉ' }));
      await waitFor(() => expect(mockUpdateTemplate).toHaveBeenLastCalledWith('tpl-1', { visibility: 'private' }));

      detail = within(selectRow('Combat B'));
      expect(detail.getByText('Visible de vous seul.')).toBeInTheDocument();
      fireEvent.click(detail.getByRole('button', { name: 'PARTAGÉ' }));
      await waitFor(() => expect(mockUpdateTemplate).toHaveBeenLastCalledWith('tpl-2', { visibility: 'shared' }));
    });

    it('la puce de statut survit à un enregistrement de l’éditeur, la recherche non', async () => {
      mockTemplateStore([mockTemplates[0], { ...mockTemplates[1], visibility: 'private' }]);
      render(<TemplateCatalog stacked={false} />);
      fireEvent.click(screen.getByRole('button', { name: 'PARTAGÉS 1' }));
      search('Salut');
      expect(rowNames()).toEqual(['Salut A']);

      selectRow('Salut A');
      fireEvent.click(screen.getByTestId('template-item-edit-btn'));
      fireEvent.change(screen.getByTestId('template-edit-name'), { target: { value: 'Salut A bis' } });
      fireEvent.blur(screen.getByTestId('template-edit-name'));

      await waitFor(() => expect(screen.getByTestId('template-filter-query')).toHaveValue(''));
      expect(screen.getByTestId('template-filter-shared')).toHaveAttribute('aria-pressed', 'true');
      expect(rowNames()).toEqual(['Salut A']);
    });

    it('un template sorti de la puce choisie garde son détail ouvert', () => {
      mockTemplateStore([mockTemplates[0], { ...mockTemplates[1], visibility: 'private' }]);
      render(<TemplateCatalog stacked={false} />);
      selectRow('Combat B');
      fireEvent.click(screen.getByRole('button', { name: 'PARTAGÉS 1' }));
      expect(rowNames()).toEqual(['Salut A']);
      expect(screen.getByTestId('template-detail')).toHaveAttribute('data-template-name', 'Combat B');
    });
  });

  describe('Lignes', () => {
    it('le survol est à la classe : aucun fond en ligne, la ligne choisie est marquée', () => {
      render(<TemplateCatalog stacked={false} />);
      selectRow('Salut A');
      const rows = screen.getAllByTestId('template-item');
      for (const row of rows) {
        expect(row).toHaveClass('dg-list-row');
        expect(row.style.background).toBe('');
        expect(row).toHaveAttribute('data-selected', String(row.dataset.templateName === 'Salut A'));
      }
    });

    it('empilées : un statut changé sous une puce garde la ligne et son détail', () => {
      const own = [mockTemplates[0], { ...mockTemplates[1], visibility: 'private' as const }];
      mockTemplateStore(own);
      const { rerender } = render(<TemplateCatalog stacked />);
      fireEvent.click(screen.getByRole('button', { name: 'PARTAGÉS 1' }));
      selectRow('Salut A');

      mockTemplateStore([{ ...own[0], visibility: 'private' }, own[1]]);
      rerender(<TemplateCatalog stacked />);
      expect(rowNames()).toEqual(['Salut A']);
      expect(screen.getByTestId('template-detail')).toHaveAttribute('data-template-name', 'Salut A');

      // La puce suivante relit la liste.
      fireEvent.click(screen.getByRole('button', { name: 'PRIVÉS 2' }));
      expect(rowNames()).toEqual(['Combat B', 'Salut A']);
      expect(screen.queryByTestId('template-detail')).toBeNull();
    });
  });

  describe('Recherche', () => {
    it.each([
      ['le nom, sans casse', 'salut', ['Salut A', 'Salut C']],
      ['la catégorie', 'Confrontation', ['Combat B']],
      ['la description, sans accents', 'premiere', ['Salut A']],
      ['un personnage', 'char-alpha', ['Salut A']],
      ['un nom et un lieu', 'salut loc-beta', ['Salut C']],
    ])('trouve par %s', (_libelle, query, expected) => {
      render(<TemplateCatalog stacked={false} />);
      search(query);
      expect(rowNames()).toEqual(expected);
      expect(screen.getAllByTestId('template-category-group')).toHaveLength(1);
    });

    it('aucun résultat : la recherche et le statut sont rappelés, « Tout afficher » les retire', () => {
      render(<TemplateCatalog stacked={false} />);
      search('zzzz-inexistant');
      expect(screen.getByTestId('template-catalog-no-match')).toHaveTextContent('Aucun template pour « zzzz-inexistant ».');
      expect(screen.queryByTestId('template-catalog-empty')).not.toBeInTheDocument();
      expect(rowNames()).toEqual([]);

      fireEvent.click(screen.getByRole('button', { name: 'PRIVÉS 0' }));
      expect(screen.getByTestId('template-catalog-no-match')).toHaveTextContent(
        'Aucun template privé pour « zzzz-inexistant ».',
      );
      search('');
      expect(screen.getByTestId('template-catalog-no-match')).toHaveTextContent('Aucun template privé.');

      fireEvent.click(screen.getByRole('button', { name: 'Tout afficher' }));
      expect(rowNames()).toHaveLength(3);
      expect(screen.getByRole('button', { name: 'TOUS 3' })).toHaveAttribute('aria-pressed', 'true');
    });
  });

  describe('Suggestions et A/B', () => {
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
      render(<TemplateCatalog stacked={false} />);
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
