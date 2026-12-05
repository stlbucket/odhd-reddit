import { describe, expect, it } from 'vitest';
import { arrivedLine, costLine, cutLine, downloadLine, guidedLines, heardLine, promptsOf } from './voice-probe';

describe("the diagnostics popup's recogniser row", () => {
  it('a heard phrase: when, what, and how long after the sound stopped', () => {
    expect(heardLine(3210, 'come by', 312.4)).toBe('  3.2 s  come by  (312 ms after the sound stopped)');
    expect(heardLine(12000, 'away', null)).toBe(' 12.0 s  away');
  });

  it('the download is the files under voice/ and nothing else, as sent or, from a cache, as stored', () => {
    const files = [
      { name: 'https://x.test/game/voice/a.wasm', transferSize: 3_500_000, encodedBodySize: 3_400_000, decodedBodySize: 12_800_000 },
      { name: 'https://x.test/game/voice/a.data?v=1', transferSize: 4_000_000, encodedBodySize: 4_000_000, decodedBodySize: 5_300_000 },
      { name: 'https://x.test/game/bundle/index.js', transferSize: 9_000_000, encodedBodySize: 9_000_000, decodedBodySize: 9_000_000 },
    ];
    expect(downloadLine(files)).toBe('download: 2 files, 18.1 MB unpacked, 7.5 MB over the network');
    expect(downloadLine(files.map((f) => ({ ...f, transferSize: 0 })))).toBe("download: 2 files, 18.1 MB unpacked, 7.4 MB as stored (from this browser's cache, or sizes hidden)");
    expect(downloadLine([])).toBe('download: not measured (this browser lists no fetched files)');
  });

  it('the guided test asks for each command, not each spelling of it, twice', () => {
    const list = promptsOf([
      { say: 'come by', cmd: 'come_by' },
      { say: 'come bye', cmd: 'come_by' },
      { say: 'away', cmd: 'away' },
    ]);
    expect(list.map((p) => p.say)).toEqual(['come by', 'away', 'come by', 'away']);
  });

  it('counts each command: heard right, missed, and what was heard in its place', () => {
    const prompts = [
      { say: 'away', cmd: 'away', at: 0 },
      { say: 'stay there', cmd: 'stay_there', at: 3500 },
      { say: 'nip', cmd: 'heel_nip', at: 7000 },
      { say: 'away', cmd: 'away', at: 10500 },
    ];
    const answers = [
      { say: 'away to me', cmd: 'away', at: 1800 }, // another phrase of the same command: right
      { say: 'steady', cmd: 'steady', at: 5200 }, // wrong, and stay there is missed
      { say: 'away', cmd: 'away', at: 10700 }, // 200 ms after the prompt: nobody is that fast, it is the nip's and wrong
    ];
    expect(guidedLines(prompts, answers, 14000)).toEqual(['away        1 of 2', 'stay there  0 of 1, heard in its place: steady', 'nip         0 of 1, heard in its place: away', 'GUIDED: 1 of 4 heard right, 3 missed, 2 wrong']);
  });

  it('sound the page was too busy to take is said to be lost', () => {
    expect(arrivedLine(10000, 479000, 48000)).toBe('sound that arrived: 99.8% of the time listened');
    expect(arrivedLine(10000, 400000, 48000)).toBe('sound that arrived: 83.3% of the time listened (the page was too busy: some was lost)');
  });

  it('how the sound was cut up', () => {
    expect(cutLine({ cut: 18, tooLong: 1, room: 0.0042, loudest: 0.4127 })).toBe("utterances: 18 tried, 1 dropped as too long for a command; the room's level 0.004, the loudest sound 0.413");
    expect(cutLine(null)).toBe('utterances: no sound came');
  });

  it('what the listening cost the page', () => {
    expect(costLine(60000, 2100, 42.4, 1, 48000, 1.26)).toBe("listened 60 s at 48000 Hz: 1 phrase heard; the recogniser's work 3.5% of the time on a thread of its own, slowest utterance 42 ms; the page's own thread held 1.3 ms at most");
  });
});
