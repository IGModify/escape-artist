// What it takes to leave through an extract. tarkov.dev only has positions, so this is written from
// the EFT wiki's "Extractions" tables (CC BY-SA, read 28 December 2026). Extracts the wiki lists as
// simply open every raid aren't here; the ones it doesn't list at all are in UNLISTED.

export interface ExtractInfo {
  /** What you need or must do; null when it only isn't open every raid. */
  need: string | null;
  /** Not open (or not there) in every raid. */
  chance: boolean;
  /** The wiki doesn't list this extract, so nothing is known about it. */
  unknown?: boolean;
}

const FLARE = 'Fire a green flare into the sky inside the flare area';
const COOP = 'Co-op: a PMC and a Scav leave together';
const CAR = 'Paid car: about 5,000 roubles each (depends on Scav karma), up to 4 players, leaves once';
const CLIMB = 'Red Rebel ice pick and Paracord, no armor vest';
const note = (word: string) => `Note with code word ${word}`;
const always = (need: string): ExtractInfo => ({ need, chance: false });
const sometimes = (need: string | null): ExtractInfo => ({ need, chance: true });
/** Open for PMCs only when green flares burn at it. */
const LIT: ExtractInfo = { need: 'Open when a green flare burns there', chance: true };

const FACTORY: Record<string, ExtractInfo> = {
  Cellars: always('Factory emergency exit key'),
  'Med Tent Gate': always('Factory emergency exit key'),
  "Smugglers' Passage": always(note('Ark')),
};
const GROUND_ZERO: Record<string, ExtractInfo> = {
  'Mira Ave (Flare)': always(`${FLARE}. One spawns every raid on the dead Scav at the yellow bus`),
  'Police Cordon V-Ex': always(CAR),
  'Scav Checkpoint (Co-op)': always(COOP),
  'Tartowers Sales Office': always(note('Adaptation')),
};

const INFO: Record<string, Record<string, ExtractInfo>> = {
  factory: FACTORY,
  'night-factory': FACTORY,
  'ground-zero': GROUND_ZERO,
  'ground-zero-21': GROUND_ZERO,
  customs: {
    'Boiler Room Basement (Co-op)': always(COOP),
    'Dorms V-Ex': sometimes(CAR),
    'Railroad Passage (Flare)': always(FLARE),
    "Smugglers' Boat": always(note('Voron')),
    "Smugglers' Bunker (ZB-1012)": always(note('Voron')),
    'ZB-1013': always('ZB-1013 key, and pull the lever in warehouse 4 at the crane yard'),
  },
  woods: {
    'Bridge V-Ex': sometimes(CAR),
    'Friendship Bridge (Co-Op)': always(COOP),
    'Power Line Passage (Flare)': always(FLARE),
    'Railway Bridge to Tarkov': always('Minefield map (Woods)'),
    'RUAF Gate': LIT,
    'ZB-014': LIT,
    'ZB-016': LIT,
  },
  shoreline: {
    "Climber's Trail": always(CLIMB),
    'Mountain Bunker': always(note('Heartbeat')),
    'Pier Boat': LIT,
    'Road to North V-Ex': always(CAR),
    "Smugglers' Path (Co-op)": always(COOP),
  },
  interchange: {
    'Path to River (Flare)': always(FLARE),
    'Power Station V-Ex': sometimes(CAR),
    'Saferoom Exfil': always('Turn on the power, flush the urinal in Burger Spot, swipe the Object #11SR keycard, then lock the door from inside'),
    'Scav Camp (Co-Op)': always(COOP),
  },
  reserve: {
    'Armored Train': sometimes('Arrives with 16 to 12 minutes left and stays 7 minutes'),
    'Bunker Hermetic Door': always('Pull the lever in the shack west of the white pawn barracks; open for 4 minutes'),
    'Cliff Descent': always(CLIMB),
    'D-2': always('Turn on the power in the underground bunker, then press the button by the sliding door'),
    'Exit to Woods': always('Minefield map (Reserve)'),
    'Scav Lands (Co-Op)': always(COOP),
    'Sewer Manhole': always('No backpack'),
  },
  lighthouse: {
    'Armored Train': always('Arrives with 20 to 15 minutes left and stays 7 minutes'),
    'Mountain Pass': always(CLIMB),
    'Passage by the Lake': always('Minefield map (Lighthouse)'),
    'Road to Reserve V-Ex': sometimes(CAR),
    'Side Tunnel (Co-Op)': always(COOP),
  },
  'streets-of-tarkov': {
    Courtyard: LIT,
    'Klimov Street (Flare)': always(FLARE),
    'Pinewood Basement (Co-Op)': always(COOP),
    'Primorsky Ave Taxi V-Ex': sometimes(CAR),
    "Smugglers' Basement": always(note('Onyx')),
  },
  'the-lab': {
    'Cargo Elevator': always('Restore power in the basement, room G1; works once'),
    'Hangar Gate': always('Open the gate from cabin B24, 2nd floor of the hangar'),
    'Main Elevator': always('Restore power in the basement, opposite room R4'),
    'Medical Block Elevator': always('Restore power in the basement, room G6'),
    'Parking Gate': always('Open the gate from room Y21, 2nd floor, next to R22'),
    'Sewage Conduit': always('Drain the water with the switch on the left of room B1 (about 80 seconds)'),
    'Ventilation Shaft': always('No backpack'),
  },
  'the-labyrinth': {
    "Ariadne's Path": always('Ariadne symbol key'),
    'The Way Up': always('Opens 15 minutes after the raid starts'),
  },
  icebreaker: {
    Helicopter: always(`${FLARE}, and 2,400 euros per player`),
  },
  'end-of-the-line': {
    'Flooded Basement': always('Drain the water from the train station control room, no backpack'),
    "Povodyr's Path": always("Povodyr's map"),
  },
};

