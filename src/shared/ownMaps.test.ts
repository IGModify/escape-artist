import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { floorOf, floorsFor } from './floors';
import { mapExtracts } from './mapPois';
import { isOwn, ownDisplay } from './ownMaps';
import { displayFor } from './questLogic';
import type { ApiMap } from './tarkovTypes';

const map: ApiMap = { id: 'eol', name: 'End of the Line', normalizedName: 'end-of-the-line', nameId: 'End_of_line', spawns: [], extracts: [] };

describe('own map drawings', () => {
  it('uses the drawing of End of the Line until tarkov.dev has one', () => {
    expect(isOwn(displayFor([], map)!)).toBe(true);
    const drawn = [{ normalizedName: 'end-of-the-line', maps: [{ key: 'eol', projection: 'interactive', svgPath: 'https://x/eol.svg', bounds: [[1, 0], [0, 1]] as [[number, number], [number, number]] }] }];
    expect(displayFor(drawn, map)!.key).toBe('eol');
    expect(isOwn(displayFor(drawn, map)!)).toBe(false);
    expect(displayFor([], { ...map, normalizedName: 'unknown' })).toBeNull();
  });

  it('orders the floors and puts positions from the game on the right one', () => {
    const floors = floorsFor(ownDisplay('end-of-the-line')!);
    expect(floors.map((f) => f.name)).toEqual(['Train Junction', 'Control Rooms', '1st Floor', '2nd Floor', '3rd Floor', '4th Floor', '5th Floor', '6th Floor']);
    const on = (x: number, y: number, z: number) => floorOf({ x, y, z }, floors)!.name;
    expect(on(-125.2, -27.2, 67.2)).toBe('Train Junction'); // PMC spawn
    expect(on(-22.1, -11.1, -20)).toBe('Train Junction'); // parapet over the tracks
    expect(on(61.5, -10.9, -13.2)).toBe('Control Rooms'); // pump button
    expect(on(8, 5.4, 52.9)).toBe('1st Floor');
    expect(on(-52.1, 8.7, -5.9)).toBe('1st Floor'); // stairs F
    expect(on(-3.6, 8.8, -5.7)).toBe('2nd Floor');
    expect(on(-28.3, 15.6, 10)).toBe('3rd Floor');
    expect(on(-21, 19.8, 14)).toBe('5th Floor'); // ventilation shaft
    expect(on(31.3, 17.6, 4.7)).toBe('4th Floor'); // Povodyr
    expect(on(1, 21.6, 21)).toBe('5th Floor');
    expect(on(7.1, 26.5, 18.3)).toBe('6th Floor'); // Povodyr's Path
    const [woods] = mapExtracts('end-of-the-line');
    expect(floorOf(woods!.position, floors)!.name).toBe('6th Floor');
  });

  it('has a drawing at 1 unit per metre with a group for every floor, and its licence', () => {
    const d = ownDisplay('end-of-the-line')!;
    const svg = readFileSync(new URL('../renderer/src/maps/end-of-the-line.svg', import.meta.url), 'utf8');
    const [[x1, z1], [x2, z2]] = d.bounds;
    expect(svg).toContain(`viewBox="0 0 ${Math.abs(x1 - x2)} ${Math.abs(z1 - z2)}"`);
    for (const f of floorsFor(d)) expect(svg).toContain(`<g id="${f.svgLayer}">`);
    expect(svg).toContain('re3mr');
    expect(svg).toContain('CC BY-NC-SA 4.0');
  });
});
