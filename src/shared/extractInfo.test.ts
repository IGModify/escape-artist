import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { displayFor } from './questLogic';
import type { ApiMap, MapDisplayGroup } from './tarkovTypes';
import { extractInfo, extractNeeds, listedExtracts } from './extractInfo';

describe('extractInfo', () => {
  it('says what an extract needs', () => {
    expect(extractInfo('customs', 'ZB-1013', 'pmc')?.need).toContain('ZB-1013 key');
    expect(extractInfo('customs', 'ZB-1011', 'pmc')).toBeNull();
    expect(extractInfo('customs', null, 'pmc')).toBeNull();
    expect(extractNeeds(extractInfo('customs', 'Dorms V-Ex', 'pmc')!)).toMatch(/^Paid car.* · Not every raid$/);
  });
  it("doesn't call an extract open when the wiki doesn't list it", () => {
    expect(extractNeeds(extractInfo('customs', 'Old Road Gate', 'pmc')!)).toBe('Conditions unknown');
  });
  it('knows an extract that only PMCs have to wait for', () => {
    expect(extractInfo('customs', 'Old Gas Station', 'pmc')?.chance).toBe(true);
    expect(extractInfo('customs', 'Old Gas Station', 'scav')).toBeNull();
  });
});

const DIR = 'build/snapshot/';
describe.skipIf(!existsSync(DIR + 'maps.json'))('extract names in the bundled game data', () => {
  it('uses names the maps really have', () => {
    const maps = Object.values(JSON.parse(readFileSync(DIR + 'maps.json', 'utf8')).data.maps) as { normalizedName: string; extracts: { name: string }[] }[];
    const en = JSON.parse(readFileSync(DIR + 'maps_en.json', 'utf8')).data as Record<string, string>;
    const real = new Set(maps.flatMap((m) => m.extracts.map((e) => `${m.normalizedName}/${en[e.name]}`)));
    const missing = listedExtracts().map((e) => `${e.map}/${e.name}`).filter((k) => !real.has(k));
    // Live data: a renamed extract only loses its note, so it doesn't hold up a release. The daily
    // check (data-check.yml) sets STRICT_DATA and does fail.
    if (missing.length) console.warn('Extracts not in the game data any more:', missing);
    if (process.env.STRICT_DATA) expect(missing).toEqual([]);
  });
  it.runIf(process.env.STRICT_DATA)('knows what every special extract needs, and can draw every map', () => {
    const maps = Object.values(JSON.parse(readFileSync(DIR + 'maps.json', 'utf8')).data.maps) as ApiMap[];
    const en = JSON.parse(readFileSync(DIR + 'maps_en.json', 'utf8')).data as Record<string, string>;
    const groups = JSON.parse(readFileSync(DIR + 'display.json', 'utf8')) as MapDisplayGroup[];
    // Names that say they cost something or need someone: without a note they'd look simply open.
    const special = maps.flatMap((m) => (m.extracts ?? []).map((e) => ({ map: m.normalizedName, name: en[e.name ?? ''] ?? '' }))).filter((e) => /v-ex|co-?op|flare|smuggler/i.test(e.name));
    expect(special.length).toBeGreaterThan(10);
    expect(special.filter((e) => !extractInfo(e.map, e.name, 'pmc'))).toEqual([]);
    expect(maps.filter((m) => !displayFor(groups, m)).map((m) => m.normalizedName)).toEqual([]);
  });
});
