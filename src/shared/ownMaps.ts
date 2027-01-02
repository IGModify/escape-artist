// Maps tarkov.dev has no drawing of yet, drawn in the app itself. As soon as tarkov.dev's map
// config has one, that is used instead (see displayFor).
import type { MapDisplay } from './tarkovTypes';

const PREFIX = 'own:';

const OWN_MAPS: Record<string, MapDisplay> = {
  // Adapted from re3mr's map (CC BY-NC-SA 4.0); the file itself says what was changed. Each floor was
  // fitted to the game's loot, spawn and extract positions, which land in the rooms drawn there.
  'end-of-the-line': {
    key: 'end-of-the-line',
    projection: 'interactive',
    transform: [0.5, 0, 0.5, 0],
    coordinateRotation: 180,
    bounds: [[125, -150], [-205, 235]],
    minZoom: 2,
    maxZoom: 6,
    svgPath: `${PREFIX}end-of-the-line`,
    svgLayer: 'Train_Junction',
    baseName: 'Train Junction',
    credit: 'Map by re3mr.com (CC BY-NC-SA 4.0), adapted',
    heightRange: [-1000, 1],
    layers: [
      {
        // The pump control room and the utility room, halfway up beside the tracks.
        name: 'Control Rooms',
        svgLayer: 'Control_Rooms',
        level: 0.5,
        extents: [
          { height: [-14, 1], bounds: [[[76, -26], [50, 26], 'Control Room']] },
          { height: [-9, 1], bounds: [[[30, -110], [5, -60], 'Utility Room']] },
        ],
      },
      // The stairs up from the station (x below -45) reach a little higher than the rest of the floor.
      { name: '1st Floor', svgLayer: 'Floor_1', level: 1, extents: [{ height: [1, 8.7] }, { height: [1, 10], bounds: [[[-45, -40], [-90, 40]]] }] },
      { name: '2nd Floor', svgLayer: 'Floor_2', level: 2, extents: [{ height: [8.7, 13] }] },
      // The ventilation shaft (x below -18) spans the 4th floor's heights, so its floors come first.
      { name: '3rd Floor', svgLayer: 'Floor_3', level: 3, extents: [{ height: [13, 17] }, { height: [17, 19], bounds: [[[-18, -40], [-60, 40]]] }] },
      { name: '5th Floor', svgLayer: 'Floor_5', level: 5, extents: [{ height: [20.5, 24] }, { height: [19, 20.5], bounds: [[[-18, -40], [-60, 40]]] }] },
      { name: '4th Floor', svgLayer: 'Floor_4', level: 4, extents: [{ height: [17, 20.5] }] },
      { name: '6th Floor', svgLayer: 'Floor_6', level: 6, extents: [{ height: [24, 1000] }] },
    ],
  },
};

export const ownDisplay = (normalizedName: string): MapDisplay | null => OWN_MAPS[normalizedName] ?? null;
/** Is the drawing part of the app (not downloaded)? */
export const isOwn = (d: MapDisplay) => !!d.svgPath?.startsWith(PREFIX);
