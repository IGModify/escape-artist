// How the quest list is worded and ordered (pure helpers for the Quests panel).
import type { MapDisplay } from './tarkovTypes';
import type { Vec3 } from './types';

/**
 * An objective's text without the map it's on: the list is already for one map, so "Eliminate Scavs
 * on Customs" reads "Eliminate Scavs". Only a map name closing the sentence goes (a note like
 * "(In one raid)" may follow); lists of maps ("on Customs or Woods") and places named after a map
 * stay whole. Variants (Night Factory, Ground Zero 21+) use their base map's name in quest texts.
 */
export function shortObjective(description: string, mapName: string): string {
  const base = mapName
    .replace(/^Night /, '')
    .replace(/ 21\+$/, '')
    .replace(/ \(.+\)$/, '')
    .replace(/^The /, '');
  const name = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const short = description.replace(new RegExp(`\\s+(?:on|in|at)\\s+(?:the\\s+)?${name}(?=\\s*(?:\\([^()]*\\))?\\s*$)`, 'i'), '');
  return short.trim() || description;
}

/** Quests in the order the route visits them; the ones it doesn't visit follow, as they were. */
export function byRoute<T extends { items: { objective: { id: string } }[] }>(quests: T[], stops: { targetId: string }[]): T[] {
  const at = new Map(stops.map((s, i) => [s.targetId, i]));
  const first = (q: T) => Math.min(...q.items.map((o) => at.get(o.objective.id) ?? Number.MAX_SAFE_INTEGER));
  return [...quests].sort((a, b) => first(a) - first(b));
}

/** How many quests still have something to do here (optional objectives don't count). */
export function questsLeft(objectives: { task: { id: string }; objective: { id: string; optional?: boolean | null } }[], done: Set<string>): number {
  return new Set(objectives.filter((o) => !o.objective.optional && !done.has(o.objective.id)).map((o) => o.task.id)).size;
}

/**
 * Which way `to` lies from `from` on the map as drawn, in degrees clockwise from the top of the
 * screen. Same projection as the map view (`turn` is the user's own rotation of the map).
 */
export function screenBearing(d: MapDisplay, turn: number, from: Vec3, to: Vec3): number {
  const a = (((d.coordinateRotation ?? 0) - turn) * Math.PI) / 180;
  const [sx, , sy] = d.transform ?? [1, 0, -1, 0];
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const right = sx * (dx * Math.cos(a) - dz * Math.sin(a));
  const down = -sy * (dx * Math.sin(a) + dz * Math.cos(a));
  return (Math.atan2(right, -down) * 180) / Math.PI;
}
