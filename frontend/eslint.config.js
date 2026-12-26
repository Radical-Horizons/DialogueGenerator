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
)
