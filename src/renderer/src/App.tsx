import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import {
  activeTasks,
  bringList,
  displayFor,
  extractsFor,
  insideDisplay,
  questStates,
  MARKER_LABEL,
  isTransitTask,
  killCount,
  mapByNameId,
  mapForPosition,
  nearestSpawn,
  anyMapObjectives,
  objectivesForMap,
  objectiveItem,
  blackDivisionZones,
  isRareMap,
  playableMaps,
  playerSpawns,
  type BotZone,
  type MapObjective,
} from '@shared/questLogic';
import { mapExtracts, mapPois, type MapPoi } from '@shared/mapPois';
import { mapBring, type BringSection } from '@shared/mapBring';
import { isOwn } from '@shared/ownMaps';
import { byRoute, questsLeft, screenBearing, shortObjective } from '@shared/questView';
import { extractInfo, extractNeeds, type ExtractInfo } from '@shared/extractInfo';
import { SQUAD_COLORS, type SquadMember } from '@shared/squad';
import { friendQuests, mapsTogether, packQuests, type FriendQuests } from '@shared/squadQuests';
import { toneMap } from '@shared/mapTone';
import { DEFAULT_HOTKEYS, hotkey, hotkeyLabel, readHotkey, type HotkeyAction } from '@shared/hotkeys';
import { countFound, keepList, upcomingTasks, type KeepItem } from '@shared/keep';
import { defaultFloor, floorChip, floorOf, floorSequence, floorsFor, type Floor } from '@shared/floors';
import { imagesForObjective, type GuideImage } from '@shared/questImages';
import { solveRoute } from '@shared/route';
import { activeSteps, chapterState, pathSteps, stepsUpTo, storyForMap, type ChapterState, type StoryChapter, type StoryStart } from '@shared/story';
import type { ApiMap, ApiTask, TarkovData } from '@shared/tarkovTypes';
import { GAME_MODE_LABEL, type GameMode, type MainState, type Settings, type Vec3 } from '@shared/types';
import { COLOR_GROUPS, colorsFrom, DEFAULT_COLORS, exfilGlyph, glyph, type ColorKey } from './icons';
import { MapView } from './MapView';
import { QuestCounts, SquadMenu } from './SquadMenu';
import { useSquad } from './useSquad';
import { appVersion, checkForUpdate, installUpdate, type UpdateState } from './updates';
import type { Update } from '@tauri-apps/plugin-updater';
import { api } from './platform';

