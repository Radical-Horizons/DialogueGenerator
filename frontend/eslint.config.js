import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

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
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}', 'src/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.name="useGraphStore"][arguments.length=0]',
          message:
            'Abonne à tout le store : le composant se redessine à chaque frappe. Prendre des champs par sélecteur (`useShallow` à plusieurs) ; dans un geste, lire `useGraphStore.getState()`.',
        },
      ],
    },
  },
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
