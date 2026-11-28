/**
 * What the host script uses of Devvit's client (`@devvit/web/client`), by a name of its own: tools/vite.host.config.ts
 * points it at the package when the script is built. The game's repository type-checks and tests this folder without
 * the Devvit app's packages installed (`pnpm check` does not look at `reddit/app`), so the package is not named here.
 */
declare module 'virtual:devvit-client' {
  /** Opens a Reddit login/signup prompt. */
  export function showLoginPrompt(): void;
}
