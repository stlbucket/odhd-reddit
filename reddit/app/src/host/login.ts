/**
 * `log in` on Reddit (reddit/docs/plan.md, M14; the game's src/ui/host.ts `logIn`): Reddit's own login and signup
 * prompt, Devvit's `showLoginPrompt`. Devvit's client is used here and nowhere else in the host script, under the
 * name `virtual:devvit-client`, which tools/vite.host.config.ts points at `@devvit/web/client` (./devvit-client.d.ts
 * says why). Never throws: outside Reddit (the local preview) nothing answers, and the console
 * line is all there is to see.
 */
type Prompt = () => void | Promise<void>;

const reddits: Prompt = async () => {
  const { showLoginPrompt } = await import('virtual:devvit-client');
  showLoginPrompt();
};

export function logIn(prompt: Prompt = reddits): void {
  console.info("[login] asked: Reddit's login prompt");
  void (async () => {
    try {
      await prompt();
    } catch (error) {
      console.warn(`[login] the prompt could not be opened: ${error instanceof Error ? error.message : String(error)}`);
    }
  })();
}