/** In the game data, but not in the wiki's tables. */
const UNLISTED: Record<string, string[]> = {
  customs: ['Old Road Gate', 'RUAF Roadblock', 'Sniper Roadblock', 'Factory Shacks', 'Warehouse 4', 'Passage Between Rocks'],
  woods: ['Abandoned UN Post'],
  lighthouse: ['Passage to Shoreline'],
  shoreline: ['Rock Passage', 'Svetliy Dead End', 'CCP Temporary', 'Ruined House Fence'],
  interchange: ['Power plant transformer', 'Emercom Checkpoint', 'Roadside Pipeline'],
  'streets-of-tarkov': ['Scav Checkpoint', 'Basement Entrance'],
  // The wiki only describes the normal Lab.
  'the-lab-dark': ['Cargo Elevator', 'Hangar Gate', 'Main Elevator', 'Medical Block Elevator', 'Parking Gate', 'Sewage Conduit', 'Ventilation Shaft'],
  'ground-zero': ['Pinewood Basement (Co-Op)', 'Scav Bunker', 'Meat Truck Hatch'],
};
const UNKNOWN: ExtractInfo = { need: null, chance: false, unknown: true };

/** What an extract asks of you, or null when it's simply open. */
export function extractInfo(mapNormalizedName: string, name: string | null, side: 'pmc' | 'scav'): ExtractInfo | null {
  // The same place, but only PMCs have to wait for the flares.
  if (mapNormalizedName === 'customs' && name === 'Old Gas Station') return side === 'pmc' ? LIT : null;
  if (!name) return null;
  return INFO[mapNormalizedName]?.[name] ?? (UNLISTED[mapNormalizedName.replace(/-21$/, '')]?.includes(name) ? UNKNOWN : null);
}

/** One line for tooltips and the next stop card. */
export function extractNeeds(i: ExtractInfo): string {
  if (i.unknown) return 'Conditions unknown';
  return [i.need, i.chance ? 'Not every raid' : null].filter(Boolean).join(' · ');
}

/** Every listed extract, for checking the names against the game data. */
export const listedExtracts = () => [
  ...Object.entries(INFO).flatMap(([map, e]) => Object.keys(e).map((name) => ({ map, name }))),
  ...Object.entries(UNLISTED).flatMap(([map, names]) => names.map((name) => ({ map, name }))),
];
