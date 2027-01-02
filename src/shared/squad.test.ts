import { describe, expect, it } from 'vitest';
import { ago, cleanName, newCode, open, readCode, readMessage, samePlace, seal, squadKeys, stillHere, withMessage, type SquadMember, type SquadMessage } from './squad';

import { packQuests } from './squadQuests';

const A = '00000000000000aa';
const B = '00000000000000bb';
const shot = { map: 'customs', position: { x: 1.5, y: 2, z: -3 }, yaw: 90 };
const at = (seq: number, extra: Partial<SquadMessage> = {}): SquadMessage => ({ kind: 'at', id: A, name: 'Mert', seq, shot, age: 60_000, ...extra });

describe('squad code', () => {
  it('makes codes it can read back, however they are typed', () => {
    const code = newCode();
    expect(code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    expect(readCode(` ${code.toLowerCase().replace(/-/g, ' ')} `)).toBe(code);
    expect(new Set(Array.from({ length: 50 }, newCode)).size).toBe(50);
    for (const bad of ['', 'K7QM-4TXD', 'K7QM-4TXD-9RW0', 'K7QM-4TXD-9RWAA']) expect(readCode(bad)).toBeNull();
  });
});

describe('squad messages', () => {
  it('only opens with the same code, and never shows its content', async () => {
    const [one, two] = await Promise.all([squadKeys('K7QM-4TXD-9RWA'), squadKeys('K7QM-4TXD-9RWB')]);
    expect(one.topic).toMatch(/^ea[0-9a-f]{32}$/);
    expect(one.topic).not.toBe(two.topic);
    const text = await seal(one.key, at(1));
    expect(atob(text)).not.toContain('Mert');
    expect(text.length).toBe((await seal(one.key, { kind: 'hi', id: A, name: 'M', seq: 2 })).length);
    expect(await open(one.key, text)).toEqual(at(1));
    expect(await open(two.key, text)).toBeNull();
    expect(await open(one.key, (text[20] === 'A' ? 'B' : 'A') + text.slice(1))).toBeNull();
    expect(await open(one.key, 'hello')).toBeNull();
  });
  it('keeps one size that the sender accepts, even with the most quests and a long name', async () => {
    const { key } = await squadKeys('K7QM-4TXD-9RWA');
    const quests = packQuests(Array.from({ length: 100 }, (_, i) => `q${i}`));
    const big = at(Date.now(), { name: '😀'.repeat(8), quests, shot: { map: 'x'.repeat(40), position: { x: -1234.567, y: -1234.567, z: -1234.567 }, yaw: -179.123456789 }, age: 2_699_999 });
    const text = await seal(key, big);
    expect(text.length).toBe((await seal(key, at(1))).length);
    expect(text.length).toBeLessThanOrEqual(1000); // squad_send in src-tauri refuses longer ones
    expect((await open(key, text))?.quests).toBe(quests);
  });
  it('drops malformed messages and unsafe names', () => {
    expect(readMessage({ ...at(1), quests: '<b>' })).toEqual(at(1));
    expect(readMessage({ ...at(1), id: 'x' })).toBeNull();
    expect(readMessage({ ...at(1), kind: 'run' })).toBeNull();
    expect(readMessage({ ...at(1), shot: { ...shot, position: { x: 'a', y: 0, z: 0 } } })?.shot).toBeUndefined();
    expect(readMessage({ ...at(1), name: '<img src=x>' })?.name).toBe('img src=x');
    expect(cleanName('  a\u202Eb\n ' + 'x'.repeat(40))).toHaveLength(16);
  });
});

describe('squad members', () => {
  const join = (list: SquadMember[], m: SquadMessage, now = 1_000_000) => withMessage(list, m, B, now);
  it('follows the newest message and ignores your own', () => {
    let list = join([], at(5));
    expect(list[0]).toMatchObject({ name: 'Mert', shot: { map: 'customs', at: 940_000 } });
    expect(join(list, at(4, { name: 'Old' }))).toBe(list);
    expect(join(list, at(9, { id: B }))).toBe(list);
    list = join(list, { kind: 'hi', id: A, name: 'Mert', seq: 6 });
    expect(list[0]!.shot?.map).toBe('customs');
    expect(join(list, { kind: 'bye', id: A, name: 'Mert', seq: 7 })).toEqual([]);
  });
  it('shows quests only while they are shared', () => {
    let list = join([], at(5, { quests: 'AAAA' }));
    expect(list[0]!.quests).toBe('AAAA');
    list = join(list, at(6));
    expect(list[0]!.quests).toBeNull();
  });
  it('caps the squad and forgets people who went silent', () => {
    let list: SquadMember[] = [];
    for (let i = 0; i < 14; i++) list = join(list, at(1, { id: i.toString(16).padStart(16, '0') }));
    expect(list).toHaveLength(10);
    expect(stillHere(list, 1_000_000)).toBe(list);
    expect(stillHere(list, 1_000_000 + 4 * 3600_000)).toEqual([]);
  });
  it('treats map variants as one place and words ages', () => {
    expect(samePlace('night-factory', 'factory')).toBe(true);
    expect(samePlace('the-lab-dark', 'the-lab')).toBe(true);
    expect(samePlace('woods', 'factory')).toBe(false);
    expect([20_000, 4 * 60_000, 2 * 3600_000].map(ago)).toEqual(['now', '4 min', '2 h']);
  });
});
