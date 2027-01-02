import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { killCount, MARKER_LABEL, objectiveItem, type MapObjective } from '@shared/questLogic';
import { extractNeeds, type ExtractInfo } from '@shared/extractInfo';
import { floorChip, type Floor } from '@shared/floors';
import { shortObjective } from '@shared/questView';
import type { FriendQuests } from '@shared/squadQuests';
import type { ApiTask } from '@shared/tarkovTypes';
import { exfilGlyph, glyph, type ColorKey } from './icons';

export const EYE_OFF =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18"/><path d="M10.6 6.1A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.1 3.7M6.6 6.6C3.7 8.4 2 12 2 12s3.5 6 10 6c1.6 0 3-.4 4.2-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

/** Purple "K": this quest is needed for the Kappa container. */
export function KappaBadge({ task }: { task: ApiTask }) {
  return task.kappaRequired ? (
    <span className="kappa" title="Required for Kappa">
      K
    </span>
  ) : null;
}

/** Where to go next: a quest objective, or the extract once nothing is left. */
export interface NextStop {
  objective: MapObjective | null;
  extract: { name: string | null; info: ExtractInfo | null } | null;
  metres: number;
  floor: string | null;
  /** Its direction on the map as drawn, degrees clockwise from the top. */
  bearing: number;
}

/** An item's picture in an inventory slot; nothing when there's no picture or it can't load. */
export function ItemSlot({ item, size }: { item: { name: string; iconLink?: string | null } | null; size: 's' | 'l' }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!item?.iconLink || failed === item.iconLink) return null;
  return (
    <span className={`slot ${size}`} title={item.name}>
      <img src={item.iconLink} alt="" decoding="async" onError={() => setFailed(item.iconLink ?? null)} />
    </span>
  );
}

export function NextStopCard({ next, mapName, colors }: { next: NextStop; mapName: string; colors: Record<ColorKey, string> }) {
  const o = next.objective;
  const item = o ? objectiveItem(o.objective) : null;
  const info = next.extract?.info;
  return (
    <div className="next-card" title={o ? `${o.task.name}: ${o.objective.description}` : undefined}>
      <div className="next-foot" title="Straight line from your last screenshot; the arrow points the way it lies on the map">
        <span className="next-cap">{o ? 'Next stop' : 'Nearest extract'}</span>
        <b>{next.metres.toLocaleString()} m</b>
        {next.floor && <span>{next.floor}</span>}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" style={{ transform: `rotate(${next.bearing}deg)` }} aria-hidden="true">
          <path d="M12 2l7 19-7-4-7 4z" />
        </svg>
      </div>
      <div className="next-main">
        {item?.iconLink ? (
          <ItemSlot item={item} size="l" />
        ) : (
          <span
            className="slot l"
            style={{ color: o ? colors[o.kind] : colors.exfil }}
            dangerouslySetInnerHTML={{ __html: o ? glyph(o.kind, 26) : exfilGlyph(26) }}
          />
        )}
        <div className="next-body">
          <div className="next-text">{o ? shortObjective(o.objective.description, mapName) : (next.extract?.name ?? 'Extract')}</div>
          {o && <div className="next-sub">{o.task.name}</div>}
          {info && <div className="next-sub">{extractNeeds(info)}</div>}
        </div>
      </div>
    </div>
  );
}

