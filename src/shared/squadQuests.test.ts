import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { friendQuests, isPacked, mapsTogether, MAX_QUESTS, packQuests, questCode } from './squadQuests';
import type { ApiMap, ApiTask } from './tarkovTypes';

const maps = ['customs', 'woods', 'shoreline'].map((id) => ({ id, name: id, normalizedName: id })) as ApiMap[];
const task = (id: string, ...on: string[]) =>
  ({ id, name: id, objectives: on.map((m) => ({ id: `${id}-${m}`, type: 'visit', description: '', optional: false, maps: [{ id: m }], zones: [] })) }) as unknown as ApiTask;
const tasks = [task('a', 'customs'), task('b', 'customs', 'woods'), task('c', 'shoreline')];
const friend = (name: string, ids: string[]) => friendQuests({ name, color: '#fff', quests: packQuests(ids) }, tasks, maps);

describe('squad quests', () => {
  it('packs quests the same way whatever their order, and only reads what it packed', () => {
    expect(packQuests(['b', 'a'])).toBe(packQuests(['a', 'b']));
    expect(isPacked(packQuests(Array.from({ length: 200 }, (_, i) => `q${i}`)))).toBe(true);
    expect(packQuests(Array.from({ length: 200 }, (_, i) => `q${i}`))).toHaveLength(MAX_QUESTS * 4);
    for (const bad of ['abc', 'ab<d', 'A'.repeat(MAX_QUESTS * 4 + 4), 5, null]) expect(isPacked(bad)).toBe(false);
  });
  it("counts a friend's quests per map, skipping ones it doesn't know", () => {
    const f = friend('Mert', ['a', 'b', 'from a newer game version']);
    expect([...f.ids]).toEqual(['a', 'b']);
    expect([f.on.get('customs'), f.on.get('woods'), f.on.get('shoreline')]).toEqual([2, 1, 0]);
  });
  it('puts the map most of you have quests on first', () => {
    const rows = mapsTogether(maps, new Map([['shoreline', 9], ['woods', 1]]), [friend('Mert', ['b']), friend('Ece', ['a'])]);
    expect(rows.map((r) => [r.map.id, r.counts])).toEqual([['customs', [0, 1, 1]], ['woods', [1, 1, 0]], ['shoreline', [9, 0, 0]]]);
  });
  it.skipIf(!existsSync('build/snapshot/tasks.json'))('gives every quest in the game its own code', () => {
    const ids = Object.keys(JSON.parse(readFileSync('build/snapshot/tasks.json', 'utf8')).data.tasks);
    expect(new Set(ids.map(questCode)).size).toBe(ids.length);
  });
});
