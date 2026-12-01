import { describe, expect, it, vi } from 'vitest';
import { askAfterRun, npsRequest } from '../askNps';

describe('npsRequest', () => {
  it('tags a Gauntlet run with its mode, wins and how it ended', () => {
    expect(npsRequest({ mode: 'champions', wins: 8, ended: 'dynasty' })).toEqual({
      intent: 'champions_run_end',
      meta: { mode: 'champions', wins: 8, ended: 'dynasty' },
    });
  });

  it('uses a separate intent for Shuffle', () => {
    expect(npsRequest({ mode: 'shuffle', wins: 2, ended: 'quit' }).intent).toBe('shuffle_run_end');
  });
});

describe('askAfterRun', () => {
  const run = { mode: 'champions', wins: 3, ended: 'loss' } as const;

  it('does nothing when the widget is not loaded', () => {
    expect(() => askAfterRun(run, undefined)).not.toThrow();
    expect(() => askAfterRun(run, {})).not.toThrow();
  });

  it('shows the survey once with the request', () => {
    const show = vi.fn();
    askAfterRun(run, { BeaconNPS: { show, hide: vi.fn(), setContext: vi.fn() } });
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith(npsRequest(run));
  });

  it('never throws when the widget does', () => {
    const show = vi.fn(() => {
      throw new Error('widget broke');
    });
    expect(() => askAfterRun(run, { BeaconNPS: { show, hide: vi.fn(), setContext: vi.fn() } })).not.toThrow();
  });
});
