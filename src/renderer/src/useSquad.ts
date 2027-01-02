import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MARKER_MAX_AGE, open, seal, squadKeys, stillHere, withMessage, type SquadKeys, type SquadMember, type SquadMessage, type SquadShot } from '@shared/squad';
import type { Settings } from '@shared/types';
import { api } from './platform';

/** The relay. Everything sent there is encrypted first (see shared/squad.ts). */
const RELAY = 'https://ntfy.sh';

type Joined = NonNullable<Settings['squad']>;

export interface Squad {
  joined: Joined | null;
  members: SquadMember[];
  online: boolean;
  /** Why the last position didn't go out, if it didn't. */
  problem: string | null;
  now: number;
  /** Friends see your quests. */
  sharing: boolean;
  shareQuests: (on: boolean) => void;
  join: (code: string, name: string) => void;
  leave: () => void;
  share: (shot: SquadShot) => void;
}

/** Changes settle first: accepting five quests at a trader is one message, not five. */
const QUESTS_SETTLE = 8000;

/**
 * Off until you create or join a squad; nothing is sent or received before that.
 * `quests`: yours, packed (see squadQuests.ts), or null while they aren't known.
 */
export function useSquad(saved: Settings['squad'], quests: string | null): Squad {
  const { code, name, id } = saved ?? {};
  // Settings are a new object after every change: only a different squad may reconnect.
  const joined = useMemo<Joined | null>(() => (code && name && id ? { code, name, id } : null), [code, name, id]);
  const [members, setMembers] = useState<SquadMember[]>([]);
  const [online, setOnline] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const last = useRef<{ shot: SquadShot; at: number } | null>(null);
  const link = useRef<{ keys: SquadKeys; me: Joined } | null>(null);
  const seq = useRef(0);
  const sharing = !!saved?.quests;
  const mine = useRef<string | null>(null);
  mine.current = sharing ? quests : null;
  const sent = useRef<string | null>(null);

  const send = useCallback(async (kind: SquadMessage['kind'], to = link.current) => {
    if (!to) return;
    seq.current = Math.max(seq.current + 1, Date.now());
    const m: SquadMessage = { kind, id: to.me.id, name: to.me.name, seq: seq.current };
    const age = last.current ? Date.now() - last.current.at : Infinity;
    if (kind !== 'bye' && last.current && age < MARKER_MAX_AGE) Object.assign(m, { shot: last.current.shot, age });
    if (kind !== 'bye') {
      if (mine.current !== null) m.quests = mine.current;
      sent.current = mine.current;
    }
    try {
      await api.squadSend(to.keys.topic, await seal(to.keys.key, m));
      if (link.current === to) setProblem(null);
    } catch (e) {
      if (link.current === to) setProblem(e === 'limit' ? "Today's message limit is used up. Friends won't see new positions from you until tomorrow." : "Your position couldn't be sent. Check your internet connection.");
    }
  }, []);

  useEffect(() => {
    if (!joined) return;
    let gone = false;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let lostAt = 0;
    let answered = 0;
    const listen = (keys: SquadKeys) => {
      source = new EventSource(`${RELAY}/${keys.topic}/sse`);
      source.onopen = () => {
        setOnline(true);
        // Say hello when you arrive, or after a gap long enough to have missed something.
        if (!lostAt || Date.now() - lostAt > 120_000) void send('hi');
        lostAt = Infinity;
      };
      source.onmessage = async (e: MessageEvent<string>) => {
        let text: unknown;
        try {
          text = (JSON.parse(e.data) as { message?: unknown }).message;
        } catch {
          return;
        }
        const m = typeof text === 'string' ? await open(keys.key, text) : null;
        if (!m || gone) return;
        setNow(Date.now());
        setMembers((list) => withMessage(list, m, joined.id, Date.now()));
        if (m.kind === 'hi' && m.id !== joined.id && Date.now() - answered > 5000) {
          answered = Date.now();
          void send('at');
        }
      };
      source.onerror = () => {
        setOnline(false);
        if (!Number.isFinite(lostAt)) lostAt = Date.now();
        // It reconnects by itself, unless the relay refused: then try again later.
        if (source?.readyState !== EventSource.CLOSED) return;
        clearTimeout(retry);
        retry = setTimeout(() => !gone && listen(keys), 30_000);
      };
    };
    void squadKeys(joined.code).then((keys) => {
      if (gone) return;
      link.current = { keys, me: joined };
      listen(keys);
    });
    const tick = setInterval(() => {
      setNow(Date.now());
      setMembers((list) => stillHere(list, Date.now()));
    }, 30_000);
    return () => {
      gone = true;
      source?.close();
      clearTimeout(retry);
      clearInterval(tick);
      link.current = null;
      setMembers([]);
      setOnline(false);
      setProblem(null);
    };
  }, [joined, send]);

  // Quests changed, or sharing was turned on or off: tell friends, unless a message did already.
  useEffect(() => {
    if (!joined) return;
    const t = setTimeout(() => mine.current !== sent.current && void send('at'), QUESTS_SETTLE);
    return () => clearTimeout(t);
  }, [joined, sharing, quests, send]);

  const join = useCallback((code: string, name: string) => {
    const id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
    void api.setSettings({ squad: { code, name, id, quests: true }, squadName: name });
  }, []);
  const leave = useCallback(() => {
    void send('bye');
    void api.setSettings({ squad: null });
  }, [send]);
  const shareQuests = useCallback((on: boolean) => saved && void api.setSettings({ squad: { ...saved, quests: on } }), [saved]);
  const share = useCallback(
    (shot: SquadShot) => {
      last.current = { shot, at: Date.now() };
      void send('at');
    },
    [send],
  );
  return { joined, members, online, problem, now, sharing, join, leave, share, shareQuests };
}
