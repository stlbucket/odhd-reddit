import { GameAudio } from '../audio-engine';

/**
 * The game's audio: the audio runtime (`src/audio-engine/`)
 * playing `public/audio/game-audio.json`. Play sounds by
 * their slot key from anywhere in the game:
 *
 *   sound()?.play('Door.Slam');
 *   sound()?.playAt('Torch.Crackle', mesh.position, { params: { intensity: 0.7 } });
 *   sound()?.say('Guard.Spotted.01');   // or bark('Guard.Spotted')
 *   sound()?.onSubtitle((e) => ...);    // show/hide subtitles in the HUD
 *
 * A key with no sound yet is silent (logged once on the `[game-audio]` console channel), so
 * hooks can go in before the audio exists. Browsers start audio after the first tap or key.
 */
let current: GameAudio | null = null;

export function sound(): GameAudio | null {
  return current;
}

export async function loadSound(url = 'audio/game-audio.json'): Promise<GameAudio | null> {
  try {
    current = await GameAudio.load(url);
    current.attachUnlock();
  } catch (err) {
    // No Web Audio (very old browsers, some test runners): the game runs without sound.
    console.warn('[game-audio] audio is off:', err);
    current = null;
  }
  return current;
}
