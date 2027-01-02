import { useCallback, useEffect, useRef, useState } from 'react';
import { MARKER_MAX_AGE, open, seal, squadKeys, stillHere, withMessage, type SquadKeys, type SquadMember, type SquadMessage, type SquadShot } from '@shared/squad';
import { api } from './platform';

/** The relay. Everything sent there is encrypted first (see shared/squad.ts). */
const RELAY = 'https://ntfy.sh';
const KEY = 'squad';

interface Joined {
  code: string;
  name: string;
  /** Random per squad, so you aren't recognisable from one squad to the next. */
  id: string;
}

export interface Squad {
  joined: Joined | null;
  members: SquadMember[];
  online: boolean;
  /** Why the last position didn't go out, if it didn't. */
  problem: string | null;
  now: number;
  join: (code: string, name: string) => void;
  leave: () => void;
  share: (shot: SquadShot) => void;
}

const stored = (): Joined | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Joined | null;
  } catch {
    return null;
  }
};

/** Off until you create or join a squad; nothing is sent or received before that. */
export function useSquad(): Squad {
  const [joined, setJoined] = useState<Joined | null>(stored);
  const [members, setMembers] = useState<SquadMember[]>([]);
  const [online, setOnline] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const last = useRef<{ shot: SquadShot; at: number } | null>(null);
  const link = useRef<{ keys: SquadKeys; me: Joined } | null>(null);
  const seq = useRef(0);

  const send = useCallback(async (kind: SquadMessage['kind'], to = link.current) => {
    if (!to) return;
    seq.current = Math.max(seq.current + 1, Date.now());
    const m: SquadMessage = { kind, id: to.me.id, name: to.me.name, seq: seq.current };
    const age = last.current ? Date.now() - last.current.at : Infinity;
    if (kind !== 'bye' && last.current && age < MARKER_MAX_AGE) Object.assign(m, { shot: last.current.shot, age });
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

  const join = useCallback((code: string, name: string) => {
    const id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const me = { code, name, id };
    localStorage.setItem(KEY, JSON.stringify(me));
    localStorage.setItem('squadName', name);
    setJoined(me);
  }, []);
  const leave = useCallback(() => {
    void send('bye');
    localStorage.removeItem(KEY);
    setJoined(null);
  }, [send]);
  const share = useCallback(
    (shot: SquadShot) => {
      last.current = { shot, at: Date.now() };
      void send('at');
    },
    [send],
  );
  return { joined, members, online, problem, now, join, leave, share };
}
