import { describe, expect, it } from 'vitest';
import { detectResets, modesToClear, withPrestiges } from './resets';
import { parseProfileResets } from './parsers';
import type { GameMode, QuestEvent } from './types';

const ev = (mode: GameMode, time: string, taskId: string, status: QuestEvent['status']) => ({ mode, time, taskId, status });

describe('detectResets', () => {
  const before = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((id, i) => [
    ev('pve', `2026-01-0${i + 1}T10:00:00.000`, id, 'started'),
    ev('pve', `2026-01-0${i + 1}T11:00:00.000`, id, 'finished'),
  ]);
  const stale = ev('pve', '2026-02-01T10:00:00.000', 'old', 'started'); // never finished, pre-reset
  const after = [
    ev('pve', '2026-10-07T20:00:00.000', 'new', 'started'), // same session, just before the first restart
    ...['a', 'b', 'c', 'd', 'e'].map((id, i) => ev('pve', `2026-10-07T20:1${i}:00.000`, id, 'started')),
  ];

  it('finds a burst of finished quests being started again, from the start of that session', () => {
    expect(detectResets([...before, stale, ...after])).toEqual({ pve: '2026-10-07T20:00:00.000' });
  });

  it('ignores a few scattered restarts and keeps modes apart', () => {
    const scattered = [ev('regular', '2026-01-01T10:00:00.000', 'x', 'finished'), ev('regular', '2026-03-01T10:00:00.000', 'x', 'started')];
    const r = detectResets([...before, ...scattered, ...after.map((e) => ({ ...e, mode: 'season' as GameMode }))]);
    expect(r).toEqual({});
  });
});

describe('withPrestiges', () => {
  it('uses the exact prestige time for the reset it caused, and a later prestige over an older reset', () => {
    expect(withPrestiges({ pve: '2026-10-07T20:00:59.209' }, [{ time: '2026-10-07T19:48:25.021', mode: 'pve' }])).toEqual({ pve: '2026-10-07T19:48:25.021' });
    expect(withPrestiges({ pve: '2026-01-01T10:00:00.000' }, [{ time: '2026-10-07T19:48:25.021', mode: 'pve' }])).toEqual({ pve: '2026-10-07T19:48:25.021' });
    expect(withPrestiges({ pve: '2026-12-01T10:00:00.000' }, [{ time: '2026-10-07T19:48:25.021', mode: 'pve' }])).toEqual({ pve: '2026-12-01T10:00:00.000' });
    expect(withPrestiges({}, [{ time: '2026-10-07T20:10:00.000', mode: 'season' }])).toEqual({ season: '2026-10-07T20:10:00.000' });
  });
});

describe('modesToClear', () => {
  const season = { time: '2026-12-26T12:37:25.402', mode: 'season' as GameMode };
  it('clears each confirmed reset once, and never for resets older than the ticks', () => {
    const old = { time: '2026-10-07T19:48:25.021', mode: 'pve' as GameMode };
    expect(modesToClear([old, season], {})).toEqual({ season: season.time });
    expect(modesToClear([old, season], { season: season.time })).toEqual({});
    const next = { ...season, time: '2027-03-01T10:00:00.000' };
    expect(modesToClear([next, season], { season: season.time })).toEqual({ season: next.time });
  });
});

describe('parseProfileResets', () => {
  it('reads a new character (new season), named by its server', () => {
    const line = (what: string) => `2026-12-26 12:37:25.402|1.4|Info|backend|<--- Response HTTPS, id [38]: URL: https://gw-pvp-season.escapefromtarkov.com/client/game/profile/${what}, x\n`;
    expect(parseProfileResets(line('nickname/validate') + line('create'))).toEqual([{ time: '2026-12-26T12:37:25.402', mode: 'season', prestige: false }]);
  });

  it('reads confirmed prestiges and which server', () => {
    const log =
      '2026-10-07 19:48:24.479|1.2|Info|backend|---> Request HTTPS, id [96]: URL: https://gw-pve.escapefromtarkov.com/client/prestige/obtain. \n' +
      '2026-10-07 19:48:25.021|1.2|Info|backend|<--- Response HTTPS, id [96]: URL: https://gw-pve.escapefromtarkov.com/client/prestige/obtain, x\n';
    expect(parseProfileResets(log)).toEqual([{ time: '2026-10-07T19:48:25.021', mode: 'pve', prestige: true }]);
  });
});
