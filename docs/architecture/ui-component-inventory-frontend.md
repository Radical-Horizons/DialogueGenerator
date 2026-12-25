# UI Component Inventory - Frontend

## Component Organization

Components are organized by feature domain in `frontend/src/components/`.

## Component Categories

### Authentication (`auth/`)
- **LoginForm.tsx**: User login form with email/password

### Context (`context/`)
- **ContextDetail.tsx**: Detailed view of a GDD record (Fiches screen, record preview)
- **ContextSuggestionsPanel.tsx**, **ContextRelevancePanel.tsx**, **ContextUsagePanel.tsx**, **ContextComparisonView.tsx**, **ContextOptimizeModal.tsx**: tools of the scene Context drawer
- **ContextRulesEditor.tsx**: context rules (scene drawer, « Actions ▾ », Réglages)
- **GddEntityHistoryViewer.tsx**: history of a record

### Settings (`settings/`)
- **SettingsPage.tsx**: `/reglages?section=modeles|notion|raccourcis|compte` screen (story 20.27), replaces the former Options modal; header, status bar (save state, MODÈLE), palette
- **SettingsSectionsColumn.tsx**: 252 px left column — the four sections (mono subtitles: model, fiche count or REPRISE) and the links around the scenes
- **SettingsBlock.tsx**: one titled block of a section (mono title under a hairline); shared styles in `settingsStyles.ts`
- **SettingsModelsSection.tsx**: default model, LLM budget, prompt organisation and preview, Prompts, Usage IA, generation logs
- **SettingsNotionSection.tsx**: Notion sync (with resume banner), Contexte, Métadonnées, Vocabulaire & Guides, Réinitialiser
- **SettingsShortcutsSection.tsx**: `GENERAL_SHORTCUTS` table (CTRL, ÉCHAP, MAJ+TAB…); readable by guests
- **SettingsAccountSection.tsx**: username, change password, Administration (active admin only), Déconnexion
- **utils/settingsModel.ts**: sections, `settingsHref`, `resolveSettingsSection`, `settingsSaveLabel`, `validateQuota` — single source of the links; `hooks/useOpenSettings.ts` saves the open graph before navigating there
- **BudgetSettings.tsx**: monthly LLM quota, saved on its own (800 ms after the last valid keystroke, on blur, and on unmount — the outcome still reaches the status bar); only the latest request's answer counts

### Generation settings, templates and Notion sync (`generation/`)
- **ModelSelector.tsx**: default model
- **PromptsTab.tsx**, **StructuredPromptView.tsx**: prompt preview
- **ContextFieldSelector.tsx**: fields sent for each category
- **VocabularyGuidesTab.tsx**: vocabulary and narrative guides
- **DialogueFlagsPanel.tsx**: flags of the dialogue
- **TemplateCatalog.tsx**, **TemplateCatalogRow.tsx**, **TemplateCreatorModal.tsx**, **TemplateEditorModal.tsx**, **TemplateSuggestionsModal.tsx**, **TemplateABTestingModal.tsx**, **ABTreeReading.tsx**: templates (Profils d'auteur) and A/B trials
- **GddNotionSync*.tsx**: Notion sync
- **GenerationOptionsColumns.tsx**: side-by-side options of a line

### Scene (`scene/`)
- **shell/**: `/scene` screen — home (`SceneHome`), binder, Context drawer, status bar, palette, `RootRedirect` for `/`
- **slot/**, **lot/**, **rewrite/**, **versions/**, **discussion/**, **mechanics/**, **links/**, **play/**: writing slot and options, batch, rewriting, versions, AI discussion, mechanics, links, Play view
- **SceneSheetBar.tsx**: scene sheet

### Graph Editor (`graph/`)
- **GraphEditor.tsx**: Main graph editor component
- **GraphCanvas.tsx**: Graph canvas with ReactFlow
- **GraphEditorHeader.tsx**: graph tools above the canvas; undo, redo and « Actions ▾ » in the scene view bar
- **nodes/TextCardNode.tsx**: card of a line, where everything is written
- **conditions/ConditionEditor.tsx**, **effects/EffectEditor.tsx**, **AttributeSkillTestEditor.tsx**: editors opened from the mechanics chips
- **nodes/DialogueNode.tsx**: Dialogue node component
- **nodes/EndNode.tsx**: End node component
- **nodes/TestNode.tsx**: Test node component

### Layout (`layout/`)
- **MainLayout.tsx**: Main application layout
- **Header.tsx**: Application header
- **NarrowOverlayDrawer.tsx**: Right-hand drawer on narrow screens

### Shared Components (`shared/`)
- **Combobox.tsx**: searchable list, open while mounted (« Relier à… »)
- **CommandPalette.tsx**: Command palette (Cmd+K)
- **ConfirmDialog.tsx**: Confirmation dialog
- **ErrorBoundary.tsx**: React error boundary
- **ShortcutsSheet.tsx**: Keyboard shortcuts help (`?`)
- **Select.tsx**: Select dropdown component
- **Tabs.tsx**: Tab component
- **Toast.tsx**: Toast notification
- **Tooltip.tsx**: Tooltip component

### Unity Dialogues (`unityDialogues/`)
- **DialogueBatchDialogs.tsx**, **BatchExportToolbar.tsx**, **BatchValidationModal.tsx**: selection of scenes on the home screen
- **DialogueListContextMenu.tsx**: menu of a scene
- **CollectionDialogs.tsx**: create, edit and delete a collection
- **DialogueMetadataPanel.tsx**, **DialogueSharingModal.tsx**, **DialoguePermissionsPanel.tsx**: metadata, sharing, permissions
- **ExportPreviewModal.tsx**, **ExportLogsPanel.tsx**, **DownloadExportOptionsPanel.tsx**: Unity export

### Usage Tracking (`usage/`)
- **UsageDashboard.tsx**: Usage statistics dashboard
- **UsageSummary.tsx**: Budget row, period figures and month chart
- **UsageDurationTables.tsx**: Durations by action type and by model
- **UsageHistoryTable.tsx**: Usage history table

## Component Patterns

### State Management
- Components use Zustand stores for global state
- Local state via React hooks for component-specific state
- React Query for server state caching

### Styling
- CSS modules or inline styles (to be verified)
- Theme system via `theme.ts`

### Testing
- Components with `.test.tsx` files use Vitest + React Testing Library
- Test files co-located with components

### Type Safety
- All components use TypeScript
- Props typed with interfaces
- API types in `types/api.ts`

## Component Hierarchy

```
SceneShell (/scene)
├── SceneHome
├── SceneSheetBar
├── ScriptView
├── GraphEditor
│   └── GraphCanvas
├── PlayView
└── SceneStatusBar
```

## Reusable Components

Most reusable components are in `shared/`:
- Form components (Select, Combobox)
- Feedback components (Toast, ConfirmDialog)
- Layout components (Tabs)
- Utility components (CommandPalette, ErrorBoundary)
