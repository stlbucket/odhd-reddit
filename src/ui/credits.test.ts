import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assets } from '../assets/manifest';
import { FILES } from '../game/audio/rules';
import { gameAudioFiles, noticesText } from '../../vite.config';
import { artGroups, creditsHtml, LIBRARIES, NOT_SHOWN, slotName, soundSource, SOUNDS } from './credits';

const root = join(__dirname, '..', '..');
const json = <T>(...path: string[]): T => JSON.parse(readFileSync(join(root, ...path), 'utf8')) as T;

interface SoundList {
  slots: { key: string; entries: { file: string }[] }[];
  lines: { key: string; file?: string }[];
}

describe('the credits (plan M19)', () => {
  it('every asset the game ships says where it came from', () => {
    const none = Object.entries(assets).filter(([, a]) => !('provenance' in a) || !a.provenance.label || !a.provenance.source);
    expect(none.map(([key]) => key)).toEqual([]);
  });

  it('names every asset that is shown, once, and none that is not', () => {
    const named = artGroups().flatMap((g) => g.names);
    const slots = [...new Set(Object.values(assets).map((a) => a.provenance.slot))];
    const shown = slots.filter((s) => !(s in NOT_SHOWN));
    expect([...named].sort()).toEqual(shown.map(slotName).sort()); // an asset is in the credits or in NOT_SHOWN
    expect(shown.map(slotName).sort()).toEqual(['bull', 'dog', 'fence panel', 'grass ground', 'hurdle', 'pen gate', 'rock', 'sheep', 'shepherd', 'straw ground', 'tree']);
    for (const hidden of Object.keys(NOT_SHOWN)) {
      expect(slots).toContain(hidden); // no name here for a file that is gone
      expect(named).not.toContain(slotName(hidden));
    }
    for (const assault of ['wolf', 'mortar', 'laser gun', 'star']) expect(creditsHtml()).not.toContain(assault);
  });

  it('names the original boids publication (owner 2026-11-30)', () => {
    const html = creditsHtml();
    expect(html).toContain('Craig W. Reynolds');
    expect(html).toContain('sheepdog-training.com');
    expect(html).toContain('Flocks, Herds, and Schools: A Distributed Behavioral Model');
    expect(html).toContain('doi:10.1145/37402.37406');
  });

  it('never presents AI-made art as hand-made', () => {
    for (const g of artGroups()) {
      if (g.aiGenerated) expect(g.label).toMatch(/AI/);
      expect(g.label).toMatch(/not hand-made/);
    }
    const html = creditsHtml();
    expect(html).toContain('None of the art is hand-made');
    expect(html).toContain('<b>shepherd</b><span>Built in Blender by a procedural script that an AI model (Claude) wrote; not hand-made</span>');
  });

  it('says the voice is AI-generated speech and not a person', () => {
    const voice = soundSource('Shepherd.Command.Away');
    expect(voice?.aiGenerated).toBe(true);
    expect(creditsHtml()).toContain('AI-generated speech made with ElevenLabs');
    expect(creditsHtml()).toContain('not a recording of a person');
  });

  it('has a source and a licence for every sound the game can play', () => {
    const list = json<SoundList>('public', 'audio', 'game-audio.json');
    const keys = [...list.slots.filter((s) => s.entries.length > 0).map((s) => s.key), ...list.lines.filter((l) => l.file).map((l) => l.key), ...Object.keys(FILES)];
    expect(keys.length).toBeGreaterThan(20);
    expect([...new Set(keys)].filter((k) => !soundSource(k))).toEqual([]);
    for (const s of SOUNDS) {
      expect(s.source && s.by && s.licence).toBeTruthy();
      expect(creditsHtml()).toContain(s.what);
    }
  });

  it('every sound file in the build belongs to a sound with a source: the bark, which had none, is gone', () => {
    const stems = gameAudioFiles(); // `audio/Dog/Pant/00`
    const unknown = stems.filter((stem) => !soundSource(stem.split('/').slice(1, 3).join('.')));
    expect(unknown).toEqual([]);
    expect(stems.some((s) => s.startsWith('audio/Dog/Bark/'))).toBe(false);
    expect(existsSync(join(root, 'public', 'audio', 'Dog', 'Bark'))).toBe(false);
    expect(soundSource('Dog.Bark')).toBeNull();
  });

  it('lists every library the game depends on, at the version it is pinned to', () => {
    const deps = json<{ dependencies: Record<string, string> }>('package.json').dependencies;
    const listed = (pkg: string): boolean => LIBRARIES.some((l) => l.pkg === pkg) || pkg.startsWith('@stdlib/');
    expect(Object.keys(deps).filter((pkg) => !listed(pkg))).toEqual([]);
    for (const l of LIBRARIES) if (l.pkg) expect(deps[l.pkg]).toBe(l.version);
    for (const l of LIBRARIES) expect(creditsHtml()).toContain(l.name);
  });

  it('the notices file carries each licence text and stdlib’s notice', () => {
    const text = noticesText();
    for (const l of LIBRARIES) expect(text).toContain(l.name);
    expect(text).toContain('Permission is hereby granted, free of charge'); // MIT
    expect(text).toContain('Apache License');
    expect(text).toContain('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION');
    expect(text).toContain('Copyright 2020 Dimforge EURL');
    expect(text).toContain('The Stdlib Authors');
    expect(text).toContain('Sun Microsystems, Inc.');
    expect(text).toContain('Arseny Kapoulkine');
  });
});
