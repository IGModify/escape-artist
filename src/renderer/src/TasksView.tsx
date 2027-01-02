import { useState, type ReactNode } from 'react';
import { bringList, MARKER_LABEL, type MapObjective } from '@shared/questLogic';
import type { Floor } from '@shared/floors';
import { shortObjective } from '@shared/questView';
import type { FriendQuests } from '@shared/squadQuests';
import type { ApiTask } from '@shared/tarkovTypes';
import { glyph } from './icons';
import { Arrow, EYE_OFF, FriendsWith, ItemSlot, KappaBadge, ObjectiveRow, TraderStrip, type NextStop } from './questParts';

export interface QuestGroup {
  task: ApiTask;
  items: MapObjective[];
}

/**
 * The window's Tasks screen, laid out like the game's: traders on top, quests on the left, the open
 * quest on the right. Its parts are laid out around the map, which App draws (grid areas in styles.css).
 */
export function TasksView(p: {
  groups: QuestGroup[];
  open: QuestGroup | null;
  onOpen: (taskId: string) => void;
  traders: { name: string; image?: string | null }[];
  done: Set<string>;
  onToggle: (id: string) => void;
  onHide: (taskId: string, hide: boolean) => void;
  mapName?: string;
  next: NextStop | null;
  stops: { targetId: string }[];
  toExtract: { metres: number; exact: boolean } | null;
  floorsOn: (o: MapObjective) => Floor[];
  pinned: Set<string>;
  onTogglePin: (objectiveId: string) => void;
  friends: FriendQuests[];
  squad: string[];
  route: boolean;
  onRoute: (on: boolean) => void;
  /** Story steps and untracked quests, under the list. */
  extras: ReactNode;
}) {
  const [trader, setTrader] = useState<string | null>(null);
  const [showTicked, setShowTicked] = useState(true);
  const picked = p.groups.some((g) => g.task.trader.name === trader) ? trader : null;
  const ticked = (g: QuestGroup) => g.items.filter((o) => p.done.has(o.objective.id)).length;
  const list = p.groups.filter((g) => (!picked || g.task.trader.name === picked) && (showTicked || ticked(g) < g.items.length));
  const all = p.groups.flatMap((g) => g.items);
  const open = p.open && (list.includes(p.open) ? p.open : (list[0] ?? null));
  const mapName = p.mapName ?? '';
  const heading = !!open && open.task.id === p.next?.objective?.task.id ? p.next : null;
  const lead = open && (open.items.find((o) => !p.done.has(o.objective.id)) ?? open.items[0]!);
  const bring = open ? bringList(open.items) : [];
  const after = heading && p.stops.length > 0 ? p.groups.slice(p.groups.indexOf(open!) + 1).filter((g) => g.items.some((o) => p.stops.some((s) => s.targetId === o.objective.id))) : [];
  return (
    <>
      <div className="tv-strip">
        <TraderStrip groups={p.groups} done={p.done} value={picked} onChange={setTrader} all={p.traders} />
        <div className="tv-sum">
          <b>
            {p.groups.length} quest{p.groups.length === 1 ? '' : 's'} on this map
          </b>
          {p.toExtract && (
            <span>
              To extract: <em>{p.toExtract.exact ? '' : 'about '}{p.toExtract.metres.toLocaleString()} m</em>
            </span>
          )}
          {p.squad.length > 0 && (
            <span>
              Squad: <em>{p.squad.join(', ')}</em>
            </span>
          )}
        </div>
      </div>
      <div className="tv-list">
        <div className="tv-filter">
          <label>
            <input type="checkbox" checked={showTicked} onChange={(e) => setShowTicked(e.target.checked)} />
            Show completed
          </label>
          <label title="The route from your last position, as in Layers">
            <input type="checkbox" checked={p.route} onChange={(e) => p.onRoute(e.target.checked)} />
            Route
          </label>
          <span title="Objectives ticked on this map">
            {all.filter((o) => p.done.has(o.objective.id)).length}/{all.length}
          </span>
        </div>
        <div className="list">
          {list.map((g) => {
            const o = g.items.find((x) => !p.done.has(x.objective.id)) ?? g.items[0]!;
            return (
              <button key={g.task.id} className={`tv-q${g === open ? ' on' : ''}`} aria-pressed={g === open} onClick={() => p.onOpen(g.task.id)}>
                <span className="q-ic" title={MARKER_LABEL[o.kind]} dangerouslySetInnerHTML={{ __html: glyph(o.kind, 19) }} />
                <span className="q-title">
                  {g.task.name} <KappaBadge task={g.task} />
                  <FriendsWith friends={p.friends} id={g.task.id} />
                </span>
                <span className="q-prog">
                  {ticked(g)}/{g.items.length}
                </span>
              </button>
            );
          })}
          {list.length === 0 && (
            <div className="empty">{p.groups.length ? 'Every quest here is ticked off.' : `No tracked quests on ${mapName || 'this map'}. If that's wrong, check Settings → My quests.`}</div>
          )}
          {p.extras}
        </div>
      </div>
      {open && lead && (
        <>
          <div className="tv-head">
            <span className={`next-cap${heading ? '' : ' quiet'}`}>{heading ? 'Next stop' : open.task.trader.name}</span>
            <span className="q-ic" dangerouslySetInnerHTML={{ __html: glyph(lead.kind, 21) }} />
            <span className="q-title">
              {open.task.name} <KappaBadge task={open.task} />
            </span>
            {heading && (
              <>
                {heading.floor && <span className="tv-floor">{heading.floor}</span>}
                <b>{heading.metres.toLocaleString()} m</b>
                <Arrow bearing={heading.bearing} />
              </>
            )}
            <button
              className="icon hide-btn"
              title="Don't track this quest (hides it from the map, list, Bring list and route)"
              aria-label={`Don't track ${open.task.name}`}
              onClick={() => p.onHide(open.task.id, true)}
              dangerouslySetInnerHTML={{ __html: EYE_OFF }}
            />
          </div>
          <div className="tv-text">
            <div className="tv-lead">{shortObjective((heading?.objective ?? lead).objective.description, mapName)}</div>
            {after.length > 0 && <p>Then: {after.map((g) => g.task.name).join(', ')}{p.toExtract ? ', extract' : ''}.</p>}
            {lead.locations.length === 0 && <p>No position on this map: it counts anywhere the objective fits.</p>}
            <p>
              <FriendsWith friends={p.friends} id={open.task.id} />
            </p>
          </div>
          <div className="tv-more list">
            <h4>Objectives</h4>
            <div className="quest">
              {open.items.map((o) => (
                <ObjectiveRow key={o.objective.id} o={o} {...p} mapName={mapName} />
              ))}
            </div>
            {bring.length > 0 && (
              <>
                <h4>Bring</h4>
                <div className="tv-bring">
                  {bring.map((b) => (
                    <div key={b.key}>
                      <ItemSlot item={b.items[0] ?? null} size="s" />
                      <span>
                        {b.label}
                        {b.count > 1 && ` (${b.count})`}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}