type Tab = 'map' | 'quests' | 'loadout' | 'story' | 'settings';
// Window dragging: Tauri moves the window from elements marked data-tauri-drag-region.

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export function App() {
  const [main, setMain] = useState<MainState | null>(null);
  const [baseData, setData] = useState<TarkovData | null>(null);
  /** baseData with the shown mode's own quests; until it's loaded, baseData is used. */
  const [modeData, setModeData] = useState<{ base: TarkovData; mode: GameMode; data: TarkovData } | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  // App updates: one check a few seconds after start (after the quest data), or from Settings.
  const [appUpdate, setAppUpdate] = useState<UpdateState>({ kind: 'idle' });
  const [version, setVersion] = useState('');
  useEffect(() => {
    void appVersion().then(setVersion, () => undefined);
    const t = setTimeout(() => void checkForUpdate().then(setAppUpdate), 4000);
    return () => clearTimeout(t);
  }, []);
  const checkApp = useCallback(async () => {
    setAppUpdate({ kind: 'checking' });
    setAppUpdate(await checkForUpdate());
  }, []);
  const runUpdate = useCallback(async (u: Update) => {
    setAppUpdate({ kind: 'downloading', percent: 0 });
    try {
      await installUpdate(u, (percent) => setAppUpdate({ kind: 'downloading', percent }));
    } catch (e) {
      setAppUpdate({ kind: 'error', message: `Update failed: ${(e as Error)?.message ?? String(e)}` });
    }
  }, []);
  const [loading, setLoading] = useState(false);
  const [mapId, setMapId] = useState<string | null>(() => load('mapId', null));
  const [tab, setTab] = useState<Tab>('map');
  // Settings opens from the cogwheel; closing it returns to the tab you were on.
  const lastTab = useRef<Tab>('map');
  const toggleSettings = () => {
    if (tab === 'settings') setTab(lastTab.current);
    else {
      lastTab.current = tab;
      setTab('settings');
    }
  };

  const [showQuests, setShowQuests] = useState<boolean>(() => load('showQuests', true));
  const [showRoute, setShowRoute] = useState<boolean>(() => load('showRoute', true));
  const [showSpawns, setShowSpawns] = useState<boolean>(() => load('showSpawns', true));
  const [showExtracts, setShowExtracts] = useState<boolean>(() => load('showExtracts', true));
  const [showBd, setShowBd] = useState<boolean>(() => load('showBd', true));
  /** Master switch: off hides every marker (quests, route, spawns, extracts, map spots); you stay. */
  const [showMarkers, setShowMarkers] = useState<boolean>(() => load('showMarkers', true));
  const [showFix, setShowFix] = useState<boolean>(() => load('showFix', true));
  /** Per map: how far the user turned it, clockwise degrees. */
  const [turns, setTurns] = useState<Record<string, number>>(() => load('mapTurns', {}));
  const [showKeys, setShowKeys] = useState<boolean>(() => load('showKeys', true));
  const [showCharges, setShowCharges] = useState<boolean>(() => load('showCharges', false));
  const [showToolsets, setShowToolsets] = useState<boolean>(() => load('showToolsets', false));
  const [svgText, setSvgText] = useState<string | null>(null);
  const [svgError, setSvgError] = useState<string | null>(null);

  useEffect(() => {
    void api.getState().then(setMain);
    return api.onState(setMain);
  }, []);

  const fetchData = useCallback(async (force: boolean) => {
    setLoading(true);
    try {
      setData(await api.getData(force));
      setDataError(null);
    } catch (e) {
      setDataError((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => void fetchData(false), [fetchData]);
  const questMode = main?.gameMode.viewing;
  useEffect(() => {
    if (!baseData || !questMode) return;
    let stale = false;
    void api.getModeData(baseData, questMode).then((d) => {
      if (!stale) setModeData({ base: baseData, mode: questMode, data: d });
    });
    return () => {
      stale = true;
    };
  }, [baseData, questMode]);
  const data = modeData && modeData.base === baseData && modeData.mode === questMode ? modeData.data : baseData;

  // Main story: only loaded (and the wiki only contacted) while the checklist is turned on.
  const [story, setStory] = useState<{ chapters: StoryChapter[]; fetchedAt: string } | null>(null);
  const [storyError, setStoryError] = useState<string | null>(null);
  const showStory = !!main?.settings.showStory;
  const loadStory = useCallback(async (force: boolean) => {
    try {
      setStory(await api.getStory(force));
      setStoryError(null);
    } catch (e) {
      setStoryError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (showStory) void loadStory(false);
  }, [showStory, loadStory]);
  const refreshAll = useCallback(() => {
    void fetchData(true);
    if (showStory) void loadStory(true);
  }, [fetchData, loadStory, showStory]);

  // Follow the game: when a raid is matched, switch to that map.
  const raidMapNameId = main?.raid.mapNameId ?? null;
  useEffect(() => {
    if (!data || !raidMapNameId) return;
    // Only maps in the list (the Ground Zero tutorial isn't, so the picker never goes blank).
    const m = mapByNameId(playableMaps(data.maps, data.display), raidMapNameId);
    if (m) setMapId(m.id);
  }, [data, raidMapNameId]);
  useEffect(() => save('mapId', mapId), [mapId]);
  useEffect(() => save('showQuests', showQuests), [showQuests]);
  useEffect(() => save('showRoute', showRoute), [showRoute]);
  useEffect(() => save('showSpawns', showSpawns), [showSpawns]);
  useEffect(() => save('showBd', showBd), [showBd]);
  useEffect(() => save('showMarkers', showMarkers), [showMarkers]);
  useEffect(() => save('showFix', showFix), [showFix]);
  useEffect(() => save('mapTurns', turns), [turns]);
  useEffect(() => save('showKeys', showKeys), [showKeys]);
  useEffect(() => save('showCharges', showCharges), [showCharges]);
  useEffect(() => save('showToolsets', showToolsets), [showToolsets]);
  useEffect(() => save('showExtracts', showExtracts), [showExtracts]);

  // Objectives you ticked, saved per game mode: the logs only record whole quests, so these
  // survive restarts, raids and map changes until the quest itself is finished.
  const objectivesDone = main?.settings.objectivesDone;
  const viewingMode = main?.gameMode.viewing;
  const done = useMemo(() => new Set(viewingMode ? (objectivesDone?.[viewingMode] ?? []) : []), [objectivesDone, viewingMode]);

  const settings = main?.settings;
  const maps = useMemo(() => (data ? playableMaps(data.maps, data.display) : []), [data]);
  const map = maps.find((m) => m.id === mapId) ?? null;
  const display = useMemo(() => (data && map ? displayFor(data.display, map) : null), [data, map]);

  useEffect(() => {
    setSvgText(null);
    setSvgError(null);
    if (!display?.svgPath) return;
    let alive = true;
    // Our own drawing is already in the app's colours.
    const drawing = isOwn(display) ? import('./maps/end-of-the-line.svg?raw').then((m) => m.default) : api.getSvg(display.svgPath).then(toneMap);
    drawing.then(
      (t) => alive && setSvgText(t),
      (e: Error) => alive && setSvgError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [display]);

  // Only recomputed when quest progress changes, not on every status update (that would re-run
  // the route solver and redraw every map marker).
  const questLog = main?.questLog;
  const manual = main?.manual;
  // The mode's own quests, plus any other quest the game log (or the user) says it has.
  const tasks = useMemo(
    () => (data?.tasks ?? []).filter((t) => !t.otherMode || !!questLog?.[t.id] || t.id in (manual ?? {})),
    [data, questLog, manual],
  );
  const active = useMemo(() => (questLog && manual ? activeTasks(tasks, questLog, manual) : []), [tasks, questLog, manual]);
  // Quests the user chose not to track: still active in the game, just not shown anywhere.
  const hidden = useMemo(() => new Set(main?.settings.hiddenQuests ?? []), [main?.settings.hiddenQuests]);
  const tracked = useMemo(() => active.filter((t) => !hidden.has(t.id)), [active, hidden]);
  const objectives = useMemo(() => (map ? [...objectivesForMap(tracked, map.id), ...anyMapObjectives(tracked, map)] : []), [tracked, map]);
  const storyDone = useMemo(
    () => new Set(main?.settings.storyDone?.[main.gameMode.viewing] ?? []),
    [main?.settings.storyDone, main?.gameMode.viewing],
  );
  const storyStarted = useMemo(
    () => new Set(main?.settings.storyStarted?.[main.gameMode.viewing] ?? []),
    [main?.settings.storyStarted, main?.gameMode.viewing],
  );
  const storyHere = useMemo(
    () => (showStory && story && map ? storyForMap(story.chapters, map.normalizedName, storyDone, storyStarted) : []),
    [showStory, story, map, storyDone, storyStarted],
  );
  const hiddenHere = useMemo(
    () => (map ? active.filter((t) => hidden.has(t.id) && objectivesForMap([t], map.id).length + anyMapObjectives([t], map).length > 0) : []),
    [active, hidden, map],
  );
  // Quests with something left on each map, for the map picker and the headings. Ones that can be
  // done on any map aren't counted: they'd add the same number everywhere.
  const questsOn = useMemo(() => new Map(maps.map((m) => [m.id, questsLeft(objectivesForMap(tracked, m.id), done)])), [maps, tracked, done]);
  const required = useMemo(() => objectives.filter((o) => !o.objective.optional), [objectives]);
  const colors = useMemo(() => colorsFrom(main?.settings.markerColors), [main?.settings.markerColors]);
  const bring = useMemo(() => bringList(objectives), [objectives]);
  // Items to hold on to, for tracked quests and the ones right after your active quests.
  const found = main?.settings.itemsFound?.[main.gameMode.viewing];
  const keepNow = useMemo(() => keepList(tracked, done, found), [tracked, done, found]);
  const keepNext = useMemo(() => {
    if (!questLog || !manual) return NO_KEEP;
    return keepList(upcomingTasks(tasks, questStates(tasks, questLog, manual), questLog).filter((t) => !hidden.has(t.id)), done, found);
  }, [tasks, questLog, manual, hidden, done, found]);
  const bringExtra = useMemo(() => (map ? mapBring(map.normalizedName) : NO_BRING), [map]);
  const extracts = useMemo(
    () =>
      map && settings
        ? [...extractsFor(map, settings.faction), ...mapExtracts(map.normalizedName).filter((e) => e.faction === 'shared' || e.faction === settings.faction)].map(
            (e) => ({ ...e, info: extractInfo(map.normalizedName, e.name, settings.faction) }),
          )
        : [],
    [map, settings],
  );
  const spawns = useMemo(() => (map && settings && showSpawns ? playerSpawns(map, settings.faction) : []), [map, settings, showSpawns]);
  const bdZones = useMemo(() => (map ? blackDivisionZones(map) : []), [map]);
  const pois = useMemo(() => (map ? mapPois(map.normalizedName) : []), [map]);
  // Turning works on drawn (SVG) maps; image-tile maps (Labs, Icebreaker) stay as they are.
  const canTurn = !!display?.svgPath;
  const turn = canTurn && map ? (turns[map.normalizedName] ?? 0) : 0;
  const turnMap = () => map && setTurns((t) => ({ ...t, [map.normalizedName]: ((t[map.normalizedName] ?? 0) + 90) % 360 }));
  const shownPois = useMemo(
    () =>
      pois.filter((p) =>
        p.kind === 'charge' ? showCharges : p.kind === 'toolset' ? showToolsets : isFixPoi(p) ? showFix : showKeys,
      ),
    [pois, showFix, showKeys, showCharges, showToolsets],
  );

  const routeStart: Vec3 | null = main?.player?.position ?? null;
  // Route off in Layers: no route anywhere (next stop, distance and quest order come from it too).
  const route = useMemo(() => {
    if (!showRoute || !routeStart || !settings) return null;
    const targets = required
      .filter((o) => !done.has(o.objective.id) && o.locations.length > 0)
      .map((o) => ({ id: o.objective.id, options: o.locations }));
    const ends = settings.routeToExtract ? extracts.map((e) => ({ id: e.id, point: e.position })) : [];
    return solveRoute(routeStart, targets, ends);
  }, [showRoute, routeStart, required, done, extracts, settings]);
  const spawn = map && routeStart && settings ? nearestSpawn(map, routeStart, settings.faction) : null;
  // Hiding extracts still keeps the one a visible route ends at, so the route never points at nothing.
  const shownExtracts = useMemo(
    () => (showExtracts ? extracts : route ? extracts.filter((e) => e.id === route.end?.id) : NO_EXTRACTS),
    [showExtracts, extracts, route],
  );

  // Multi-level maps (Labs, Factory, Reserve…): which floor is drawn. Starts on the map's default
  // floor, and follows you to your floor whenever a screenshot gives a new position.
  const floors = useMemo(() => (display ? floorsFor(display) : []), [display]);
  const [floorId, setFloorId] = useState<string | null>(null);
  useEffect(() => setFloorId(defaultFloor(floors)?.id ?? null), [floors]);
  const overlayMode = main?.settings.mode === 'overlay';
  const shot = main?.player ?? null;
  const shotKey = shot ? `${shot.file}|${shot.position.x}|${shot.position.y}|${shot.position.z}` : null;
  // Squad: friends get each new screenshot's position once, if it's known which map it's on.
  const myQuests = useMemo(
    () => (data && questLog ? packQuests(tracked.filter((t) => t.objectives.some((o) => !o.optional && !done.has(o.id))).map((t) => t.id)) : null),
    [data, questLog, tracked, done],
  );
  const squad = useSquad(main?.settings.squad, myQuests);
  // Friends who share their quests, at most four (a full squad): for the counts next to yours. They
  // never change your own quests, their order or the route.
  const friends = useMemo(
    () =>
      squad.members.flatMap((m, i) =>
        m.quests === null ? [] : [friendQuests({ name: m.name, color: SQUAD_COLORS[i % SQUAD_COLORS.length]!, quests: m.quests }, data?.tasks ?? [], maps)],
      ).slice(0, 4),
    [squad.members, data, maps],
  );
  const together = useMemo(() => mapsTogether(maps, questsOn, friends), [maps, questsOn, friends]);
  const shared = useRef<string | null>(null);
  // A new screenshot: show the map you're on. The game log names the raid's map; if the position
  // fits it and another map is picked, switch (the map view then centres on you and pulses).
  useEffect(() => {
    if (!shot || !data) return;
    const raidMap = raidMapNameId ? mapByNameId(maps, raidMapNameId) : null;
    const target = mapForPosition(maps, data.display, shot.position, { raidMapId: raidMap?.id, currentMapId: mapId });
    if (target && target.id !== mapId) setMapId(target.id);
    if (target && shared.current !== shotKey) {
      shared.current = shotKey;
      squad.share({ map: target.normalizedName, position: shot.position, yaw: shot.yaw });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shotKey, data]);
  // A new screenshot in the overlay: show the map, wherever you were.
  useEffect(() => {
    if (shotKey && overlayMode && (tab === 'quests' || tab === 'loadout' || tab === 'story')) setTab('map');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shotKey]);
  useEffect(() => {
    if (shot && floors.length) setFloorId(floorOf(shot.position, floors)!.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shotKey, floors]);
  const floor = floors.find((f) => f.id === floorId) ?? defaultFloor(floors);
  // Wiki location photos for a hovered marker: this map's photos, best match to the objective first.
  const mapKey = map?.normalizedName ?? null;
  const photosOn = settings?.questPhotos !== false;
  const photosFor = useCallback(
    async (o: MapObjective) =>
      mapKey ? imagesForObjective(await api.getQuestImages(o.task.id, o.task.wikiLink), mapKey, o.objective.description) : [],
    [mapKey],
  );
  /** The floors an objective's spots are on, when any is off the ground. */
  const floorsOn = useCallback(
    (o: MapObjective) => (floors.length ? [...new Set(o.locations.map((l) => floorOf(l, floors)!))] : []),
    [floors],
  );
  // What the quest list leads with: the route's first stop, or the extract once nothing is left. Only
  // while your last position is on the map shown.
  const here = !!routeStart && !!display && insideDisplay(display, routeStart);
  const next = useMemo<NextStop | null>(() => {
    if (!here || !routeStart || !route || !display) return null;
    const about = (at: Vec3) => ({
      metres: Math.round(Math.hypot(at.x - routeStart.x, at.z - routeStart.z)),
      floor: floorOf(at, floors)?.name ?? null,
      bearing: screenBearing(display, turn, routeStart, at),
    });
    const stop = route.stops[0];
    const o = stop && objectives.find((x) => x.objective.id === stop.targetId);
    if (stop && o) return { objective: o, extract: null, ...about(stop.point) };
    const end = !stop && route.end;
    return end ? { objective: null, extract: extracts.find((e) => e.id === end.id) ?? null, ...about(end.point) } : null;
  }, [here, routeStart, route, objectives, extracts, floors, display, turn]);

  // Spawn points / kill zones kept on the map, per objective (marker click or quest-list button).
  const [pinned, setPinned] = useState<Set<string>>(() => new Set());
  useEffect(() => setPinned(new Set()), [mapId]);
  const togglePin = useCallback((id: string) => {
    setPinned((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleDone = useCallback((id: string) => {
    void api.setObjectivesDone([id], !done.has(id));
  }, [done]);

  if (!main || !settings) return <div className="shell loading">Starting…</div>;
  const overlay = settings.mode === 'overlay';
  const set = (patch: Partial<Settings>) => void api.setSettings(patch);

  // Everything that can be drawn on this map, for the Layers menu.
  const layers: Layer[] = [
    { label: 'Quests', icon: IC_QUESTS, on: showQuests, set: setShowQuests, title: 'Quest objectives' },
    { label: 'Route', icon: IC_ROUTE, on: showRoute, set: setShowRoute, title: 'The route from your last position, with the next stop above your quests' },
    { label: 'Spawns', icon: IC_SPAWNS, on: showSpawns, set: setShowSpawns, title: 'Spawn points for your side' },
    { label: 'Extracts', icon: IC_EXTRACTS, on: showExtracts, set: setShowExtracts, title: 'Extracts (the one your route ends at stays visible)' },
  ];
  if (bdZones.length > 0)
    layers.push({ label: 'Black Division', icon: IC_BD, on: showBd, set: setShowBd, title: 'Black Division spawn zones and squad sizes' });
  if (pois.some((p) => p.kind === 'panel' || p.kind === 'button'))
    layers.push({ label: 'Electrical panels', icon: IC_FIX, on: showFix, set: setShowFix, title: 'Panels to repair, and the pumping station drain button (approximate, from the wiki map)' });
  if (pois.some((p) => p.kind === 'key' || p.kind === 'door'))
    layers.push({ label: 'Keys and doors', icon: IC_POI, on: showKeys, set: setShowKeys, title: 'Where keys spawn and the doors they open (approximate, from the wiki map)' });
  if (pois.some((p) => p.kind === 'toolset'))
    layers.push({ label: 'Toolsets', icon: IC_TOOLSET, on: showToolsets, set: setShowToolsets, title: 'Where Toolsets spawn, for sure panel repairs' });
  if (pois.some((p) => p.kind === 'charge'))
    layers.push({ label: 'Explosive charges', icon: IC_CHARGE, on: showCharges, set: setShowCharges, title: 'Where SZ-1 charges spawn (they blow the metal gate)' });

  const questCount = map ? (questsOn.get(map.id) ?? 0) : 0;
  const mapPanel = (
    <div className="map-panel">
      {display ? (
        <>
          <MapView
            display={display}
            svgText={svgText}
            objectives={showMarkers && showQuests ? objectives : NO_OBJECTIVES}
            done={done}
            route={showMarkers ? route : null}
            routeStart={routeStart}
            player={main.player}
            friends={showMarkers ? squad.members : NO_FRIENDS}
            now={squad.now}
            mapKey={map?.normalizedName ?? ''}
            extracts={showMarkers ? shownExtracts : NO_EXTRACTS}
            spawns={showMarkers ? spawns : NO_SPAWNS}
            bdZones={showMarkers && showBd ? bdZones : NO_ZONES}
            pois={showMarkers ? shownPois : NO_POIS}
            rotation={turn}
            colors={colors}
            floors={floors}
            floor={floor}
            onFloor={setFloorId}
            photosFor={photosOn ? photosFor : undefined}
            pinned={pinned}
            onTogglePin={togglePin}
            onToggleDone={toggleDone}
          />
          {!overlay && map && (
            <div className="map-title">
              <b>{map.name}</b>
              <RouteSummary quests={questCount} route={here ? route : null} spawn={spawn} routeStart={routeStart} floors={floors} />
              {display.credit && <span>{display.credit}</span>}
            </div>
          )}
          <div className="map-hud">
            {!overlay && showRoute && !route && required.some((o) => o.locations.length > 0) && <div className="hud-text">{SHOT_HINT}</div>}
            <div className="hud-right">
            <div className="hud-buttons hud-group">
              <SquadMenu squad={squad} name={settings.squadName ?? ''} onName={(squadName) => set({ squadName })} mapName={(key) => maps.find((m) => m.normalizedName === key)?.name ?? key} friends={friends} together={together} onMap={setMapId} />
              <LayersMenu layers={layers} hidden={!showMarkers} onShowAll={() => setShowMarkers(true)} />
              {routeStart && (
                <button className="hud-ic" onClick={() => void api.clearPlayer()} title="Clear your position" aria-label="Clear" dangerouslySetInnerHTML={{ __html: IC_CLEAR }} />
              )}
            </div>
            {/* View controls, kept apart from the per-layer toggles. */}
            <div className="hud-buttons hud-group hud-view">
              <button
                className={`hud-ic${showMarkers ? '' : ' on'}`}
                onClick={() => setShowMarkers((v) => !v)}
                title={showMarkers ? 'Hide all markers (clean map)' : 'Show all markers again'}
                aria-label={showMarkers ? 'Hide all markers' : 'Show all markers'}
                dangerouslySetInnerHTML={{ __html: showMarkers ? IC_EYE : IC_EYE_OFF }}
              />
            {canTurn && (
              <button className="hud-ic" onClick={turnMap} title="Rotate the map 90° clockwise" aria-label="Rotate map" dangerouslySetInnerHTML={{ __html: IC_ROTATE }} />
            )}
            </div>
            </div>
          </div>
          {overlay && display.credit && <div className="map-note">{display.credit}</div>}
          {svgError && <div className="map-msg">Map image failed to load: {svgError}</div>}
        </>
      ) : (
        <div className="empty">{map ? 'No drawable map for this location.' : 'Pick a map to start.'}</div>
      )}
    </div>
  );

  const tabsNav = (
    <nav className="tabs">
      {(overlay ? (['map', 'quests', 'loadout', 'story'] as Tab[]) : (['map', 'loadout', 'story'] as Tab[])).map((t) => (
        <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
          <span className="tab-ic" dangerouslySetInnerHTML={{ __html: TAB_ICON[t === 'map' && !overlay ? 'quests' : t] ?? '' }} />
          {t === 'map' && overlay ? 'Map' : t === 'map' || t === 'quests' ? 'Quests' : t === 'loadout' ? 'Bring' : 'Story'}
          {(t === 'quests' || (t === 'map' && !overlay)) && questCount > 0 && <span className="tab-n">{questCount}</span>}
          {t === 'loadout' && bring.length > 0 && <span className="tab-n">{bring.length}</span>}
        </button>
      ))}
    </nav>
  );
  const side = (
    <div className="side">
      {!overlay && tabsNav}
      {tab === 'quests' || (!overlay && tab === 'map') ? (
        <QuestPanel
          objectives={objectives}
          done={done}
          onToggle={toggleDone}
          mapName={map?.name}
          hiddenHere={hiddenHere}
          onHide={(id, hide) => void api.setQuestHidden(id, hide)}
          story={storyHere}
          onStoryDone={(ids, d) => void api.setStoryDone(d && story ? withEarlierSteps(story.chapters, ids) : ids, d)}
          colors={colors}
          floorsOn={floorsOn}
          next={next}
          stops={here && route ? route.stops : NO_STOPS}
          pinned={pinned}
          onTogglePin={togglePin}
          mapKey={map?.normalizedName}
          friends={friends}
        />
      ) : null}
      {tab === 'loadout' && <LoadoutPanel bring={bring} extra={bringExtra} keepNow={keepNow} keepNext={keepNext} onHandedIn={toggleDone} />}
      {tab === 'story' && (
        <StoryPanel
          settings={settings}
          set={set}
          story={story}
          storyError={storyError}
          storyDone={storyDone}
          storyStarted={storyStarted}
        />
      )}
      {tab === 'settings' && data && (
        <SettingsPanel
          main={main}
          tasks={tasks}
          set={set}
          refresh={refreshAll}
          loading={loading}
          data={data}
          version={version}
          appUpdate={appUpdate}
          onCheckApp={() => void checkApp()}
          onInstallApp={(u) => void runUpdate(u)}
        />
      )}
    </div>
  );

  const keyName = (a: HotkeyAction) => hotkeyLabel(hotkey(settings.hotkeys, a));
  return (
    <div
      className={`shell ${overlay ? 'overlay' : 'windowed'}${settings.clickThrough && overlay ? ' ghost' : ''}`}
      style={overlay ? { opacity: settings.opacity } : undefined}
    >
      {main.prestige && (
        <div className="prestige-wrap" role="dialog" aria-label="Prestige">
          <div className="prestige">
            <div className="prestige-badge" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2l2.9 6.1 6.6.8-4.9 4.6 1.3 6.5L12 16.8 6.1 20l1.3-6.5L2.5 8.9l6.6-.8z" />
              </svg>
            </div>
            <h3>Prestige reached</h3>
            <p>
              Congratulations! Your {GAME_MODE_LABEL[main.prestige.mode]} profile starts over, so its quests and story chapters are reset
              here too: history, manual changes, ticked objectives and story progress from before are cleared.
            </p>
            <button className="on" onClick={() => api.dismissPrestige()}>
              Nice
            </button>
          </div>
        </div>
      )}
      <header className="bar" data-tauri-drag-region={overlay ? true : undefined}>
        <span className="brand" title="Escape Artist" data-tauri-drag-region={overlay ? true : undefined}>
          {overlay ? 'EA' : 'Escape Artist'}
        </span>
        <MapPicker maps={maps} value={mapId} onChange={setMapId} quests={questsOn} friends={friends} />
        <span className="pill mode" title="Quests shown are for this game mode (change in Settings)">
          {GAME_MODE_LABEL[main.gameMode.viewing]}
        </span>
        <span className="grow" data-tauri-drag-region={overlay ? true : undefined} />
        <button
          className={`no-drag icon gear${tab === 'settings' ? ' on' : ''}`}
          title={tab === 'settings' ? 'Close settings' : 'Settings'}
          aria-label="Settings"
          onClick={toggleSettings}
          dangerouslySetInnerHTML={{ __html: GEAR }}
        />
        <button
          className="no-drag icon"
          title={overlay ? `Switch to windowed app (${keyName('mode')})` : `Switch to transparent overlay (${keyName('mode')})`}
          onClick={() => set({ mode: overlay ? 'windowed' : 'overlay' })}
        >
          {overlay ? '▭' : '◫'}
        </button>
        {overlay && (
          <button
            className={`no-drag icon${settings.clickThrough ? ' on' : ''}`}
            title={`Click-through: clicks pass to the game (toggle with ${keyName('clickThrough')})`}
            onClick={() => set({ clickThrough: !settings.clickThrough })}
          >
            ⌖
          </button>
        )}
        {overlay && (
          <>
            <button className="no-drag icon" title="Minimise" onClick={() => void api.minimize()}>
              –
            </button>
            <button className="no-drag icon" title="Quit" onClick={() => void api.close()}>
              ✕
            </button>
          </>
        )}
      </header>

      {appUpdate.kind === 'available' && (
        <div className="banner update-banner">
          Escape Artist {appUpdate.update.version} is available.{' '}
          <button onClick={() => void runUpdate(appUpdate.update)}>Update now</button>{' '}
          <button onClick={() => setAppUpdate({ kind: 'idle' })}>Later</button>
        </div>
      )}
      {appUpdate.kind === 'downloading' && (
        <div className="banner update-banner">Downloading the update{appUpdate.percent !== null ? ` · ${appUpdate.percent}%` : '…'} The app restarts when it's done.</div>
      )}
      {(dataError || (data && (data.source === 'cache' || data.source === 'snapshot'))) && (
        <div className="banner" title={data?.stale ?? undefined}>
          {dataError
            ? `Quest data unavailable: ${dataError}`
            : `tarkov.dev can't be reached — using ${data!.source === 'snapshot' ? 'the data built into the app' : 'saved data'} from ${ago(data!.fetchedAt)}.`}{' '}
          <button onClick={() => void fetchData(true)} disabled={loading}>
            {loading ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      )}
      {!dataError && !data && <div className="banner">Loading quest data from tarkov.dev…</div>}

      {overlay && tabsNav}

      <main className="body">
        {overlay ? (tab === 'map' ? mapPanel : side) : (
          <>
            {mapPanel}
            {side}
          </>
        )}
      </main>

      <footer className="status">
        {/* In the overlay the map's own buttons need this row. */}
        {!(overlay && tab === 'map') && <StatusLine main={main} activeCount={data ? active.length : null} hiddenCount={data ? active.length - tracked.length : 0} />}
      </footer>
      {settings.clickThrough && overlay && <div className="ghost-hint">Click-through on · {keyName('clickThrough')} to interact</div>}
    </div>
  );
}

/**
 * Map picker: a rounded button and a popover list (a native <select> popup can't be styled).
 * Each map says how many of your quests have something left there. Checkmark on the current map; rarely played maps (Terminal) under a divider. Keyboard: arrows,
 * Enter, Escape, and typing a letter jumps to the first map starting with it.
 */
function MapPicker(p: { maps: ApiMap[]; value: string | null; onChange: (id: string) => void; quests: Map<string, number>; friends: FriendQuests[] }) {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(-1);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const current = p.maps.find((m) => m.id === p.value) ?? null;
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    setHover(Math.max(0, p.maps.findIndex((m) => m.id === p.value)));
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && close();
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [open, p.maps, p.value]);
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${hover}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, hover]);

  const pick = (i: number) => {
    const m = p.maps[i];
    if (m) p.onChange(m.id);
    close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        setOpen(true);
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') setHover((h) => Math.min(p.maps.length - 1, h + 1));
    else if (e.key === 'ArrowUp') setHover((h) => Math.max(0, h - 1));
    else if (e.key === 'Enter' || e.key === ' ') pick(hover);
    else if (e.key.length === 1) {
      const i = p.maps.findIndex((m) => m.name.toLowerCase().startsWith(e.key.toLowerCase()));
      if (i >= 0) setHover(i);
      return;
    } else return;
    e.preventDefault();
  };

  return (
    <div className="mp no-drag" ref={root} onKeyDown={onKey}>
      <button className={`mp-btn${open ? ' open' : ''}`} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <span className="mp-name">{current?.name ?? 'Choose map'}</span>
        <svg className="mp-chev" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 9l5 5 5-5" />
        </svg>
      </button>
      {open && (
        <div className="mp-pop" role="listbox" ref={list}>
          {p.maps.map((m, i) => (
            <Fragment key={m.id}>
              {isRareMap(m) && !isRareMap(p.maps[i - 1] ?? m) && <div className="mp-sep" role="separator" />}
              <div
                role="option"
                aria-selected={m.id === p.value}
                data-i={i}
                className={`mp-opt${i === hover ? ' hover' : ''}${m.id === p.value ? ' sel' : ''}`}
                onPointerEnter={() => setHover(i)}
                onClick={() => pick(i)}
              >
                <svg className="mp-check" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
                <span className="mp-n">{m.name}</span>
                {p.friends.some((f) => f.on.get(m.id)) && <QuestCounts counts={[p.quests.get(m.id) ?? 0, ...p.friends.map((f) => f.on.get(m.id) ?? 0)]} friends={p.friends} />}
                {!p.friends.some((f) => f.on.get(m.id)) && !!p.quests.get(m.id) && (
                  <span className="mp-q">
                    {p.quests.get(m.id)} quest{p.quests.get(m.id) === 1 ? '' : 's'}
                  </span>
                )}
              </div>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

interface Layer {
  label: string;
  icon: string;
  on: boolean;
  set: (on: boolean) => void;
  title: string;
}

/** "Layers" on the map: one named switch for each kind of thing drawn on it. */
function LayersMenu(p: { layers: Layer[]; hidden: boolean; onShowAll: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    // Capture: Leaflet stops some of these before they reach the window.
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="ly" ref={root}>
      <button className={`ly-btn${open ? ' open' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} title="Choose what the map shows">
        <span className="ly-ic" dangerouslySetInnerHTML={{ __html: IC_LAYERS }} />
        Layers
      </button>
      {open && (
        <div className="ly-pop" role="group" aria-label="Map layers">
          {p.hidden && (
            <div className="ly-hidden">
              <span className="grow">All markers are hidden</span>
              <button onClick={p.onShowAll}>Show</button>
            </div>
          )}
          {p.layers.map((l) => (
            <button key={l.label} className="ly-row" role="switch" aria-checked={l.on} disabled={p.hidden} title={l.title} onClick={() => l.set(!l.on)}>
              <span className="ly-ic" dangerouslySetInnerHTML={{ __html: l.icon }} />
              <span className="grow">{l.label}</span>
              <span className={`ly-sw${l.on ? ' on' : ''}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const tabIcon = (d: string) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" aria-hidden="true">${d}</svg>`;
const TAB_ICON: Partial<Record<Tab, string>> = {
  map: tabIcon('<path d="M12 22s7-7.6 7-12.5A7 7 0 0 0 5 9.5C5 14.4 12 22 12 22z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  quests: tabIcon('<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 6-7"/>'),
  loadout: tabIcon('<path d="M6 9h12v12H6zM9 9V6a3 3 0 0 1 6 0v3M9 14h6"/>'),
  story: tabIcon('<path d="M5 3h11l3 3v15H5zM8 9h8M8 13h8M8 17h5"/>'),
};

const SHOT_HINT = 'In raid, press your screenshot key (PrtSc) to plot the route from where you are.';

/** Under the map's name: your quests here, and the route once your position on this map is known. */
function RouteSummary(p: {
  quests: number;
  route: ReturnType<typeof solveRoute> | null;
  spawn: { name: string | null; distance: number } | null;
  routeStart: Vec3 | null;
  floors: Floor[];
}) {
  const { route } = p;
  const quests = p.quests > 0 && (
    <>
      <em>{p.quests}</em> quest{p.quests === 1 ? '' : 's'}
    </>
  );
  if (!route) return <span>{quests || 'No quests here'}</span>;
  // The floors the route walks through, e.g. "First Level → Technical → First Level".
  const seq =
    p.routeStart && p.floors.length
      ? floorSequence([p.routeStart, ...route.stops.map((s) => s.point), ...(route.end ? [route.end.point] : [])], p.floors)
      : [];
  return (
    <span title={seq.length > 1 ? `Floors: ${seq.map((f) => f.name).join(' → ')}` : undefined}>
      {quests}
      {route.stops.length > 0 && (
        <>
          {quests && ' · '}
          <em>{route.stops.length}</em> stop{route.stops.length === 1 ? '' : 's'}
        </>
      )}
      {(route.stops.length > 0 || route.end) && (
        <>
          {(quests || route.stops.length > 0) && ' · '}
          {!route.exact && 'about '}
          <em>{Math.round(route.distance).toLocaleString()} m</em>
          {route.end && ' to extract'}
        </>
      )}
      {seq.length > 1 && <> · {new Set(seq).size} floors</>}
      {p.spawn && p.spawn.distance < 60 && p.spawn.name && <> · spawn: {p.spawn.name}</>}
    </span>
  );
}

const EYE_OFF =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18"/><path d="M10.6 6.1A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.1 3.7M6.6 6.6C3.7 8.4 2 12 2 12s3.5 6 10 6c1.6 0 3-.4 4.2-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';

/** Purple "K": this quest is needed for the Kappa container. */
function KappaBadge({ task }: { task: ApiTask }) {
  return task.kappaRequired ? (
    <span className="kappa" title="Required for Kappa">
      K
    </span>
  ) : null;
}

const EYE_ON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

/** Where to go next: a quest objective, or the extract once nothing is left. */
interface NextStop {
  objective: MapObjective | null;
  extract: { name: string | null; info: ExtractInfo | null } | null;
  metres: number;
  floor: string | null;
  /** Its direction on the map as drawn, degrees clockwise from the top. */
  bearing: number;
}

/** An item's picture in an inventory slot; nothing when there's no picture or it can't load. */
function ItemSlot({ item, size }: { item: { name: string; iconLink?: string | null } | null; size: 's' | 'l' }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!item?.iconLink || failed === item.iconLink) return null;
  return (
    <span className={`slot ${size}`} title={item.name}>
      <img src={item.iconLink} alt="" decoding="async" onError={() => setFailed(item.iconLink ?? null)} />
    </span>
  );
}

function NextStopCard({ next, mapName, colors }: { next: NextStop; mapName: string; colors: Record<ColorKey, string> }) {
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
function TraderStrip(p: { groups: { task: ApiTask; items: MapObjective[] }[]; done: Set<string>; value: string | null; onChange: (name: string | null) => void }) {
  const traders = new Map<string, { image?: string | null; quests: number; ticked: number; total: number }>();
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
          <button key={name} className={on ? 'on' : ''} aria-pressed={on} title={on ? 'Show every trader' : `Only ${name}'s quests`} onClick={() => p.onChange(on ? null : name)}>
            <span className="ts-im">
              {t.image && <img src={t.image} alt="" decoding="async" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />}
              <span className="ts-n">{t.quests}</span>
            </span>
            <span className="ts-nm">{name}</span>
            <span className="ts-pr" title="Objectives ticked on this map">
              {t.ticked}/{t.total}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function QuestPanel(p: {
  objectives: MapObjective[];
  done: Set<string>;
  onToggle: (id: string) => void;
  mapName?: string;
  hiddenHere: ApiTask[];
  onHide: (taskIds: string | string[], hide: boolean) => void;
  story: ReturnType<typeof storyForMap>;
  onStoryDone: (stepIds: string[], done: boolean) => void;
  colors: Record<ColorKey, string>;
  floorsOn: (o: MapObjective) => Floor[];
  next: NextStop | null;
  /** The route's stops, to list quests in the order you reach them. */
  stops: { targetId: string }[];
  pinned: Set<string>;
  onTogglePin: (objectiveId: string) => void;
  /** Squad friends who share their quests: named on the ones you both have. */
  friends: FriendQuests[];
  /** tarkov.dev normalizedName of the map shown, for the story start photos. */
  mapKey?: string;
}) {
  // Quests you folded, by id: remembered across maps and restarts.
  const [folded, setFolded] = useState<Set<string>>(() => new Set(load<string[]>('foldedQuests', [])));
  const fold = (ids: string[], shut: boolean) => {
    const next = new Set(folded);
    for (const id of ids) {
      if (shut) next.add(id);
      else next.delete(id);
    }
    setFolded(next);
    save('foldedQuests', [...next]);
  };
  const storySection = p.story.length > 0 && (
    <section className="story">
      <h4>Main story on {p.mapName}</h4>
      {p.story.map(({ chapter, steps, starts }) => (
        <div key={chapter.name} className="story-chapter">
          <div className="story-name">
            {chapter.name} {starts.length > 0 && <span className="story-state ns">Not started</span>}
          </div>
          {starts.length > 0 && <StoryStartGuide chapter={chapter} starts={starts} mapKey={p.mapKey} />}
          {steps.map((s) => (
            <label key={s.id} className="obj" style={{ paddingLeft: s.depth * 16 }}>
              <input type="checkbox" checked={false} onChange={() => p.onStoryDone([s.id], true)} />
              <span>
                {s.text}
                {s.optional && <em> (optional)</em>}
                {s.branch && <span className="muted"> · {s.branch}</span>}
              </span>
            </label>
          ))}
        </div>
      ))}
      <p className="muted credit">Story steps from the Escape from Tarkov Wiki (CC BY-SA). Not on the map: the wiki has no positions.</p>
    </section>
  );
  const [trader, setTrader] = useState<string | null>(null);
  const byTask = new Map<string, { task: ApiTask; items: MapObjective[] }>();
  for (const o of p.objectives) {
    const g = byTask.get(o.task.id) ?? { task: o.task, items: [] };
    g.items.push(o);
    byTask.set(o.task.id, g);
  }
  const mapName = p.mapName;
  if (!mapName) return <div className="empty">Pick a map to see your quests there.</div>;
  const nextCard = p.next && <NextStopCard next={p.next} mapName={mapName} colors={p.colors} />;
  const hiddenList = p.hiddenHere.length > 0 && (
    <section className="hidden-quests">
      <h4>Not tracked on {p.mapName}</h4>
      {p.hiddenHere.map((t) => (
        <div key={t.id} className="row">
          <span className="grow muted">
            {t.name} <KappaBadge task={t} />
          </span>
          <button onClick={() => p.onHide(t.id, false)}>Show</button>
        </div>
      ))}
    </section>
  );
  if (byTask.size === 0)
    return (
      <div className="list">
        {nextCard}
        <div className="empty">No tracked quests on {p.mapName}. If that's wrong, check Settings → My quests.</div>
        {storySection}
        {hiddenList}
      </div>
    );
  const renderQuest = ({ task, items }: { task: ApiTask; items: MapObjective[] }) => {
    const shut = folded.has(task.id);
    const ticked = items.filter((o) => p.done.has(o.objective.id)).length;
    const lead = items.find((o) => !p.done.has(o.objective.id)) ?? items[0]!;
    return (
    <section key={task.id} className={`quest${shut ? ' shut' : ''}${task.id === p.next?.objective?.task.id ? ' sel' : ''}`}>
      <h3 className="quest-head">
        <button className="q-toggle" aria-expanded={!shut} title={shut ? 'Show the objectives' : 'Fold this quest'} onClick={() => fold([task.id], !shut)}>
          <span className="q-ic" title={MARKER_LABEL[lead.kind]} dangerouslySetInnerHTML={{ __html: glyph(lead.kind, 19) }} />
          <span className="q-title">
            {task.name} <KappaBadge task={task} />
            <small>{task.trader.name}</small>
            {p.friends.filter((f) => f.ids.has(task.id)).map((f, i) => (
              <span key={i} className="q-with" style={{ '--c': f.color } as CSSProperties} title={`${f.name} has this quest too`}>
                {f.name}
              </span>
            ))}
          </span>
          <span className="q-prog" title="Objectives ticked on this map">
            {ticked}/{items.length}
          </span>
          <i className="q-chev" />
        </button>
        <button
          className="icon hide-btn"
          title="Don't track this quest (hides it from the map, list, Bring list and route)"
          aria-label={`Don't track ${task.name}`}
          onClick={() => p.onHide(task.id, true)}
          dangerouslySetInnerHTML={{ __html: EYE_OFF }}
        />
      </h3>
      {!shut && items.map((o) => {
        const on = p.floorsOn(o);
        const chip = floorChip(on);
        return (
          <label key={o.objective.id} className={`obj${p.done.has(o.objective.id) ? ' done' : ''}`}>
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
      })}
    </section>
    );
  };
  const everyone = byRoute([...byTask.values()], p.stops);
  // A trader without quests on this map can't stay picked.
  const picked = everyone.some((g) => g.task.trader.name === trader) ? trader : null;
  const groups = picked ? everyone.filter((g) => g.task.trader.name === picked) : everyone;
  const allFolded = groups.every((g) => folded.has(g.task.id));
  // Nothing on this map in particular: these count wherever you raid.
  const anywhere = groups.filter((g) => g.items.every((o) => o.anyMap));
  const here = groups.filter((g) => !anywhere.includes(g));
  const regular = here.filter((g) => !isTransitTask(g.task));
  const transit = here.filter((g) => isTransitTask(g.task));
  return (
    <div className="list">
      {new Set(everyone.map((g) => g.task.trader.name)).size > 1 && <TraderStrip groups={everyone} done={p.done} value={picked} onChange={setTrader} />}
      {nextCard}
      {groups.length > 1 && (
        <div className="q-bar">
          <span className="grow">
            {groups.length} quests{p.stops.length > 0 && ', in route order'}
          </span>
          <button onClick={() => fold(groups.map((g) => g.task.id), !allFolded)}>{allFolded ? 'Expand all' : 'Collapse all'}</button>
        </div>
      )}
      {regular.map(renderQuest)}
      {regular.length === 0 && !picked && <div className="empty">No {transit.length > 0 ? 'other ' : ''}tracked quests for {p.mapName} itself.</div>}
      {transit.length > 0 && (
        <div className="transit-quests">
          <h4 className="quest-head">
            <span className="grow">Transit quests ({transit.length})</span>
            <button
              title="Stop tracking every transit quest on this map (bring them back under Not tracked or Settings → My quests)"
              onClick={() => p.onHide(transit.map((g) => g.task.id), true)}
            >
              Don't track these
            </button>
          </h4>
          {transit.map(renderQuest)}
        </div>
      )}
      {anywhere.length > 0 && (
        <div className="transit-quests">
          <h4 className="quest-head" title="Their objectives count on this map as well">
            <span className="grow">On any map ({anywhere.length})</span>
          </h4>
          {anywhere.map(renderQuest)}
        </div>
      )}
      {storySection}
      {hiddenList}
    </div>
  );
}

const NO_FRIENDS: SquadMember[] = [];
const NO_BRING: BringSection[] = [];

/** The map's own must-brings (Terminal: the access item for each ending, optional helpers). */
function MapBring({ sections }: { sections: BringSection[] }) {
  return (
    <>
      {sections.map((s) => (
        <section key={s.title} className="bring-map">
          <h4>{s.title}</h4>
          {s.intro && <p className="muted bring-intro">{s.intro}</p>}
          {s.rows.map((r, i) => (
            <div key={i} className="bring-card">
              <span className="bring-icons">
                {r.items.slice(0, 2).map((it) => (
                  <img key={it.name} src={it.icon} alt="" title={it.name} onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                ))}
              </span>
              <div className="bring-body">
                {r.label && <span className="bring-tag">{r.label}</span>}
                {r.items.map((it, j) => (
                  <div key={it.name} className="bring-name">
                    {j > 0 && <span className="bring-plus">+</span>}
                    {it.name}
                  </div>
                ))}
                <div className="bring-note">{r.note}</div>
              </div>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

const NO_KEEP: KeepItem[] = [];

/** Items as a stash grid: how many you have and want, a tick for found in raid. Click one to count it. */
function KeepGrid(p: { title: string; list: KeepItem[]; onHandedIn: (objectiveId: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  if (!p.list.length) return null;
  const sel = p.list.find((e) => e.key === open);
  const left = p.list.filter((e) => e.have < e.left).length;
  const count = (e: KeepItem, by: 1 | -1) => {
    const c = countFound(e, by);
    if (c) void api.setItemsFound(c.objectiveId, c.found);
  };
  return (
    <section className="keep">
      <h4>
        <span className="grow">{p.title}</span>
        {left ? `${left} to find` : 'All found'}
      </h4>
      <div className="keep-grid">
        {p.list.map((e) => {
          const it = e.items[0]!;
          return (
            <button
              key={e.key}
              className={`slot keep-slot${e.key === open ? ' sel' : ''}${e.left ? (e.have >= e.left ? ' full' : '') : ' gone'}`}
              title={`${e.label}${e.foundInRaid ? ' (found in raid)' : ''}`}
              aria-expanded={e.key === open}
              onClick={() => setOpen(e.key === open ? null : e.key)}
            >
              {it.iconLink && !broken.has(it.id) ? (
                <img src={it.iconLink} alt={e.label} loading="lazy" decoding="async" onError={() => setBroken((b) => new Set(b).add(it.id))} />
              ) : (
                <span className="keep-name">{it.shortName}</span>
              )}
              {e.items.length > 1 && <span className="keep-any">any</span>}
              {e.foundInRaid && <span className="keep-fir" dangerouslySetInnerHTML={{ __html: IC_TICK }} />}
              <b>{!e.left ? '✓' : e.have ? `${e.have}/${e.left}` : `×${e.left}`}</b>
            </button>
          );
        })}
      </div>
      {sel && (
        <div className="keep-info">
          <div className="keep-title">{sel.label}</div>
          <div className="muted">{sel.foundInRaid ? 'Must be found in raid' : "Doesn't have to be found in raid"}</div>
          {sel.items.length > 1 && (
            <div className="muted">
              Any of: {sel.items.slice(0, 12).map((i) => i.shortName).join(', ')}
              {sel.items.length > 12 && ` and ${sel.items.length - 12} more`}
            </div>
          )}
          {sel.left > 0 && (
            <div className="keep-count" role="group" aria-label="How many you have">
              <span className="grow">In your stash</span>
              <button aria-label="One fewer" disabled={!sel.have} onClick={() => count(sel, -1)}>
                −
              </button>
              <b aria-live="polite">
                {sel.have} of {sel.left}
              </b>
              <button aria-label="One more" disabled={sel.have >= sel.left} onClick={() => count(sel, 1)}>
                +
              </button>
            </div>
          )}
          {sel.uses.map((u) => (
            <label key={u.objectiveId} className={`obj${u.done ? ' done' : ''}`} title="Tick it once you've handed these in">
              <input type="checkbox" checked={u.done} onChange={() => p.onHandedIn(u.objectiveId)} />
              <span className="obj-text">
                {u.task.name} <span className="muted">· {u.task.trader.name}</span>
              </span>
              <span className="q-prog">×{u.count}</span>
            </label>
          ))}
        </div>
      )}
    </section>
  );
}

function LoadoutPanel(p: {
  bring: ReturnType<typeof bringList>;
  extra: BringSection[];
  keepNow: KeepItem[];
  keepNext: KeepItem[];
  onHandedIn: (objectiveId: string) => void;
}) {
  const [keep, setKeep] = useState<boolean>(() => load('bringKeep', false));
  const show = (on: boolean) => {
    setKeep(on);
    save('bringKeep', on);
  };
  return (
    <div className="list">
      <div className="seg" role="group" aria-label="What to list">
        <button className={keep ? '' : 'on'} aria-pressed={!keep} title="What to take into this raid" onClick={() => show(false)}>
          This raid
        </button>
        <button className={keep ? 'on' : ''} aria-pressed={keep} title="Items your quests want handed in: don't sell these" onClick={() => show(true)}>
          Keep
        </button>
      </div>
      {!keep && <RaidBring bring={p.bring} extra={p.extra} />}
      {keep && (
        <>
          <KeepGrid title="For quests you have" list={p.keepNow} onHandedIn={p.onHandedIn} />
          <KeepGrid title="For the quests after those" list={p.keepNext} onHandedIn={p.onHandedIn} />
          {p.keepNow.length + p.keepNext.length > 0 ? (
            <p className="muted keep-note">
              <span className="keep-fir" dangerouslySetInnerHTML={{ __html: IC_TICK }} /> Found in raid only. Items leave the list when their quest is
              finished. The app can't see your stash: click an item to count what you have. Hideout items aren't included.
            </p>
          ) : (
            <div className="empty">Your quests don't need any items handed in.</div>
          )}
        </>
      )}
    </div>
  );
}

function RaidBring(p: { bring: ReturnType<typeof bringList>; extra: BringSection[] }) {
  if (p.bring.length === 0 && p.extra.length === 0) return <div className="empty">Nothing special to bring for your quests on this map.</div>;
  const titles = { place: 'Items to place', key: 'Keys', use: 'Items to use', weapon: 'Required weapons' } as const;
  return (
    <>
      <MapBring sections={p.extra} />
      {(Object.keys(titles) as (keyof typeof titles)[]).map((k) => {
        const rows = p.bring.filter((b) => b.kind === k);
        if (!rows.length) return null;
        return (
          <section key={k}>
            <h4>{titles[k]}</h4>
            {rows.map((b) => (
              <div key={b.key} className="bring">
                {b.items[0]?.iconLink && (
                  <img src={b.items[0].iconLink} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                )}
                <div>
                  <div>
                    {b.count > 1 && <b>{b.count}× </b>}
                    {b.label}
                  </div>
                  <div className="muted">{b.reason}</div>
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}

const HOTKEY_NAMES: Record<HotkeyAction, string> = { mode: 'Overlay ↔ window', clickThrough: 'Click-through', visible: 'Hide or show' };

/** Settings → Hotkeys: click one, then press the new combination. */
function Hotkeys({ saved }: { saved: Settings['hotkeys'] }) {
  const [editing, setEditing] = useState<HotkeyAction | null>(null);
  const [failed, setFailed] = useState<HotkeyAction[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => void api.failedHotkeys().then((f) => setFailed(f ?? [])), [saved]);
  const change = (action: HotkeyAction, combo: string) =>
    api.setHotkey(action, combo).then(
      () => setProblem(null),
      (e) => setProblem(`${hotkeyLabel(combo)} ${e === 'used' ? 'is already one of your hotkeys' : e === 'taken' ? 'is used by another program' : "can't be used"}. Nothing changed.`),
    );
  useEffect(() => {
    if (!editing) return;
    void api.pauseHotkeys(true);
    const key = (e: globalThis.KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') return setEditing(null);
      const combo = readHotkey(e);
      if (!combo) return;
      if (combo === 'bad') return setProblem('Use Ctrl or Alt with a key, or an F key, so the game keeps its own keys.');
      setEditing(null);
      void change(editing, combo);
    };
    const stop = () => setEditing(null);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', stop);
      void api.pauseHotkeys(false);
    };
  }, [editing]);
  return (
    <section>
      <h4>Hotkeys</h4>
      {(Object.keys(HOTKEY_NAMES) as HotkeyAction[]).map((a) => {
        const combo = hotkey(saved, a);
        return (
          <div key={a} className="row">
            <span className="grow">
              {HOTKEY_NAMES[a]}
              {failed.includes(a) && <small className="bad"> Used by another program: pick another</small>}
            </span>
            {combo !== DEFAULT_HOTKEYS[a] && editing !== a && (
              <button className="link" onClick={() => void change(a, DEFAULT_HOTKEYS[a])}>
                Reset
              </button>
            )}
            <button className={`hotkey${editing === a ? ' on' : ''}`} title="Change this hotkey" onClick={() => {
              setProblem(null);
              setEditing(editing === a ? null : a);
            }}>
              {editing === a ? 'Press keys…' : hotkeyLabel(combo)}
            </button>
          </div>
        );
      })}
      {problem && <p className="bad">{problem}</p>}
      {editing && !problem && <p className="muted">Press the new combination, or Esc to keep the old one.</p>}
    </section>
  );
}

function SettingsPanel(p: {
  main: MainState;
  tasks: ApiTask[];
  data: TarkovData;
  set: (s: Partial<Settings>) => void;
  refresh: () => void;
  loading: boolean;
  version: string;
  appUpdate: UpdateState;
  onCheckApp: () => void;
  onInstallApp: (u: Update) => void;
}) {
  const { settings, status, questLog } = p.main;
  const [q, setQ] = useState('');
  const [show, setShow] = useState<'active' | 'transit' | 'hidden' | 'all'>('active');
  const states = useMemo(() => questStates(p.tasks, questLog, p.main.manual), [p.tasks, questLog, p.main.manual]);
  const hidden = new Set(settings.hiddenQuests ?? []);
  const list = p.tasks
    .filter((t) => q || show === 'all' || (show === 'hidden' ? hidden.has(t.id) : show === 'transit' ? isTransitTask(t) : states.get(t.id)?.active))
    .filter((t) => !q || t.name.toLowerCase().includes(q.toLowerCase()) || t.trader.name.toLowerCase().includes(q.toLowerCase()))
    .slice(0, 150);
  const pick = async (key: 'logsPath' | 'screenshotsPath', title: string) => {
    const dir = await api.pickFolder(title);
    if (dir) p.set({ [key]: dir });
  };
  return (
    <div className="list settings">
      <section>
        <h4>Game folders</h4>
        <div className="row">
          <span className={status.logsFound ? 'ok' : 'bad'}>{status.logsFound ? '●' : '○'}</span>
          <span className="path">Logs: {status.logsPath ?? 'not found'}</span>
          <button onClick={() => void pick('logsPath', 'Select the EFT "Logs" folder')}>Change</button>
        </div>
        <div className="row">
          <span className={status.screenshotsFound ? 'ok' : 'bad'}>{status.screenshotsFound ? '●' : '○'}</span>
          <span className="path">Screenshots: {status.screenshotsPath ?? 'not found'}</span>
          <button onClick={() => void pick('screenshotsPath', 'Select the EFT "Screenshots" folder')}>Change</button>
        </div>
        <label className="row">
          <input type="checkbox" checked={settings.deleteScreenshots !== false} onChange={(e) => p.set({ deleteScreenshots: e.target.checked })} />
          Delete screenshots after reading my position
        </label>
      </section>
      <section>
        <h4>Route</h4>
        <label className="row">
          Side
          <select value={settings.faction} onChange={(e) => p.set({ faction: e.target.value as 'pmc' | 'scav' })}>
            <option value="pmc">PMC</option>
            <option value="scav">Scav</option>
          </select>
        </label>
        <label className="row">
          <input type="checkbox" checked={settings.routeToExtract} onChange={(e) => p.set({ routeToExtract: e.target.checked })} />
          Finish the route at the nearest extract
        </label>
        <label className="row">
          <input type="checkbox" checked={settings.questPhotos !== false} onChange={(e) => p.set({ questPhotos: e.target.checked })} />
          Show location photos when hovering a quest (from the wiki, loaded on first hover)
        </label>
        {settings.mode === 'overlay' && (
          <label className="row">
            Overlay opacity
            <input type="range" min={0.4} max={1} step={0.02} value={settings.opacity} onChange={(e) => p.set({ opacity: Number(e.target.value) })} />
          </label>
        )}
        <p className="muted">The overlay needs EFT in Borderless mode.</p>
      </section>
      <Hotkeys saved={settings.hotkeys} />
      <MarkerColors colors={settings.markerColors ?? {}} set={p.set} />
      <section>
        <h4>
          My quests <small className="muted">synced from your game logs</small>
        </h4>
        <p className="muted">
          Updates by itself as you accept and finish quests. Earlier quests in a chain are marked done automatically. Tick a
          quest here only if something looks wrong.
        </p>
        <label className="row">
          Game mode
          <select value={settings.gameMode} onChange={(e) => p.set({ gameMode: e.target.value as Settings['gameMode'] })}>
            <option value="auto">
              Follow the game{p.main.gameMode.current ? ` (now ${GAME_MODE_LABEL[p.main.gameMode.current]})` : ''}
            </option>
            {(Object.keys(GAME_MODE_LABEL) as GameMode[]).map((m) => (
              <option key={m} value={m}>
                {GAME_MODE_LABEL[m]}
              </option>
            ))}
          </select>
        </label>
        <p className="muted">PvP, PvP Season and PvE each have their own quests. Showing {GAME_MODE_LABEL[p.main.gameMode.viewing]}.</p>
        {p.main.autoResets[p.main.gameMode.viewing] && (
          <p className="muted">
            {GAME_MODE_LABEL[p.main.gameMode.viewing]} profile reset (new season, wipe or prestige) found on{' '}
            {new Date(p.main.autoResets[p.main.gameMode.viewing]!).toLocaleDateString()}: quest history before it is ignored.
          </p>
        )}
        <div className="row">
          {settings.questResetAt?.[p.main.gameMode.viewing] ? (
            <>
              <span className="muted grow">
                Ignoring {GAME_MODE_LABEL[p.main.gameMode.viewing]} history before{' '}
                {new Date(settings.questResetAt[p.main.gameMode.viewing]!).toLocaleDateString()} (wipe).
              </span>
              <button onClick={() => void api.undoFresh()}>Undo</button>
            </>
          ) : (
            <>
              <span className="muted grow">After a wipe, start this mode's quests from scratch.</span>
              <button
                onClick={() => {
                  if (confirm(`Start ${GAME_MODE_LABEL[p.main.gameMode.viewing]} quests fresh? Older log history for this mode will be ignored.`)) void api.startFresh();
                }}
              >
                Start fresh
              </button>
            </>
          )}
        </div>
        <div className="row">
          <input className="grow" placeholder="Search all quests or traders…" value={q} onChange={(e) => setQ(e.target.value)} />
          {!q && (
            <select value={show} onChange={(e) => setShow(e.target.value as typeof show)} title="Which quests to list">
              <option value="active">Active</option>
              <option value="transit">Transit quests</option>
              <option value="hidden">Not tracked ({hidden.size})</option>
              <option value="all">All</option>
            </select>
          )}
        </div>
        <p className="muted">
          First box: the quest is active. Eye: track it on the map. Untracked quests stay active but are left off the map,
          quest list, Bring list and route.
        </p>
        {list.map((t) => {
          const manual = p.main.manual[t.id];
          const st = states.get(t.id);
          const on = !!st?.active;
          const why =
            manual !== undefined ? 'set by you'
            : on ? 'active'
            : st?.source === 'inferred' ? 'done (earlier in a chain)'
            : questLog[t.id]?.status === 'failed' ? 'failed'
            : st?.closed ? 'finished'
            : '';
          return (
            <div key={t.id} className="row task">
              <input type="checkbox" checked={on} onChange={(e) => void api.setManualQuest(t.id, e.target.checked)} />
              <span className="grow">
                {t.name} <KappaBadge task={t} /> <small className="muted">{t.trader.name}</small>
              </span>
              <small className="muted">{why}</small>
              <button
                className={`icon track-btn${hidden.has(t.id) ? '' : ' on'}`}
                title={hidden.has(t.id) ? 'Not tracked: click to show it on the map again' : 'Tracked: click to hide it from the map'}
                onClick={() => void api.setQuestHidden(t.id, !hidden.has(t.id))}
                dangerouslySetInnerHTML={{ __html: hidden.has(t.id) ? EYE_OFF : EYE_ON }}
              />
              {manual !== undefined && (
                <button title="Use the game logs again" onClick={() => void api.setManualQuest(t.id, null)}>
                  ↺
                </button>
              )}
            </div>
          );
        })}
        {list.length === 0 && (
          <div className="muted">{show === 'hidden' && !q ? 'You track every quest.' : 'No quests here. Search above to find any quest.'}</div>
        )}
      </section>
      <section>
        <h4>Data</h4>
        <div className="row">
          <span className="grow">
            {SOURCE_LABEL[p.data.source]}
            <br />
            <span className="muted">
              Downloaded {ago(p.data.fetchedAt)} · last checked {ago(p.data.checkedAt)} · {p.data.tasks.length} quests
            </span>
          </span>
          <button onClick={p.refresh} disabled={p.loading}>
            {p.loading ? 'Checking…' : 'Check for updates'}
          </button>
        </div>
        {p.data.stale && <div className="muted">{p.data.stale}</div>}
        <p className="muted">Checked once when the app starts. Use the button to check again.</p>
        <p className="muted">What each extract needs comes from the Escape from Tarkov Wiki (CC BY-SA), as of 28 December 2026.</p>
      </section>
      <section>
        <h4>App</h4>
        <div className="row">
          <span className="grow">
            Escape Artist {p.version}
            <br />
            <span className="muted">
              {p.appUpdate.kind === 'checking'
                ? 'Checking for a new version…'
                : p.appUpdate.kind === 'none'
                  ? "You're on the latest version."
                  : p.appUpdate.kind === 'available'
                    ? `Version ${p.appUpdate.update.version} is available.`
                    : p.appUpdate.kind === 'downloading'
                      ? `Downloading the update${p.appUpdate.percent !== null ? ` · ${p.appUpdate.percent}%` : '…'}`
                      : p.appUpdate.kind === 'error'
                        ? `Couldn't check for updates (${p.appUpdate.message}).`
                        : 'Updates are checked when the app starts.'}
            </span>
          </span>
          {p.appUpdate.kind === 'available' ? (
            <button onClick={() => p.appUpdate.kind === 'available' && p.onInstallApp(p.appUpdate.update)}>Update now</button>
          ) : (
            <button onClick={p.onCheckApp} disabled={p.appUpdate.kind === 'checking' || p.appUpdate.kind === 'downloading'}>
              Check for app updates
            </button>
          )}
        </div>
        <p className="muted">New versions come from the project's GitHub releases and are verified before installing.</p>
      </section>
    </div>
  );
}

const SOURCE_LABEL: Record<TarkovData['source'], string> = {
  json: 'tarkov.dev (live data files)',
  graphql: 'tarkov.dev API',
  cache: 'Saved copy on this PC (tarkov.dev unreachable)',
  snapshot: 'Data built into the app (tarkov.dev unreachable)',
};

function ago(iso: string): string {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago (${new Date(iso).toLocaleDateString()})`;
}

function StatusLine({ main, activeCount, hiddenCount }: { main: MainState; activeCount: number | null; hiddenCount: number }) {
  const s = main.status;
  if (!s.logsFound) return <span className="bad">EFT logs not found — set the folder in Settings.</span>;
  return (
    <span>
      Logs ✓{activeCount !== null && ` · ${activeCount} active quests`}
      {hiddenCount > 0 && ` (${hiddenCount} not tracked)`}
      {main.player && ' · position from screenshot'}
    </span>
  );
}

/** "streets-of-tarkov" -> "Streets of Tarkov" for story step map tags. */
function mapLabel(normalized: string): string {
  const special: Record<string, string> = { 'streets-of-tarkov': 'Streets of Tarkov', 'the-lab': 'The Lab', 'the-labyrinth': 'The Labyrinth', 'ground-zero': 'Ground Zero' };
  return special[normalized] ?? normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

/** Settings → Map colors: one picker per thing drawn on the map. Saved shortly after you stop dragging. */
function MarkerColors(p: { colors: Record<string, string>; set: (s: Partial<Settings>) => void }) {
  const [local, setLocal] = useState(p.colors);
  useEffect(() => setLocal(p.colors), [p.colors]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = (next: Record<string, string>) => {
    setLocal(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => p.set({ markerColors: next }), 250);
  };
  const resolved = colorsFrom(local);
  const changed = Object.keys(local).length > 0;
  return (
    <section>
      <details className="colors-details">
        <summary>
          <h4 className="colors-h">Map colors</h4>
          <span className="muted"> {changed ? `${Object.keys(local).length} changed` : 'default colors'} · click to change</span>
        </summary>
      <div className="row">
        <span className="muted grow">Quest objectives are round, extracts are solid squares, spawns are small dots.</span>
        {changed && <button onClick={() => save({})}>Reset all</button>}
      </div>
      {COLOR_GROUPS.map((g) => (
        <div key={g.title} className="color-group">
          <div className="muted color-title">{g.title}</div>
          {g.keys.map(([key, label]) => (
            <label key={key} className="row color-row">
              <input type="color" value={resolved[key]} onChange={(e) => save({ ...local, [key]: e.target.value })} />
              <ColorPreview k={key} c={resolved[key]} />
              <span className="grow">{label}</span>
              {local[key] && local[key] !== DEFAULT_COLORS[key] && (
                <button
                  className="icon"
                  title="Back to the default color"
                  onClick={(e) => {
                    e.preventDefault();
                    const { [key]: _, ...rest } = local;
                    save(rest);
                  }}
                >
                  ↺
                </button>
              )}
            </label>
          ))}
        </div>
      ))}
      </details>
    </section>
  );
}

/** A small copy of how the thing looks on the map. */
function ColorPreview({ k, c }: { k: ColorKey; c: string }) {
  if (k === 'spawn') return <span className="pv-dot" style={{ background: c }} />;
  if (k === 'route') return <span className="pv-line" style={{ borderColor: c }} />;
  if (k === 'player')
    return (
      <svg viewBox="0 0 24 24" width="18" height="18">
        <path d="M12 2l7 19-7-4-7 4z" fill={c} stroke="#000" strokeWidth="1.5" />
      </svg>
    );
  if (k === 'panel' || k === 'mapKey') return <span className="poi pv" style={{ '--c': c } as CSSProperties} />;
  if (k === 'bd') return <span className="mk pv" style={{ '--c': c } as CSSProperties} dangerouslySetInnerHTML={{ __html: IC_BD.replace('width="16" height="16"', 'width="12" height="12"') }} />;
  if (k === 'exfil') return <span className="exfil pv" style={{ '--c': c } as CSSProperties} dangerouslySetInnerHTML={{ __html: exfilGlyph(11) }} />;
  return <span className="mk pv" style={{ '--c': c } as CSSProperties} dangerouslySetInnerHTML={{ __html: glyph(k, 12) }} />;
}

/** Story tab order: what you're doing, then what you can start, then what's finished. */
const STATE_ORDER: ChapterState[] = ['in-progress', 'not-started', 'done'];

const STATE_LABEL: Record<ChapterState, string> = { 'not-started': 'Not started', 'in-progress': 'In progress', done: 'Done' };

/**
 * How to start a story chapter on this map: the places from the wiki's "Requirements", their
 * in-game photos (fetched when first shown), and a button once it's started.
 */
function StoryStartGuide(p: { chapter: StoryChapter; starts: StoryStart['options']; mapKey?: string }) {
  const [photos, setPhotos] = useState<GuideImage[]>([]);
  useEffect(() => {
    let alive = true;
    void api.getStoryStartPhotos(p.chapter.page, p.chapter.wikiUrl).then((all) => {
      if (alive && p.mapKey) setPhotos(imagesForObjective(all, p.mapKey, p.starts.map((s) => s.text).join(' ')).slice(0, 4));
    });
    return () => {
      alive = false;
    };
  }, [p.chapter, p.mapKey, p.starts]);
  return (
    <div className="story-start">
      <div>
        <b>How to start{p.chapter.start?.intro ? ':' : ''}</b> {p.chapter.start?.intro}
      </div>
      <ul>
        {p.starts.map((o) => (
          <li key={o.text}>{o.text}</li>
        ))}
      </ul>
      {photos.length > 0 && (
        <div className="story-photos">
          {photos.map((ph) => (
            <figure key={ph.file}>
              <img src={`${ph.url}${ph.url!.includes('?') ? '&' : '?'}th=1`} alt={ph.caption} title={ph.caption} referrerPolicy="no-referrer" decoding="async" />
              {ph.caption && <figcaption>{ph.caption}</figcaption>}
            </figure>
          ))}
        </div>
      )}
      <button onClick={() => void api.setStoryStarted(p.chapter.name, true)}>I've started it</button>
    </div>
  );
}

/** Story tab: main story chapters (from the wiki), their state, how to start them and their steps. */
function StoryPanel(p: {
  settings: Settings;
  set: (s: Partial<Settings>) => void;
  story: { chapters: StoryChapter[]; fetchedAt: string } | null;
  storyError: string | null;
  storyDone: Set<string>;
  storyStarted: Set<string>;
}) {
  const { settings } = p;
  const toggle = (
    <label className="row">
      <input type="checkbox" checked={settings.showStory} onChange={(e) => p.set({ showStory: e.target.checked })} />
      Show main story steps for each map (checklist)
    </label>
  );
  const about = (
    <p className="muted">
      The game logs don't record story progress and the wiki has no positions, so story steps are a checklist you tick yourself (saved per
      game mode). Tick everything you've already done once here.
    </p>
  );
  if (!settings.showStory || !p.story)
    return (
      <div className="list settings">
        <section>
          <h4>Main story</h4>
          {toggle}
          {about}
          {settings.showStory && (p.storyError ? <div className="bad">{p.storyError}</div> : <div className="muted">Loading story chapters…</div>)}
        </section>
      </div>
    );
  const chapters = p.story.chapters.map((c) => ({ c, st: chapterState(c, p.storyDone, p.storyStarted) }));
  return (
    <div className="list settings">
      {STATE_ORDER.map((state) => {
        const group = chapters.filter((x) => x.st === state);
        return (
          group.length > 0 && (
            <div key={state} className="story-group">
              <h4>{STATE_LABEL[state]}</h4>
              {group.map(({ c }) => (
                <StoryChapterRow key={c.name} c={c} st={state} storyDone={p.storyDone} storyStarted={p.storyStarted} />
              ))}
            </div>
          )
        );
      })}
      <section>
        {toggle}
        {about}
        <p className="muted credit">Story chapters from the Escape from Tarkov Wiki (escapefromtarkov.fandom.com), CC BY-SA.</p>
      </section>
    </div>
  );
}

/** One chapter: name, progress and the step you're on; opens to its steps and how to start it. */
function StoryChapterRow({ c, st, storyDone, storyStarted }: { c: StoryChapter; st: ChapterState; storyDone: Set<string>; storyStarted: Set<string> }) {
  const ids = c.steps.map((s) => s.id);
  // Progress counts your own path: the endings you didn't take aren't missing steps.
  const path = pathSteps(c, storyDone);
  const doneCount = path.filter((s) => storyDone.has(s.id)).length;
  const active = st === 'in-progress' ? activeSteps(c, storyDone) : [];
  // Where you are in the chapter: highlighted in the list.
  const current = new Set(active.map((x) => x.id));
  const markedOnly = st === 'in-progress' && storyStarted.has(c.name) && doneCount === 0;
  // The step you're on, shown without opening the chapter.
  const nextStep = active.find((x) => !x.optional) ?? null;
  const startMaps = [...new Set((c.start?.options ?? []).flatMap((o) => o.maps))];
  const where = startMaps.length > 1 ? `${startMaps.length} maps` : startMaps.map(mapLabel).join(', ');
  let meta: ReactNode = `${doneCount} of ${path.length}`;
  if (st === 'not-started') meta = `${where ? `${where} · ` : ''}${path.length} steps`;
  else if (st === 'done') meta = <span className="ok">Done</span>;
  return (
    <details className="story-details">
      <summary>
        <span className="story-title">{c.name}</span>
        <span className="story-meta">{meta}</span>
        {nextStep && (
          <span className="story-next">
            {nextStep.text}
            {nextStep.maps.length > 0 && <span className="muted"> · {nextStep.maps.map(mapLabel).join(', ')}</span>}
          </span>
        )}
        {st === 'in-progress' && (
          <span className="story-bar">
            <i style={{ width: `${(doneCount / Math.max(1, path.length)) * 100}%` }} />
          </span>
        )}
      </summary>
      {st === 'not-started' && c.start && (
        <div className="story-start">
          <b>How to start:</b> {c.start.intro}
          {c.start.options.length > 0 && (
            <ul>
              {c.start.options.map((o) => (
                <li key={o.text}>
                  {o.text}
                  {o.maps.length > 0 && <span className="muted"> · {o.maps.map(mapLabel).join(', ')}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="row">
        {st === 'not-started' && <button onClick={() => void api.setStoryStarted(c.name, true)}>Mark started</button>}
        {markedOnly && <button onClick={() => void api.setStoryStarted(c.name, false)}>Mark not started</button>}
        <button onClick={() => void api.setStoryDone(ids, true)}>Mark chapter done</button>
        <button onClick={() => void api.setStoryDone(ids, false)}>Clear</button>
      </div>
      {c.steps.map((s, i) => {
        const branchStart = s.branch && s.branch !== c.steps[i - 1]?.branch;
        return (
          <div key={s.id}>
            {branchStart && <div className="story-branch">{s.branch}</div>}
            <label className={`obj${storyDone.has(s.id) ? ' done' : ''}${current.has(s.id) ? ' story-current' : ''}`} style={{ paddingLeft: s.depth * 16 }}>
              <input
                type="checkbox"
                checked={storyDone.has(s.id)}
                onChange={(e) => void api.setStoryDone(e.target.checked ? stepsUpTo(c, s.id) : [s.id], e.target.checked)}
              />
              <span>
                {s.text}
                {s.optional && <em> (optional)</em>}
                {s.maps.length > 0 && <span className="muted"> · {s.maps.map(mapLabel).join(', ')}</span>}
              </span>
            </label>
          </div>
        );
      })}
    </details>
  );
}

/** Cogwheel for the Settings button. */
const GEAR =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

/** Ticking story steps: each one also ticks the earlier steps of its chapter (same path). */
function withEarlierSteps(chapters: StoryChapter[], ids: string[]): string[] {
  const out = new Set<string>();
  for (const id of ids) {
    const c = chapters.find((ch) => ch.steps.some((st) => st.id === id));
    for (const x of c ? stepsUpTo(c, id) : [id]) out.add(x);
  }
  return [...out];
}

/** Map button icons (line icons, drawn in the button's text colour). */
const NO_ZONES: BotZone[] = [];
const NO_POIS: MapPoi[] = [];
const NO_OBJECTIVES: MapObjective[] = [];
const NO_EXTRACTS: { id: string; name: string | null; position: Vec3; info: ExtractInfo | null }[] = [];
const NO_STOPS: { targetId: string }[] = [];
const NO_SPAWNS: { name: string | null; position: Vec3 }[] = [];
/** All markers: an eye (shown) / a struck-out eye (hidden). */
const IC_EYE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const IC_EYE_OFF = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-2.2 3.2M6.6 6.6A17.4 17.4 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20"/></svg>';
/** Rotate: a clockwise arrow. */
const IC_ROTATE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>';
/** Panels and Toolsets go under the "Fix" button; keys and locked doors under "Keys". */
const isFixPoi = (p: MapPoi) => p.kind === 'panel' || p.kind === 'button' || p.kind === 'toolset';
/** Toolsets: a toolbox. */
const IC_TOOLSET = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V5h6v3M3 13h18"/></svg>';
/** Explosive charges: a bomb with a lit fuse. */
const IC_CHARGE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="14" r="7" fill="currentColor"/><path d="M15 9l2.5-2.5M17 4l1 1M20 3v2M21 7h-2"/></svg>';
/** Electrical panels: a lightning bolt, like the panel markers. */
const IC_FIX = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>';
/** Keys: a key. */
const IC_POI = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L21 2M16 7l3 3M18 5l2 2"/></svg>';
/** Black Division: a diamond, matching their map marker. */
const IC_BD = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="12" r="1.4" fill="currentColor"/><circle cx="15" cy="12" r="1.4" fill="currentColor"/><path d="M8 20v2h8v-2"/><path d="M12.5 17l-.5-1-.5 1h1z"/><path d="M16 20a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20"/></svg>';
const IC_TICK = '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const IC_LAYERS = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/></svg>';
const IC_QUESTS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';
const IC_ROUTE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h8a4 4 0 0 0 0-8H9a4 4 0 0 1 0-8h8"/></svg>';
const IC_SPAWNS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/></svg>';
const IC_EXTRACTS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 4h6v16h-6"/><path d="M10 16l4-4-4-4M4 12h10"/></svg>';
const IC_CLEAR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

