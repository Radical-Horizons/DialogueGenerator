import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

const WHOLE_GRAPH_STORE = {
  selector: 'CallExpression[callee.name="useGraphStore"][arguments.length=0]',
  message:
    'Abonne à tout le store : le composant se redessine à chaque frappe. Prendre des champs par sélecteur (`useShallow` à plusieurs) ; dans un geste, lire `useGraphStore.getState()`.',
}

const HOVER_CLASSES =
  '`dg-menu-item`, `dg-list-row`, `dg-tinted-row`, `dg-label-btn`, `dg-segment`, `dg-btn-primary`, `dg-btn-danger`, ou le `<button>` nu'

const HOVER_IN_JS = [
  // Le style de l'élément de l'événement, quelle que soit l'écriture : affectation, `setProperty`, `Object.assign`.
  'MemberExpression[property.name="style"] MemberExpression[property.name=/^(currentTarget|target)$/]',
  'JSXAttribute[name.name=/^on(Mouse(Enter|Leave|Over|Out)|Pointer(Enter|Leave)|Focus|Blur)$/] :matches(AssignmentExpression > MemberExpression.left, CallExpression > MemberExpression.callee[property.name=/^(set|remove)Property$/]) > MemberExpression.object[property.name="style"]',
].map((selector) => ({
  selector,
  message: `Survol ou focus écrit en JavaScript : la valeur reste collée après un rendu. Poser une classe de \`src/interactions.css\` (${HOVER_CLASSES}).`,
}))

const NO_FOCUS_RING = {
  selector: 'Property[key.name="outline"] :matches(Literal[value="none"], Literal[value=0])',
  message:
    "Retire l'anneau de focus du clavier. Un panneau en `tabIndex={-1}` prend `dg-focus-panel`, un champ dont la boîte dit le focus `dg-bare-field`, une recherche `dg-search-field` (`src/interactions.css`).",
}

const RAW_LAYER = {
  // Descendants, pas enfants directs : la valeur se cache aussi dans une condition, un repli ou un défaut de prop.
  selector:
    ':matches(Property[key.name="zIndex"], JSXAttribute[name.name="zIndex"], VariableDeclarator[id.name=/zIndex|_Z(_|$)/i], AssignmentExpression[left.property.name="zIndex"]) Literal[value>=10]',
  message:
    'Couche écrite en nombre : prendre `layer.<nom>` (`src/theme/layers.ts`), la seule échelle. Un ordre local à un bloc reste sous 10.',
}

const FILLED_BACKGROUND =
  'Property[key.name=/^background(Color)?$/] MemberExpression:matches([object.name="redesignAccent"][property.name="fill"], [property.name="background"][object.property.name=/^(primary|danger)$/][object.object.property.name="button"])'

const HAND_MADE_FILLED_BUTTON = [
  // Dans le `style` d'un `<button>`, ou dans un style nommé hors du JSX. Une case cochée, une pastille restent libres.
  `JSXOpeningElement[name.name="button"] ${FILLED_BACKGROUND}`,
  `${FILLED_BACKGROUND}:not(JSXOpeningElement *)`,
].map((selector) => ({
  selector,
  message:
    'Bouton plein dessiné à la main : son fond en ligne efface le survol. Poser `dg-btn-primary` ou `dg-btn-danger` (`src/interactions.css`) et ne garder que les dimensions dans `style`.',
}))

const RESTRICTED_SYNTAX = [WHOLE_GRAPH_STORE, ...HOVER_IN_JS, NO_FOCUS_RING, RAW_LAYER]

const MAX_COMPONENT_LINES = 300

const componentSize = (max) => ({
  // Lignes de code : ni commentaire ni ligne vide, pour ne jamais faire supprimer une explication.
  'max-lines-per-function': ['error', { max, skipComments: true, skipBlankLines: true }],
})

/** Composants encore au-dessus, plafonnés à leur taille de décembre 2026 : le plafond baisse, puis la ligne part. */
const OVERSIZED_COMPONENTS = {
  'src/components/scene/script/ScriptView.tsx': 400,
  'src/components/scene/shell/SceneShell.tsx': 357,
  'src/components/scene/SceneBriefField.tsx': 315,
  'src/components/scene/play/PlayRail.tsx': 308,
}

const APP_SOURCES = ['src/**/*.{ts,tsx}']
const TEST_SOURCES = ['**/*.test.{ts,tsx}', 'src/__tests__/**']

export default tseslint.config(
  // Écrit par `npm run api:contract`, vérifié par `tsc`.
  { ignores: ['dist', 'node_modules', 'src/api/generated'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'no-restricted-properties': [
        'error',
        {
          object: 'crypto',
          property: 'randomUUID',
          message: 'Absent sur une page ouverte en http par adresse IP : `randomUuid` (`utils/randomId.ts`).',
        },
      ],
    },
  },
  {
    files: APP_SOURCES,
    ignores: TEST_SOURCES,
    rules: {
      'no-restricted-syntax': ['error', ...RESTRICTED_SYNTAX, ...HAND_MADE_FILLED_BUTTON],
    },
  },
  {
    // Le dernier bouton plein dessiné à la main : cette dérogation part avec lui.
    files: ['src/components/graph/GraphContextDroppingPanel.tsx'],
    rules: { 'no-restricted-syntax': ['error', ...RESTRICTED_SYNTAX] },
  },
  { files: ['src/**/*.tsx'], ignores: TEST_SOURCES, rules: componentSize(MAX_COMPONENT_LINES) },
  ...Object.entries(OVERSIZED_COMPONENTS).map(([file, max]) => ({ files: [file], rules: componentSize(max) })),
  {
    // Une seule direction : les composants lisent les stores, les hooks et les utilitaires.
    files: ['src/{store,hooks,utils,api,types,theme}/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/components/**', '@/components/**'],
              message:
                'Un store, un hook ou un utilitaire ne dépend pas des composants : sortir la logique partagée vers `utils/`, `store/` ou `types/`.',
            },
          ],
        },
      ],
    },
  },
  { files: ['src/store/**/*.ts'], ignores: ['**/*.test.ts'], rules: storeSize(400) },
  // Stores encore au-dessus, plafonnés à leur taille de décembre 2026 : le plafond baisse, puis la ligne part.
  ...Object.entries({
    'src/store/slices/persistenceSlice.ts': 894,
    'src/store/slices/generationSlice.ts': 770,
    'src/store/sceneLotStore.ts': 546,
    'src/store/editJournalStore.ts': 534,
    'src/store/contextConfigStore.ts': 484,
    'src/store/slices/edgeSlice.ts': 407,
    'src/store/rewriteStore.ts': 403,
  }).map(([file, max]) => ({ files: [file], rules: storeSize(max) })),
)

/** Lignes de code : ni commentaire ni ligne vide, pour ne jamais faire supprimer une explication. */
function storeSize(max) {
  return { 'max-lines': ['error', { max, skipComments: true, skipBlankLines: true }] }
}
