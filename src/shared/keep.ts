// What not to sell: the items your quests, and the ones right after them, want handed in. All of it
// comes from the quest data and your quest log, so the list looks after itself.
import type { ApiItem, ApiTask } from './tarkovTypes';
import type { QuestInfo } from './questLogic';
import type { QuestEvent } from './types';

export interface KeepUse {
  task: ApiTask;
  objectiveId: string;
  count: number;
  /** Ticked as handed in: the logs only say when the whole quest is done. */
  done: boolean;
  /** How many of these you said you have. */
  found: number;
}

export interface KeepItem {
  key: string;
  /** One item, or every item that counts ("any medicine"). */
  items: ApiItem[];
  /** The item's name, or the objective's text when several items count. */
  label: string;
  foundInRaid: boolean;
  /** How many are still wanted. */
  left: number;
  /** How many of those you said you have: the app can't see your stash. */
  have: number;
  uses: KeepUse[];
}

/** Roubles, dollars and euros: nobody needs telling to keep money. */
const MONEY = new Set(['5449016a4bdc2d6f028b456f', '5696686a4bdc2da3298b456a', '569668774bdc2da2298b4568']);

/** The items `tasks` want handed in, one entry per item (found in raid ones apart), handed-in ones last. */
export function keepList(tasks: ApiTask[], done: Set<string>, found: Record<string, number> = {}): KeepItem[] {
  const out = new Map<string, KeepItem>();
  for (const task of tasks) {
    for (const o of task.objectives) {
      const items = o.items ?? [];
      if (o.type !== 'giveItem' || o.optional || !items.length || items.every((i) => MONEY.has(i.id))) continue;
      const foundInRaid = !!o.foundInRaid;
      const key = `${foundInRaid ? 'fir' : 'any'}:${items.map((i) => i.id).sort().join('|')}`;
      const count = o.count ?? 1;
      const use: KeepUse = { task, objectiveId: o.id, count, done: done.has(o.id), found: Math.min(found[o.id] ?? 0, count) };
      const e = out.get(key) ?? { key, items, label: items.length > 1 ? o.description : items[0]!.name, foundInRaid, left: 0, have: 0, uses: [] };
      e.uses.push(use);
      if (!use.done) {
        e.left += use.count;
        e.have += use.found;
      }
      out.set(key, e);
    }
  }
  return [...out.values()].sort((a, b) => Number(a.left === 0) - Number(b.left === 0));
}

/**
 * One more (or one fewer) of an item found: the new count for one of its objectives. Counts belong to
 * objectives, so they go away with the quest that took the items. Null when there's nothing to change.
 */
export function countFound(item: KeepItem, by: 1 | -1): { objectiveId: string; found: number } | null {
  const open = item.uses.filter((u) => !u.done);
  const use = by > 0 ? open.find((u) => u.found < u.count) : [...open].reverse().find((u) => u.found > 0);
  return use ? { objectiveId: use.objectiveId, found: use.found + by } : null;
}

/**
 * The quests one step ahead: every quest they need is finished or active now. Quests for the other
 * PMC faction are left out once your log shows which one you are.
 */
export function upcomingTasks(tasks: ApiTask[], states: Map<string, QuestInfo>, log: Record<string, QuestEvent>): ApiTask[] {
  const own = tasks.find((t) => isFaction(t) && log[t.id])?.factionName;
  return tasks.filter((t) => {
    const st = states.get(t.id);
    if (st?.active || st?.closed || !t.taskRequirements.length) return false;
    if (own && isFaction(t) && t.factionName !== own) return false;
    return t.taskRequirements.every((r) => {
      const need = r.task && states.get(r.task.id);
      if (!r.task || !need) return false;
      if (log[r.task.id]?.status === 'failed') return r.status.includes('failed');
      return (need.closed || need.active) && (r.status.includes('complete') || r.status.includes('active'));
    });
  });
}

const isFaction = (t: ApiTask) => t.factionName === 'USEC' || t.factionName === 'BEAR';
