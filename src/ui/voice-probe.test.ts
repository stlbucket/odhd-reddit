import { describe, expect, it } from 'vitest';
import { arrivedLine, costLine, downloadLine, heardLine } from './voice-probe';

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

  it('sound the page was too busy to take is said to be lost', () => {
    expect(arrivedLine(10000, 479000, 48000)).toBe('sound that arrived: 99.8% of the time listened');
    expect(arrivedLine(10000, 400000, 48000)).toBe('sound that arrived: 83.3% of the time listened (the page was too busy: some was lost)');
  });

  it('what the listening cost the page', () => {
    expect(costLine(60000, 2100, 42.4, 1, 48000)).toBe("listened 60 s at 48000 Hz: 1 phrase heard; the recogniser's work 3.5% of the time on the page's own thread, slowest stretch 42 ms");
  });
});
