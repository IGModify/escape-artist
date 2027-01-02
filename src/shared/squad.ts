// Squad: friends see where your last screenshot was taken. Messages go through a public relay
// (ntfy.sh), so everything in them is encrypted with a key made from the squad code. The relay only
// sees a random-looking topic name, the size of each message and who (IP) sends and listens.
import { DISPLAY_ALIASES } from './questLogic';
import { isPacked } from './squadQuests';
import type { Vec3 } from './types';

/** No 0/O, 1/I/L, U: easy to read out. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 12;
export const MAX_NAME = 16;
const MAX_MEMBERS = 10;
/** Older positions say nothing about where a friend is. */
export const MARKER_MAX_AGE = 45 * 60_000;
/** Someone silent this long is dropped from the list. */
const MEMBER_MAX_AGE = 3 * 3600_000;

const group = (s: string) => s.match(/.{1,4}/g)?.join('-') ?? '';

/** A new squad code like "K7QM-4TXD-9RWA" (about 59 random bits). */
export function newCode(): string {
  let out = '';
  while (out.length < CODE_LENGTH) {
    // Bytes past the last whole multiple are skipped, so every letter is equally likely.
    for (const b of crypto.getRandomValues(new Uint8Array(24)))
      if (b < 256 - (256 % ALPHABET.length) && out.length < CODE_LENGTH) out += ALPHABET[b % ALPHABET.length];
  }
  return group(out);
}

/** What someone typed or pasted as a code, tidied up; null when it can't be one. */
export function readCode(text: string): string | null {
  const s = text.toUpperCase().replace(/[\s-]/g, '');
  return s.length === CODE_LENGTH && [...s].every((c) => ALPHABET.includes(c)) ? group(s) : null;
}

export const cleanName = (s: string) => s.replace(/[\p{C}<>]/gu, '').trim().slice(0, MAX_NAME);

export interface SquadKeys {
  topic: string;
  key: CryptoKey;
}

/** The relay topic and the encryption key, both from the code. Slow on purpose, against guessing. */
export async function squadKeys(code: string): Promise<SquadKeys> {
  const text = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', text.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode('escape-artist squad v1'), iterations: 600_000 }, base, 384);
  const topic = 'ea' + [...new Uint8Array(bits, 32, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { topic, key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}

export interface SquadShot {
  /** tarkov.dev normalizedName of the map. */
  map: string;
  position: Vec3;
  yaw: number;
}

export interface SquadMessage {
  /** "hi": I'm here, where are you? "at": my position (or just my name). "bye": I left. */
  kind: 'hi' | 'at' | 'bye';
  id: string;
  name: string;
  /** Sender's counter, so a late or repeated message can't undo a newer one. */
  seq: number;
  shot?: SquadShot;
  /** How old the screenshot is, in ms (not a time: clocks differ between PCs). */
  age?: number;
  /** The quests they have (see squadQuests.ts); missing when they don't share them. */
  quests?: string;
}

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

export async function seal(key: CryptoKey, m: SquadMessage): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  // Padded to one size, so the relay can't tell a hello from a position or how many quests you have.
  const text = new TextEncoder().encode(JSON.stringify(m));
  const data = new Uint8Array(Math.max(700, text.length)).fill(32);
  data.set(text);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(12 + sealed.length);
  out.set(iv);
  out.set(sealed, 12);
  return b64(out);
}

/** Decrypts and checks a message; null for anything that isn't exactly one of ours. */
export async function open(key: CryptoKey, text: string): Promise<SquadMessage | null> {
  try {
    if (text.length > 2000) return null;
    const raw = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
    return readMessage(JSON.parse(new TextDecoder().decode(plain)));
  } catch {
    return null;
  }
}

const num = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;

export function readMessage(v: unknown): SquadMessage | null {
  if (!v || typeof v !== 'object') return null;
  const m = v as Record<string, unknown>;
  if (m.kind !== 'hi' && m.kind !== 'at' && m.kind !== 'bye') return null;
  if (typeof m.id !== 'string' || !/^[0-9a-f]{16}$/.test(m.id) || typeof m.name !== 'string' || !num(m.seq, 1e15)) return null;
  const out: SquadMessage = { kind: m.kind, id: m.id, name: cleanName(m.name) || 'Friend', seq: m.seq };
  const s = m.shot as { map?: unknown; position?: Partial<Vec3>; yaw?: unknown } | undefined;
  const at = s?.position;
  if (s && at && typeof s.map === 'string' && /^[a-z0-9-]{1,40}$/.test(s.map) && num(at.x, 1e4) && num(at.y, 1e4) && num(at.z, 1e4) && num(s.yaw, 1e3) && num(m.age, 1e9) && m.age >= 0) {
    out.shot = { map: s.map, position: { x: at.x, y: at.y, z: at.z }, yaw: s.yaw };
    out.age = m.age;
  }
  if (isPacked(m.quests)) out.quests = m.quests;
  return out;
}

export interface SquadMember {
  id: string;
  name: string;
  seq: number;
  /** When we last heard from them, and when their screenshot was taken (our clock). */
  heard: number;
  shot: (SquadShot & { at: number }) | null;
  /** Their packed quests; null when they don't share them. */
  quests: string | null;
}

/** The squad after a message. Yours (they come back from the relay) and outdated ones change nothing. */
export function withMessage(members: SquadMember[], m: SquadMessage, me: string, now: number): SquadMember[] {
  if (m.id === me) return members;
  const old = members.find((x) => x.id === m.id);
  if (old && m.seq <= old.seq) return members;
  if (m.kind === 'bye') return members.filter((x) => x.id !== m.id);
  if (!old && members.length >= MAX_MEMBERS) return members;
  const next: SquadMember = { id: m.id, name: m.name, seq: m.seq, heard: now, shot: m.shot ? { ...m.shot, at: now - (m.age ?? 0) } : (old?.shot ?? null), quests: m.quests ?? null };
  // Members keep their place, so they keep their colour.
  return old ? members.map((x) => (x === old ? next : x)) : [...members, next];
}

export const stillHere = (members: SquadMember[], now: number) => {
  const left = members.filter((m) => now - m.heard < MEMBER_MAX_AGE);
  return left.length === members.length ? members : left;
};

/** Night Factory and Factory (or Ground Zero 21+) are the same place. */
export const samePlace = (a: string, b: string) => (DISPLAY_ALIASES[a] ?? a) === (DISPLAY_ALIASES[b] ?? b);

export function ago(ms: number): string {
  const min = Math.floor(ms / 60_000);
  return min < 1 ? 'now' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h`;
}

/** Told apart from each other and from the map's own marker colours. */
export const SQUAD_COLORS = ['#4fd1e0', '#f08cc0', '#b9e04f', '#ff9d4d', '#a99bff'];
