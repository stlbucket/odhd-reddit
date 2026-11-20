import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // web/, tools/, test/ and reddit/ hold the original prototype (classic scripts) and its node tools: the reference until the port matches.
  { ignores: ['dist', 'dist-smoke', 'node_modules', 'public/decoders', 'coverage', 'web', 'tools', 'test', 'reddit'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.ts'],
    languageOptions: { ecmaVersion: 2022, globals: { ...globals.browser } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // Game code must be deterministic in smoke mode: use the seeded RNG (src/core/rng.ts).
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded RNG from src/core/rng.ts.' },
      ],
    },
  },
  {
    extends: [js.configs.recommended],
    files: ['**/*.{js,mjs}'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: { ...globals.node } },
  },
  { files: ['vite.config.ts', 'tests/**/*.ts'], languageOptions: { globals: { ...globals.node } } },
  {
    // src/game/sim/: the prototype's simulation (web/sheep/lib/*.js) ported verbatim to TypeScript
    // modules. Loosely typed for now (`any` where the prototype keeps ad-hoc state), and left as
    // written rather than restyled, so the code stays line-for-line comparable with the prototype.
    // The Math.random ban above still applies here.
    files: ['src/game/sim/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-this-alias': 'off',
      'prefer-const': 'off',
    },
  },
);
