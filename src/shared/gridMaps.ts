// Maps the game has but nobody has drawn yet. They're shown as a plain grid in real game
// coordinates, so spawns, extracts, quests and your screenshot position are still in the right
// place. As soon as tarkov.dev's map config has a drawing for the map, that is used instead.
import type { MapDisplay } from './tarkovTypes';

/** Grid square size in metres. */
export const GRID_M = 50;
const PREFIX = 'grid:';

const GRID_MAPS: Record<string, MapDisplay> = {
  // Underground complex. The config has no floors for it, so they're read off the heights its
  // spawns, extracts and transit sit at (clusters at about -27…-20, 5, 10, 17 and 22…26 m).
  'end-of-the-line': {
    key: 'end-of-the-line',
    projection: 'interactive',
    transform: [0.5, 0, 0.5, 0],
    coordinateRotation: 180,
    bounds: [[125, -125], [-225, 250]],
    minZoom: 2,
    maxZoom: 6,
    svgPath: `${PREFIX}end-of-the-line`,
    svgLayer: 'Grid',
    baseName: 'Tunnels',
    heightRange: [-1000, 0],
    layers: [
      { name: '2nd Level', svgLayer: 'Grid', extents: [{ height: [0, 7.5] }] },
      { name: '3rd Level', svgLayer: 'Grid', extents: [{ height: [7.5, 13] }] },
      { name: '4th Level', svgLayer: 'Grid', extents: [{ height: [13, 20] }] },
      { name: '5th Level', svgLayer: 'Grid', extents: [{ height: [20, 1000] }] },
    ],
  },
};

/** A picture to look at until there's a drawing. Not to scale, so it carries no markers. */
export interface FloorPlan {
  url: string;
  width: number;
  height: number;
  alt: string;
}

// The game's own floor plan, loaded from the wiki. It's drawn at an angle: positions can't be put on it.
const PLANS: Record<string, FloorPlan> = {
  'end-of-the-line': {
    url: 'https://static.wikia.nocookie.net/escapefromtarkov_gamepedia/images/7/75/End_of_the_Line_Ingame_Map.png/revision/latest?cb=20261226211740&th=1',
    width: 2048,
    height: 2048,
    alt: 'In-game floor plan of the research center',
  },
};

/** The picture for a map that only has a grid; gone as soon as the map has a drawing. */
export const planFor = (d: MapDisplay): FloorPlan | null => (isGrid(d) ? (PLANS[d.key] ?? null) : null);

export const gridDisplay = (normalizedName: string): MapDisplay | null => GRID_MAPS[normalizedName] ?? null;
export const isGrid = (d: MapDisplay) => !!d.svgPath?.startsWith(PREFIX);

/** The grid as an SVG, 1 unit = 1 m, laid out like tarkov.dev's drawings (their 180° view). */
export function gridSvg(d: MapDisplay): string {
  const [[x1, z1], [x2, z2]] = d.bounds;
  const [right, left] = [Math.min(x1, x2), Math.max(x1, x2)];
  const [top, bottom] = [Math.min(z1, z2), Math.max(z1, z2)];
  const [w, h] = [left - right, bottom - top];
  const lines = (from: number, to: number, line: (at: number) => string) => {
    let out = '';
    for (let v = Math.ceil(from / GRID_M) * GRID_M; v <= to; v += GRID_M) out += line(v);
    return out;
  };
  const path = lines(right, left, (x) => `M${left - x} 0V${h}`) + lines(top, bottom, (z) => `M0 ${z - top}H${w}`);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><g id="Grid"><rect width="${w}" height="${h}" fill="#151513"/>` +
    `<path d="${path}" fill="none" stroke="#45433b" stroke-width="0.6"/></g></svg>`
  );
}
