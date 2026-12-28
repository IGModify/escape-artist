import { describe, expect, it } from 'vitest';
import { byRoute, shortObjective } from './questView';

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
