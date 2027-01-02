import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ago, cleanName, MARKER_MAX_AGE, MAX_NAME, newCode, readCode, SQUAD_COLORS } from '@shared/squad';
import type { FriendQuests } from '@shared/squadQuests';
import type { Squad } from './useSquad';

const IC_SQUAD =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.800a3.500 3.500 0 0 1 0 6.500M18 14.500c2.300.700 3.500 2.700 3.500 5.500"/></svg>';

/** You in white, then each friend in their colour; a dash where someone has nothing to do. */
export function QuestCounts({ counts, friends }: { counts: number[]; friends: FriendQuests[] }) {
  return (
    <span className="qc" aria-label={counts.map((c, i) => `${i ? friends[i - 1]!.name : 'You'}: ${c}`).join(', ')}>
      {counts.map((c, i) => (
        <i key={i} className={c ? '' : 'none'} style={{ '--c': i ? friends[i - 1]!.color : '#fff' } as CSSProperties} title={`${i ? friends[i - 1]!.name : 'You'}: ${c} quest${c === 1 ? '' : 's'}`}>
          {c || '–'}
        </i>
      ))}
    </span>
  );
}

/** Squad: share screenshot positions with friends who have the same code. */
export function SquadMenu(p: { squad: Squad; name: string; onName: (name: string) => void; mapName: (key: string) => string; friends: FriendQuests[]; together: { map: { id: string; name: string }; counts: number[] }[]; onMap: (id: string) => void }) {
  const { squad } = p;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(p.name);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  const nick = cleanName(name);
  const theirs = readCode(code);
  const copy = () =>
    void navigator.clipboard.writeText(squad.joined!.code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  return (
    <div className="ly" ref={root}>
      <button className={`ly-btn sq-btn${open ? ' open' : ''}${squad.joined ? ' live' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} title={squad.joined ? 'Your squad: friends see your screenshot positions' : 'See friends on your map'}>
        <span className="ly-ic" dangerouslySetInnerHTML={{ __html: IC_SQUAD }} />
        <span className="sq-word">Squad</span>
        {squad.joined && <b>{squad.members.length + 1}</b>}
      </button>
      {open && !squad.joined && (
        <div className="ly-pop sq-pop" role="group" aria-label="Squad">
          <div>
            <label>
              Your nickname
              <input type="text" value={name} maxLength={MAX_NAME} placeholder="What friends see" onChange={(e) => {
                  setName(e.target.value);
                  p.onName(cleanName(e.target.value));
                }} />
            </label>
            <button className="sq-main" disabled={!nick} onClick={() => squad.join(newCode(), nick)}>
              Create a squad
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (nick && theirs) squad.join(theirs, nick);
            }}
          >
            <label>
              Or join with a friend's code
              <input type="text" value={code} maxLength={20} placeholder="XXXX-XXXX-XXXX" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
            </label>
            <button disabled={!nick || !theirs}>Join</button>
          </form>
          <p>Shares your nickname, map, quests, and where you took your last screenshot. It goes through ntfy.sh, encrypted with the code; ntfy.sh sees your IP address.</p>
        </div>
      )}
      {open && squad.joined && (
        <div className="ly-pop sq-pop" role="group" aria-label="Squad">
          <div className="sq-code">
            <b>{squad.joined.code}</b>
            <button onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
          <div>
            <div className="sq-m" style={{ '--c': '#fff' } as CSSProperties}>
              <i />
              <span>{squad.joined.name} (you)</span>
              <em>{squad.online ? 'online' : 'connecting…'}</em>
            </div>
            {squad.members.map((m, i) => (
              <div key={m.id} className="sq-m" style={{ '--c': SQUAD_COLORS[i % SQUAD_COLORS.length] } as CSSProperties}>
                <i />
                <span>{m.name}</span>
                <em>{m.shot && squad.now - m.shot.at < MARKER_MAX_AGE ? `${p.mapName(m.shot.map)} · ${ago(squad.now - m.shot.at)}` : 'no position yet'}</em>
              </div>
            ))}
            {squad.members.length === 0 && <p>Send the code to your friends. They enter it here in their app.</p>}
          </div>
          <div className="tg">
            {p.friends.length > 0 && p.together.length > 0 && (
              <>
                <div className="tg-h">
                  <span>Quests together</span>
                  {['You', ...p.friends.map((f) => f.name)].map((n, i) => (
                    <em key={i} title={n} style={{ '--c': i ? p.friends[i - 1]!.color : '#fff' } as CSSProperties}>
                      {n}
                    </em>
                  ))}
                </div>
                {p.together.slice(0, 5).map((r, i) => (
                  <button key={r.map.id} className={`tg-r${i === 0 && r.counts.filter(Boolean).length > 1 ? ' best' : ''}`} title={`Open ${r.map.name}`} onClick={() => {
                      p.onMap(r.map.id);
                      setOpen(false);
                    }}>
                    <span>{r.map.name}</span>
                    <QuestCounts counts={r.counts} friends={p.friends} />
                  </button>
                ))}
              </>
            )}
            <label className="tg-share">
              <input type="checkbox" checked={squad.sharing} onChange={(e) => squad.shareQuests(e.target.checked)} />
              Share my quests with the squad
            </label>
          </div>
          {squad.problem && <p className="sq-problem">{squad.problem}</p>}
          <p>Anyone with this code sees where you take screenshots{squad.sharing ? ' and your quests' : ''}, until you leave.</p>
          <button className="sq-leave" onClick={squad.leave}>
            Leave squad
          </button>
        </div>
      )}
    </div>
  );
}