/** The traders you have quests from here, as in the game's Tasks screen. Click one for only their quests. */
export function TraderStrip(p: { groups: { task: ApiTask; items: MapObjective[] }[]; done: Set<string>; value: string | null; onChange: (name: string | null) => void; /** Every trader, to show the ones without quests here dimmed. */ all?: { name: string; image?: string | null }[] }) {
  const traders = new Map<string, { image?: string | null; quests: number; ticked: number; total: number }>();
  for (const t of p.all ?? []) traders.set(t.name, { image: t.image, quests: 0, ticked: 0, total: 0 });
  for (const { task, items } of p.groups) {
    const t = traders.get(task.trader.name) ?? { image: task.trader.imageLink, quests: 0, ticked: 0, total: 0 };
    t.quests++;
    t.total += items.length;
    t.ticked += items.filter((o) => p.done.has(o.objective.id)).length;
    traders.set(task.trader.name, t);
  }
  // The wheel moves the strip sideways, until its end: then it scrolls the list as usual.
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current!;
    const wheel = (e: WheelEvent) => {
      const before = el.scrollLeft;
      if (e.deltaX || e.ctrlKey) return;
      el.scrollLeft += e.deltaY;
      if (el.scrollLeft !== before) e.preventDefault();
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  return (
    <div className="ts" ref={strip} role="group" aria-label="Show one trader's quests">
      {[...traders].map(([name, t]) => {
        const on = name === p.value;
        return (
          <button key={name} className={on ? 'on' : ''} disabled={!t.quests} aria-pressed={on} title={!t.quests ? `No quests from ${name} here` : on ? 'Show every trader' : `Only ${name}'s quests`} onClick={() => p.onChange(on ? null : name)}>
            <span className="ts-im">
              {t.image && <img src={t.image} alt="" decoding="async" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />}
              <span className="ts-n">{t.quests}</span>
            </span>
            <span className="ts-nm">{name}</span>
            <span className="ts-pr" title="Objectives ticked on this map">
              {t.quests ? `${t.ticked}/${t.total}` : '–'}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The next stop in one line: over the overlay's map and list. */
export function NextBar({ next, mapName }: { next: NextStop; mapName: string }) {
  const o = next.objective;
  const text = o ? shortObjective(o.objective.description, mapName) : (next.extract?.name ?? 'Extract');
  return (
    <div className="next-foot next-bar" title={o ? `${o.task.name}: ${o.objective.description}` : undefined}>
      <span className="next-cap">{o ? 'Next stop' : 'Extract'}</span>
      <span className="next-what">{text}</span>
      <b>{next.metres.toLocaleString()} m</b>
      <Arrow bearing={next.bearing} />
    </div>
  );
}

export function Arrow({ bearing }: { bearing: number }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" style={{ transform: `rotate(${bearing}deg)` }} aria-hidden="true">
      <path d="M12 2l7 19-7-4-7 4z" />
    </svg>
  );
}

/** Friends who have this quest too. */
export function FriendsWith({ friends, id }: { friends: FriendQuests[]; id: string }) {
  return friends
    .filter((f) => f.ids.has(id))
    .map((f, i) => (
      <span key={i} className="q-with" style={{ '--c': f.color } as CSSProperties} title={`${f.name} has this quest too`}>
        {f.name}
      </span>
    ));
}

/** One objective: tick, what to do, its floor and item. */
export function ObjectiveRow({ o, mapName, ...p }: {
  o: MapObjective;
  mapName: string;
  done: Set<string>;
  onToggle: (id: string) => void;
  floorsOn: (o: MapObjective) => Floor[];
  pinned: Set<string>;
  onTogglePin: (objectiveId: string) => void;
}) {
  const on = p.floorsOn(o);
  const chip = floorChip(on);
  return (
    <label className={`obj${p.done.has(o.objective.id) ? ' done' : ''}`}>
      <input type="checkbox" checked={p.done.has(o.objective.id)} onChange={() => p.onToggle(o.objective.id)} />
      <span className="obj-ic" title={MARKER_LABEL[o.kind]} dangerouslySetInnerHTML={{ __html: glyph(o.kind, 14) }} />
      <span className="obj-text" title={o.objective.description}>
        {killCount(o.objective) !== null && (
          <span className="obj-kills" title={`${killCount(o.objective)} kills needed`}>
            ×{killCount(o.objective)}
          </span>
        )}
        {shortObjective(o.objective.description, mapName)}
        {o.objective.optional && <em> (optional)</em>}
        {o.locations.length === 0 && <em className="muted"> · {!o.anyMap ? 'no map position' : /\b(Raiders|Rogues)$/.test(o.objective.description) ? 'any map they spawn on' : 'any map'}</em>}
        {(o.areas.length > 0 || o.spots.flat().length > 1) && (
          <button
            className={`obj-pin${p.pinned.has(o.objective.id) ? ' on' : ''}`}
            title={o.areas.length > 0 ? 'Show the kill zone on the map' : 'Show every spawn point on the map'}
            onClick={(ev) => {
              ev.preventDefault(); // inside the objective's label: don't tick it off
              p.onTogglePin(o.objective.id);
            }}
          >
            {o.areas.length > 0 ? 'Zone' : `Spawns (${o.spots.flat().length})`}
          </button>
        )}
      </span>
      {chip && (
        <span className="obj-floor" title={on.map((f) => f.name).join(' / ')}>
          {chip}
        </span>
      )}
      <ItemSlot item={objectiveItem(o.objective)} size="s" />
    </label>
  );
}
