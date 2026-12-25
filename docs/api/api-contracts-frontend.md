# API Contracts - Frontend API Client

## Overview
The frontend uses a centralized API client (`frontend/src/api/client.ts`) that wraps Axios with authentication interceptors and error handling.

## Base Configuration
- **Base URL**: Configured via `VITE_API_BASE_URL` or defaults to proxy in dev (`/api`)
- **Timeout**: 30 seconds (default), 5 minutes for LLM generation
- **Authentication**: JWT tokens via `Authorization: Bearer <token>` header
- **Token Refresh**: Automatic via httpOnly cookie refresh token

## API Client Modules

### `client.ts`
Core Axios instance with:
- Request interceptor: Adds JWT token from localStorage
- Response interceptor: Handles 401 errors and automatic token refresh
- Error handling: Network errors, connection refused, etc.

### `auth.ts`
Authentication API calls:
- `login(email, password)`: User login
- `refreshToken()`: Refresh access token
- `getCurrentUser()`: Get authenticated user info
- `logout()`: User logout

### `context.ts`
Context/GDD data API calls:
- `getCharacters(page?, pageSize?)`: List characters
- `getCharacter(name)`: Get specific character
- `getLocations(page?, pageSize?)`: List locations
- `getLocation(name)`: Get specific location
- `getItems()`: List items
- `getItem(name)`: Get specific item
- `getSpecies()`: List species
- `getSpecies(name)`: Get specific species
- `getCommunities()`: List communities
- `getCommunity(name)`: Get specific community
- `getRegions()`: List regions
- `getSubLocations()`: List sub-locations
- `getLinkedElements(request)`: Get linked elements
- `buildContext(request)`: Build context summary

### `dialogues.ts`
Dialogue generation API calls:
- `createGenerationJob(request)`, `cancelGenerationJob(jobId)`: opening line of an empty scene, streamed
- `estimateTokens(request)`: Estimate token count
- `previewPrompt(request)`: Preview full prompt
- `previewUnityDialogueExport(documentId)`, `downloadUnityDialogue(…)`: Unity file of a scene
- `batchExportUnityDialogues`, `batchPreviewUnityDialogues`, `batchDownloadUnityDialogues`: same for a selection

### `graph.ts`
Graph editor API calls:
- `validateGraph`, `validateSchema`, `validateLoreExplicit`: structure, Unity schema and lore checks
- `saveGraphAndWrite(request)`, `previewGraphExport(request)`: export of a graph never saved
- `estimateCost`, `previewPrompt`, `generateNode`: generation (streamed jobs in `graphGenerationJobs.ts`, scene batches in `sceneLots.ts`)
- `acceptNode`, `rejectNode`, `getNodePrompt`: review of a generated line

### `vocabulary.ts`
Vocabulary API calls:
- `getVocabulary()`, `syncVocabulary()`, `getVocabularyStats()`: vocabulary, read from Notion
- `getNarrativeGuides()`, `syncNarrativeGuides()`: narrative guides, read from Notion

### `flags.ts`
Game mechanics flags API calls:
- `listFlags()`: List available flags

### `gameSystemsIntegration.ts`
Game systems catalogue (FR94):
- `getGameSystemsIntegrationCatalog()`: `GET /api/v1/mechanics/systems/integration`

### `documents.ts`
Canonical document persistence and preview:
- `getDocument(documentId)`: `GET /api/v1/documents/{id}`
- `putDocument(documentId, request)`: `PUT /api/v1/documents/{id}` (includes social diagnostics in validation report)
- `getLayout(documentId)`: `GET /api/v1/documents/{id}/layout`
- `putLayout(documentId, request)`: `PUT /api/v1/documents/{id}/layout`

The Play view computes the preview in the browser (`graphViewStore.previewGameSystemsState`), without a request.

### `unityDialogues.ts`
Unity dialogue file management:
- `listUnityDialogues(params)`: List dialogue files
- `getUnityDialogue(filename)`: Get file content
- `deleteUnityDialogue(filename)`: Delete file

### `documents.ts`
Canonical document API (optimistic locking, Epic 9 preview):
- `getDocument(documentId)`: Load document + `schemaVersion` + `revision`
- `putDocument(documentId, body)`: Persist document (`validationMode`: `draft` \| `export`)
- `getLayout(documentId)`: Load layout sidecar + `revision`
- `putLayout(documentId, body)`: Persist layout sidecar

Uses `API_TIMEOUTS.DOCUMENT_IO` for I/O-heavy calls. Types: `frontend/src/types/documents.ts`.

### `llmUsage.ts`
LLM usage tracking:
- `getUsageStatistics(…)`: Get usage statistics
- `getUsageHistory(params)`: Get detailed history

### `config.ts`
Configuration API calls:
- `listLLMModels()`: Get available LLM models
- `getDefaultSystemPrompt()`: Get the server system prompt
- `getContextFields(elementType)`, `getFieldSuggestions(…)`, `getDefaultFieldConfig()`, `invalidateContextFieldsCache()`: fields sent for each GDD category
- `previewContext(…)`: Preview of a context with chosen fields
- `getTemplateFilePaths()`: Paths of the prompt template files

## Error Handling

All API calls may throw:
- `AxiosError`: Network or HTTP errors
- Automatic retry on 401 with token refresh
- Connection errors logged in dev mode only

## Timeouts

- **Default**: 30 seconds
- **LLM Generation**: 5 minutes (`API_TIMEOUTS.LLM_GENERATION`)
