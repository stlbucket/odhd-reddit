import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // web/, tools/, test/ and reddit/ hold the original prototype (classic scripts) and its node tools: the reference until the port matches.
  { ignores: ['dist', 'node_modules', 'public/decoders', 'coverage', 'web', 'tools', 'test', 'reddit'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.ts'],
    languageOptions: { ecmaVersion: 2022, globals: { ...globals.browser } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // Game code must be deterministic: use the seeded RNG (src/core/rng.ts).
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
    // The code a replay runs must come out the same, to the last bit, on every engine (a phone, Reddit's server):
    // the engine's own sin, cos, pow… are each rounded the engine's way, so this code takes them from
    // src/core/dmath.ts (stdlib). Tests are free: one engine runs both sides of what they compare.
    files: ['src/game/sim/**/*.ts', 'src/core/**/*.ts', 'src/game/session.ts', 'src/game/modes.ts', 'src/game/runlog.ts', 'src/game/spike.ts', 'src/game/sheep-kinds.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded RNG from src/core/rng.ts.' },
        ...['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'hypot', 'pow', 'log', 'log2', 'log10', 'log1p', 'exp', 'expm1', 'cbrt', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh'].map((property) => ({
          object: 'Math',
          property,
          message: 'Engines round this differently, so a replay would part: use DMath from src/core/dmath.ts (add a missing function there from stdlib, never write one).',
        })),
      ],
      'no-restricted-syntax': ['error', { selector: "BinaryExpression[operator='**'], AssignmentExpression[operator='**=']", message: 'Engines round ** differently: multiply, or use DMath.pow (src/core/dmath.ts).' }],
    },
  },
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
