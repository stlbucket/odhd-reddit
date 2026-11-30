import { describe, expect, it } from 'vitest';
import { appVersion, mayDiagnose } from '../reddit/app/src/host/diagnostics';
import { REDDIT_HOST } from '../reddit/app/src/host/reddit-host';
import { DIAGNOSTICS_URL, isAllowed, parseHandles } from '../reddit/app/src/shared/allow-list';
import { gateDiag } from '../src/ui/diag';
import { DEFAULT_HOST, resolveHost } from '../src/ui/host';

/** Who may see the diagnostics menu (issue #46). The handles here are made up. */
describe('the allow-list', () => {
  it('reads handles separated by commas, spaces or lines, without their u/ and without regard to case', () => {
    expect(parseHandles('Shepherd_One, u/BorderCollie  /u/wool-gatherer\nRAM_42,,')).toEqual(['shepherd_one', 'bordercollie', 'wool-gatherer', 'ram_42']);
    expect(parseHandles('')).toEqual([]);
    expect(parseHandles('  , ')).toEqual([]);
    expect(parseHandles(undefined)).toEqual([]);
    expect(parseHandles(42)).toEqual([]);
  });

  it('allows a player whose handle is on it, however either is written', () => {
    const list = 'Shepherd_One, u/BorderCollie';
    expect(isAllowed(list, 'shepherd_one')).toBe(true);
    expect(isAllowed(list, 'SHEPHERD_ONE')).toBe(true);
    expect(isAllowed(list, 'bordercollie')).toBe(true);
    expect(isAllowed(list, 'u/BorderCollie')).toBe(true);
    expect(isAllowed(list, 'shepherd')).toBe(false); // the whole handle, not a part of one
    expect(isAllowed(list, 'shepherd_one_two')).toBe(false);
    expect(isAllowed(list, 'wolf')).toBe(false);
  });

  it('allows nobody when it is empty, and never a player who is not logged in', () => {
    expect(isAllowed('', 'shepherd_one')).toBe(false);
    expect(isAllowed(undefined, 'shepherd_one')).toBe(false);
    expect(isAllowed('   ', 'shepherd_one')).toBe(false);
    expect(isAllowed('shepherd_one', undefined)).toBe(false);
    expect(isAllowed('shepherd_one', null)).toBe(false);
    expect(isAllowed('shepherd_one', '')).toBe(false);
    expect(isAllowed(', ,', '')).toBe(false);
  });
});

describe('who may see diagnostics', () => {
  it('on the website: everyone, with no server asked', async () => {
    expect(await DEFAULT_HOST.mayDiagnose()).toBe(true);
    expect(await resolveHost().mayDiagnose()).toBe(true);
    const btn: { hidden: boolean | string } = { hidden: false };
    expect(await gateDiag(btn, resolveHost().mayDiagnose)).toBe(true);
    expect(btn.hidden).toBe(false);
  });

  it("on Reddit: the host asks the app's server, and only a plain yes is a yes", async () => {
    expect(typeof REDDIT_HOST.mayDiagnose).toBe('function');
    expect(resolveHost(REDDIT_HOST).mayDiagnose).toBe(REDDIT_HOST.mayDiagnose);
    const asked: string[] = [];
    const answer = (ok: boolean, body: unknown) => (url: string) => {
      asked.push(url);
      return Promise.resolve({ ok, json: () => Promise.resolve(body) });
    };
    expect(await mayDiagnose(answer(true, { allowed: true }))).toBe(true);
    expect(asked).toEqual([DIAGNOSTICS_URL]);
    expect(await mayDiagnose(answer(true, { allowed: false }))).toBe(false);
    expect(await mayDiagnose(answer(true, { allowed: 'yes' }))).toBe(false);
    expect(await mayDiagnose(answer(true, null))).toBe(false);
    expect(await mayDiagnose(answer(false, { allowed: true }))).toBe(false); // an error status
    expect(await mayDiagnose(() => Promise.reject(new Error('offline')))).toBe(false);
    expect(await mayDiagnose(() => Promise.resolve({ ok: true, json: () => Promise.reject(new Error('not json')) }))).toBe(false);
  });

  it("the installed version: none on the website, on Reddit what the server's answer carries", async () => {
    expect(await DEFAULT_HOST.version()).toBe(null);
    expect(resolveHost(REDDIT_HOST).version).toBe(REDDIT_HOST.version);
    const answer = (ok: boolean, body: unknown) => () => Promise.resolve({ ok, json: () => Promise.resolve(body) });
    expect(await appVersion(answer(true, { allowed: false, version: '0.0.100' }))).toBe('0.0.100');
    expect(await appVersion(answer(true, { allowed: true }))).toBe(null);
    expect(await appVersion(answer(true, { allowed: true, version: 100 }))).toBe(null);
    expect(await appVersion(answer(true, { allowed: true, version: '' }))).toBe(null);
    expect(await appVersion(answer(true, null))).toBe(null);
    expect(await appVersion(answer(false, { version: '0.0.100' }))).toBe(null);
    expect(await appVersion(() => Promise.reject(new Error('offline')))).toBe(null);
  });

  it("Reddit's page: the button is hidden while the server is asked, and stays hidden on a no and on a failed request", async () => {
    const page = async (fetcher: Parameters<typeof mayDiagnose>[0]) => {
      const btn: { hidden: boolean | string } = { hidden: false };
      let answerNow: () => void = () => {};
      const waited = new Promise<void>((resolve) => (answerNow = resolve));
      const gate = gateDiag(btn, async () => {
        await waited;
        return mayDiagnose(fetcher);
      });
      const whileAsking = btn.hidden;
      answerNow();
      return { whileAsking, allowed: await gate, hidden: btn.hidden };
    };
    const says = (allowed: boolean) => () => Promise.resolve({ ok: true, json: () => Promise.resolve({ allowed }) });
    expect(await page(says(true))).toEqual({ whileAsking: true, allowed: true, hidden: false });
    expect(await page(says(false))).toEqual({ whileAsking: true, allowed: false, hidden: true });
    expect(await page(() => Promise.reject(new Error('the request failed')))).toEqual({ whileAsking: true, allowed: false, hidden: true });
    expect(await page(() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) }))).toEqual({ whileAsking: true, allowed: false, hidden: true });
    // a host function that throws outright is a no too
    const btn: { hidden: boolean | string } = { hidden: false };
    expect(await gateDiag(btn, () => Promise.reject(new Error('broken host')))).toBe(false);
    expect(btn.hidden).toBe(true);
    expect(await gateDiag(null, () => Promise.resolve(true))).toBe(true); // a page without the button
  });
});
