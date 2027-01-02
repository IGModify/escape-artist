import { describe, expect, it } from 'vitest';
import { countFound, keepList, upcomingTasks } from './keep';
import { questStates } from './questLogic';
import type { ApiObjective, ApiTask } from './tarkovTypes';
import type { QuestEvent } from './types';

const item = (id: string) => ({ id, name: `Item ${id}`, shortName: id });
const give = (id: string, items: string[], count: number, foundInRaid = true, extra: Partial<ApiObjective> = {}): ApiObjective => ({
  id, type: 'giveItem', description: `Hand over ${id}`, optional: false, maps: [], items: items.map(item), count, foundInRaid, ...extra,
});
const task = (id: string, objectives: ApiObjective[] = [], needs: [string, string[]][] = [], factionName = 'Any'): ApiTask =>
  ({ id, name: id, factionName, objectives, taskRequirements: needs.map(([t, status]) => ({ task: { id: t }, status })) }) as unknown as ApiTask;
const log = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, status]) => [k, { taskId: k, status }])) as unknown as Record<string, QuestEvent>;

describe('keepList', () => {
  it('adds up one item over several quests, found in raid apart', () => {
    const list = keepList([task('a', [give('1', ['salewa'], 3)]), task('b', [give('2', ['salewa'], 2), give('3', ['salewa'], 1, false)])], new Set());
    expect(list.map((e) => [e.key, e.left, e.uses.length])).toEqual([['fir:salewa', 5, 2], ['any:salewa', 1, 1]]);
    expect(list[0]!.label).toBe('Item salewa');
  });
  it('drops handed-in ones from the count and lists finished items last', () => {
    const list = keepList([task('a', [give('1', ['x'], 3), give('2', ['y'], 1)])], new Set(['1']));
    expect(list.map((e) => [e.items[0]!.id, e.left])).toEqual([['y', 1], ['x', 0]]);
  });
  it('describes "any of these" by the objective, and skips money, optional and other objectives', () => {
    const t = task('a', [
      give('1', ['x', 'y'], 2),
      give('2', ['5449016a4bdc2d6f028b456f'], 100000, false),
      give('3', ['z'], 1, true, { optional: true }),
      give('4', ['z'], 1, true, { type: 'findItem' }),
    ]);
    expect(keepList([t], new Set()).map((e) => e.label)).toEqual(['Hand over 1']);
  });
});

describe('countFound', () => {
  const tasks = [task('a', [give('1', ['x'], 2)]), task('b', [give('2', ['x'], 3)])];
  const press = (found: Record<string, number>, by: 1 | -1, done: string[] = []) => {
    const c = countFound(keepList(tasks, new Set(done), found)[0]!, by);
    return c && { ...found, [c.objectiveId]: c.found };
  };
  it('fills one quest after the other, and stops at what is wanted', () => {
    let found: Record<string, number> = {};
    for (let i = 0; i < 5; i++) found = press(found, 1)!;
    expect(found).toEqual({ 1: 2, 2: 3 });
    expect(press(found, 1)).toBeNull();
    expect(press(found, -1)).toEqual({ 1: 2, 2: 2 });
    expect(press({}, -1)).toBeNull();
  });
  it('forgets what was handed in', () => {
    const found = { 1: 2, 2: 1 };
    expect(keepList(tasks, new Set(), found)[0]).toMatchObject({ left: 5, have: 3 });
    expect(keepList(tasks, new Set(['1']), found)[0]).toMatchObject({ left: 3, have: 1 });
    expect(keepList([tasks[1]!], new Set(), found)[0]).toMatchObject({ left: 3, have: 1 });
  });
});

describe('upcomingTasks', () => {
  const next = (tasks: ApiTask[], l: Record<string, string>) => upcomingTasks(tasks, questStates(tasks, log(l), {}), log(l)).map((t) => t.id);
  const c = ['complete'];
  it('lists quests whose requirements are all finished or active', () => {
    const tasks = [task('a'), task('b', [], [['a', c]]), task('c', [], [['b', c]]), task('d', [], [['c', c]]), task('e', [], [['b', c], ['x', c]]), task('x')];
    expect(next(tasks, { a: 'finished', b: 'started' })).toEqual(['c']);
  });
  it('needs a failed quest only where the data says so', () => {
    const tasks = [task('a'), task('b', [], [['a', c]]), task('f', [], [['a', ['failed']]])];
    expect(next(tasks, { a: 'failed' })).toEqual(['f']);
    expect(next(tasks, { a: 'finished' })).toEqual(['b']);
  });
  it("leaves out the other faction's quests once the log shows yours", () => {
    const tasks = [task('a'), task('u0', [], [], 'USEC'), task('u', [], [['a', c]], 'USEC'), task('b', [], [['a', c]], 'BEAR')];
    expect(next(tasks, { a: 'finished' })).toEqual(['u', 'b']);
    expect(next(tasks, { a: 'finished', u0: 'finished' })).toEqual(['u']);
  });
});
