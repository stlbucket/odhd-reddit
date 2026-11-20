import { WeldAudio } from '../weld/audio';

/**
 * The game's audio: Weld's audio runtime (`src/weld/audio/`, vendored by Weld; don't edit it)
 * playing `public/audio/weld-audio.json`, which Weld's audio import writes. Play sounds by
 * their slot key from anywhere in the game:
 *
 *   sound()?.play('Door.Slam');
 *   sound()?.playAt('Torch.Crackle', mesh.position, { params: { intensity: 0.7 } });
 *   sound()?.say('Guard.Spotted.01');   // or bark('Guard.Spotted')
 *   sound()?.onSubtitle((e) => ...);    // show/hide subtitles in the HUD
 *
 * A key with no sound yet is silent (logged once on the `[weld-audio]` console channel), so
 * hooks can go in before the audio exists. Browsers start audio after the first tap or key.
 * Hear a version waiting for review in the running game: `weld audio audition <slot>` (with
 * `weld game play --dev` running); Ctrl-C puts the game's own audio back.
 */
let current: WeldAudio | null = null;

export function sound(): WeldAudio | null {
  return current;
}

export async function loadSound(url = 'audio/weld-audio.json'): Promise<WeldAudio | null> {
  try {
    current = await WeldAudio.load(url);
    current.attachUnlock();
    // Dev server only: `weld audio audition` swaps a version into the running game. The
    // dynamic import sits in a branch the production build drops, so nothing of it ships.
    const hot = import.meta.hot;
    if (hot) {
      void import('../weld/audio/devAudition').then((m) => m.listenForAuditions(hot, sound));
    }
  } catch (err) {
    // No Web Audio (very old browsers, some test runners): the game runs without sound.
    console.warn('[weld-audio] audio is off:', err);
    current = null;
  }
  return current;
}
