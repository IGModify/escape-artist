// Quests in a squad. Friends send which quests they have as 4-letter codes (the ids are 24 letters
// long and wouldn't fit in a message); each app works out the maps from its own quest data.
import { objectivesForMap } from './questLogic';
import { questsLeft } from './questView';
import type { ApiMap, ApiTask } from './tarkovTypes';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** More than anyone has at once; keeps the message within its fixed size. */
export const MAX_QUESTS = 80;
const PACKED = new RegExp(`^(?:[A-Za-z0-9_-]{4}){0,${MAX_QUESTS}}$`);

/** 24 bits of a quest id's hash (FNV-1a), as 4 letters. */
export function questCode(id: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  h = (h ^ (h >>> 24)) & 0xffffff;
  return [18, 12, 6, 0].map((s) => LETTERS[(h >> s) & 63]).join('');
}

/** The quests to send: the same ones always give the same text. */
export const packQuests = (ids: string[]) => ids.map(questCode).sort().slice(0, MAX_QUESTS).join('');
export const isPacked = (v: unknown): v is string => typeof v === 'string' && PACKED.test(v);

export interface FriendQuests {
  name: string;
  color: string;
  /** Their quests your data knows, by id. */
  ids: Set<string>;
  /** Map id -> how many of them have something to do there. */
  on: Map<string, number>;
}

const NONE = new Set<string>();

export function friendQuests(friend: { name: string; color: string; quests: string }, tasks: ApiTask[], maps: ApiMap[]): FriendQuests {
  const codes = new Set(friend.quests.match(/.{4}/g));
  const theirs = tasks.filter((t) => codes.has(questCode(t.id)));
  return { name: friend.name, color: friend.color, ids: new Set(theirs.map((t) => t.id)), on: new Map(maps.map((m) => [m.id, questsLeft(objectivesForMap(theirs, m.id), NONE)])) };
}

/** Maps worth playing together: where the most of you have quests first, then where you have the most. */
export function mapsTogether(maps: ApiMap[], mine: Map<string, number>, friends: FriendQuests[]): { map: ApiMap; counts: number[] }[] {
  const people = (c: number[]) => c.filter(Boolean).length;
  const sum = (c: number[]) => c.reduce((a, b) => a + b, 0);
  return maps
    .map((map) => ({ map, counts: [mine.get(map.id) ?? 0, ...friends.map((f) => f.on.get(map.id) ?? 0)] }))
    .filter((r) => people(r.counts) > 0)
    .sort((a, b) => people(b.counts) - people(a.counts) || sum(b.counts) - sum(a.counts) || a.map.name.localeCompare(b.map.name));
}
