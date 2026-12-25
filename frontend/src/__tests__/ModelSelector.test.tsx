/**
 * Tests pour ModelSelector
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ModelSelector } from '../components/generation/ModelSelector';

// Mock du store
const mockUseLLMStore = vi.fn();
vi.mock('../store/llmStore', () => ({
  useLLMStore: () => mockUseLLMStore(),
}));

describe('ModelSelector', () => {
  const mockSetModel = vi.fn();
  const mockLoadModels = vi.fn();

  const mockAvailableModels = [
    {
      api_identifier: 'gpt-5.6-terra',
      display_name: 'GPT-5.6 Terra',
      client_type: 'openai',
    },
    {
      api_identifier: 'gpt-5.6-sol',
      display_name: 'GPT-5.6 Terra Pro',
      client_type: 'openai',
    },
    {
      api_identifier: 'labs-mistral-small-creative',
      display_name: 'Mistral Small Creative',
      client_type: 'mistral',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseLLMStore.mockReturnValue({
      model: 'gpt-5.6-terra',
      availableModels: mockAvailableModels,
      setModel: mockSetModel,
      loadModels: mockLoadModels,
    });
  });

  it('should render model selector', () => {
    render(<ModelSelector />);

    // Vérifier que le sélecteur est affiché (par son id)
    const select = screen.getByRole('combobox');
    expect(select).toBeInTheDocument();
  });

  it('should display current model', () => {
    render(<ModelSelector />);

    // Vérifier que le modèle actuel est dans le select
    const select = screen.getByRole('combobox');
    expect(select).toBeInTheDocument();
    expect(select).toHaveValue('gpt-5.6-terra');
  });

  it('should group models by provider', () => {
    render(<ModelSelector />);

    const select = screen.getByRole('combobox');
    const optgroups = select.querySelectorAll('optgroup');
    expect(optgroups.length).toBeGreaterThan(0);
    expect(screen.getByText('GPT-5.6 Terra')).toBeInTheDocument();
    expect(screen.getByText('Mistral Small Creative')).toBeInTheDocument();
  });

  it('should change model on selection', async () => {
    render(<ModelSelector />);

    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'labs-mistral-small-creative' } });

    await waitFor(() => {
      expect(mockSetModel).toHaveBeenCalledWith('labs-mistral-small-creative');
    });
  });

  it('should load models on mount', () => {
    render(<ModelSelector />);

    // Vérifier que loadModels a été appelé
    expect(mockLoadModels).toHaveBeenCalledOnce();
  });

  it('should handle empty model list', () => {
    mockUseLLMStore.mockReturnValue({
      model: 'gpt-5.6-terra',
      availableModels: [],
      setModel: mockSetModel,
      loadModels: mockLoadModels,
    });

    render(<ModelSelector />);

    // Le composant doit gérer le cas où aucun modèle n'est disponible - le select doit être présent mais vide
    const select = screen.getByRole('combobox');
    expect(select).toBeInTheDocument();
  });

  it('should display the Mistral model', () => {
    mockUseLLMStore.mockReturnValue({
      model: 'labs-mistral-small-creative',
      availableModels: mockAvailableModels,
      setModel: mockSetModel,
      loadModels: mockLoadModels,
    });

    render(<ModelSelector />);

    expect(screen.getByText(/Mistral Small Creative/i)).toBeInTheDocument();
  });
});
