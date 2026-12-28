import { describe, expect, it } from 'vitest';
import { byRoute, questsLeft, screenBearing, shortObjective } from './questView';

describe('shortObjective', () => {
  it('drops the shown map from the end of the text', () => {
    expect(shortObjective('Eliminate Scavs on Customs', 'Customs')).toBe('Eliminate Scavs');
    expect(shortObjective('Scout the hazard dome in The Lab (In one raid)', 'The Lab')).toBe('Scout the hazard dome (In one raid)');
    expect(shortObjective('Eliminate any target on Streets of Tarkov', 'Streets of Tarkov')).toBe('Eliminate any target');
  });
  it('knows the base map of a variant', () => {
    expect(shortObjective('Eliminate PMCs in Factory', 'Night Factory')).toBe('Eliminate PMCs');
    expect(shortObjective('Eliminate PMCs on Ground Zero', 'Ground Zero 21+')).toBe('Eliminate PMCs');
    expect(shortObjective('Scout the server room in The Lab', 'The Lab (Dark)')).toBe('Scout the server room');
  });
  it('keeps lists of maps, other maps and places named after a map', () => {
    for (const [text, map] of [
      ['Eliminate Scavs on Woods, Ground Zero, or Customs', 'Woods'],
      ['Eliminate Scavs on Woods, Ground Zero, or Customs', 'Customs'],
      ['Plant the camera at the Woods transit on Lighthouse', 'Woods'],
      ['Survive and extract from Customs', 'Customs'],
      ['Eliminate Scavs on Woods', 'Customs'],
    ] as const)
      expect(shortObjective(text, map)).toBe(text);
  });
});

describe('byRoute', () => {
  const q = (name: string, ...ids: string[]) => ({ name, items: ids.map((id) => ({ objective: { id } })) });
  it('puts quests in the order of their first stop, the rest after them unchanged', () => {
    const quests = [q('none', 'x'), q('late', 'c'), q('none2', 'y'), q('early', 'z', 'a')];
    const stops = [{ targetId: 'a' }, { targetId: 'c' }];
    expect(byRoute(quests, stops).map((x) => x.name)).toEqual(['early', 'late', 'none', 'none2']);
    expect(byRoute(quests, []).map((x) => x.name)).toEqual(quests.map((x) => x.name));
  });
});

describe('questsLeft', () => {
  const o = (task: string, id: string, optional = false) => ({ task: { id: task }, objective: { id, optional } });
  it('counts quests with something left, ignoring optional objectives', () => {
    const list = [o('a', '1'), o('a', '2'), o('b', '3'), o('c', '4', true)];
    expect(questsLeft(list, new Set())).toBe(2);
    expect(questsLeft(list, new Set(['1']))).toBe(2);
    expect(questsLeft(list, new Set(['1', '2']))).toBe(1);
  });
});

describe('screenBearing', () => {
  const at = (x: number, z: number) => ({ x, y: 0, z });
  // Like tarkov.dev's maps: 180° view, so +x is left and +z is down on the screen.
  const d = { transform: [0.5, 0, 0.5, 0], coordinateRotation: 180 } as unknown as Parameters<typeof screenBearing>[0];
  const deg = (turn: number, x: number, z: number) => (Math.round(screenBearing(d, turn, at(0, 0), at(x, z))) + 360) % 360;
  it('points the way the target lies on the drawn map, and follows the turn', () => {
    expect([deg(0, 0, -10), deg(0, -10, 0), deg(0, 0, 10), deg(0, 10, 0)]).toEqual([0, 90, 180, 270]);
    expect(deg(90, 0, -10)).toBe(90);
  });
});
