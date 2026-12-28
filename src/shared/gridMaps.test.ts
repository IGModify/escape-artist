import { describe, expect, it } from 'vitest';
import { floorOf, floorsFor } from './floors';
import { gridSvg, isGrid, planFor } from './gridMaps';
import { displayFor } from './questLogic';
import type { ApiMap } from './tarkovTypes';

const map: ApiMap = { id: 'eol', name: 'End of the Line', normalizedName: 'end-of-the-line', nameId: 'End_of_line', spawns: [], extracts: [] };

describe('grid maps', () => {
  it('shows End of the Line as a grid until tarkov.dev has a drawing', () => {
    expect(isGrid(displayFor([], map)!)).toBe(true);
    const drawn = [{ normalizedName: 'end-of-the-line', maps: [{ key: 'eol', projection: 'interactive', svgPath: 'https://x/eol.svg', bounds: [[1, 0], [0, 1]] as [[number, number], [number, number]] }] }];
    expect(displayFor(drawn, map)!.key).toBe('eol');
    expect(planFor(displayFor([], map)!)?.url).toContain('End_of_the_Line');
    expect(planFor(displayFor(drawn, map)!)).toBeNull();
    expect(planFor({ ...displayFor(drawn, map)!, key: 'end-of-the-line' })).toBeNull();
    expect(displayFor([], { ...map, normalizedName: 'unknown' })).toBeNull();
  });
  it('puts its points on floors by height and draws 1 unit per metre', () => {
    const d = displayFor([], map)!;
    const floors = floorsFor(d);
    const at = (y: number) => floorOf({ x: 0, y, z: 0 }, floors)!.name;
    expect([-27, 5, 10, 17, 26.4].map(at)).toEqual(['Tunnels', '2nd Level', '3rd Level', '4th Level', '5th Level']);
    expect(floors.map((f) => f.name)[0]).toBe('Tunnels');
    expect(gridSvg(d)).toContain('viewBox="0 0 350 375"');
  });
});
