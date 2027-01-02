<p align="center">
  <img src="build/icon.png" width="112" alt="">
</p>

<h1 align="center">Escape Artist</h1>

<p align="center">
  A free desktop companion for Escape from Tarkov: your quests on the map, what to bring, and the shortest route from your spawn.
</p>

<p align="center">
  <b><a href="https://github.com/IGModify/escape-artist/releases/latest">Download for Windows</a></b>
</p>

![The Map screen: Customs with quest markers and a route, and the quest list beside it](docs/map.png)

## What it does

- **Your active quests on every map**, read from the game's own log files. The app switches to your map when you load into a raid.
- **The shortest route** from where you are, through every objective that's left, to the nearest extract.
- **Your position**, from a screenshot: press your screenshot key and the map shows where you are, on which floor, and the next stop.
- **What to bring** into this raid, and **what to keep** in your stash for your quests.
- **Extracts** with what each one needs, **PMC spawns**, and a floor switcher on maps with several levels.
- **Squad:** see where friends took their last screenshot, and which quests you share.
- **Main story** steps for each map, if you want them.

It never reads the game's memory or injects anything into the game. It only reads log files and screenshot filenames.

## Install

1. [Download the latest version](https://github.com/IGModify/escape-artist/releases/latest): `Escape.Artist_<version>_x64-setup.exe`, about 4 MB.
2. Run it. It installs for the current user (no admin needed) and adds **Escape Artist** to the Desktop and the Start menu.

The installer isn't signed with a paid Windows certificate, so the first time Windows may say "Windows protected your PC": click **More info → Run anyway**.

**Updates:** when it starts, the app checks GitHub for a newer release and offers **Update now**. Your settings and progress are kept. Updates are signed, and the app only installs ones signed with this project's key. You can also check in Settings → App.

It needs Microsoft's WebView2, which comes with Windows 10 and 11. If it's missing, the installer downloads it. To uninstall, use Windows Settings → Apps.

## Start using it

1. Open the app, then the game. Your quests appear on their own.
2. Once you spawn, press your screenshot key (PrtSc). The app shows your position and draws the route. Press it again any time to update both.
3. Click a marker, or tick an objective in the list, when you've done it. The route updates.

If your quests don't appear, set the EFT logs folder in Settings → Game folders.

## Window or overlay

| Mode | What it is |
| --- | --- |
| Window | A normal app window with the map and your quests side by side. Good for a second monitor. |
| Overlay | Transparent and always on top of the game. Drag it by the top strip. Needs EFT in **Borderless** mode. |

Each mode remembers its own size and position.

| Hotkey | What it does |
| --- | --- |
| **Ctrl+Alt+O** | Switches between window and overlay |
| **Ctrl+Alt+L** | Click-through: clicks on the overlay go to the game |
| **Ctrl+Alt+H** | Hides or shows the app |

Change them in Settings → Hotkeys.

<p align="center">
  <img src="docs/overlay.png" width="330" alt="The overlay: a narrow window with the next stop, the map and the four screens">
</p>

## The screens

![The Tasks screen: traders, the quest list, and the open quest with the map zoomed to it](docs/tasks.png)

- **Map:** the map, with your quests, Bring list and story beside it. The app opens here.
- **Tasks:** laid out like the game's. Click a trader for only their quests; open a quest to zoom the map to it.
- **Bring:** **This raid** lists items to place or use, keys (with alternatives) and required weapons. **Keep** lists the items your active quests, and the ones right after them, want handed in.
- **Story:** the main story, chapter by chapter.

The map picker shows how many of your quests have something left on each map. **Squad**, **Layers** and the ⚙ **Settings** button are in the bottom bar.

## Quests

- **Where they come from:** the app reads EFT's `Logs` folder (read-only) and follows new lines as you play. If you've reached a quest, the ones before it in its chain count as done, which covers history older than your logs. Correct anything by hand in Settings → My quests.
- **Game modes:** PvP, PvP Season and PvE each keep their own progress. **Start fresh** hides a mode's older history after a wipe. When you take a prestige, that mode's quests and story start over here too.
- **Not tracking a quest:** the eye button on a quest hides it everywhere. Settings → My quests brings it back.
- **On any map:** quests that count anywhere ("Eliminate PMC operatives") are listed on every map. Raider and Rogue kills are listed only where they spawn. Arena quests are left out.
- **Transit quests** have their own section, and **Don't track these** hides them all at once.
- **Kappa:** quests needed for Collector have a purple **K**.
- **Keep list:** click an item to count how many you have, see its quests, and tick off what you've handed in. The app can't see your stash or hideout.

## The map

- **Layers** turns quests, the route, spawns and extracts on or off. Some maps have more, such as Black Division zones, keys and doors, or Toolsets.
- **Markers:** quest objectives are round, one color per type; extracts are squares; PMC spawns are small dots. Change any color in Settings → Map colors. A small picture beside a marker is the item you need there.
- **Several in one place:** objectives that would overlap become one marker with a count. Hover to list them, click to zoom in.
- **Kill zones and item spawns:** hover a marker to see the area a kill has to happen in, or every spot an item can spawn. Click to keep it shown.
- **Floors:** each floor button shows how many objectives are left there, and a dot marks your floor. Objectives on other floors are lighter, with ▲/▼ to show the way. **PageUp / PageDown** step through floors.
- **Extracts:** **!** means it needs something (a key, a note, a flare, a paid car, a co-op partner) or isn't open every raid; hover it to see what. **?** means the wiki doesn't list its conditions.
- **Photos:** hover a quest marker to see the wiki's guide photos for it. Turn them off in Settings → Route.

The route uses straight lines plus a penalty for changing floors, because the public data has no walls or paths. Up to 12 stops it is the exact shortest under that measure; with more it is a close estimate.

## Squad

Press **Squad** to create one, and give the code to friends who use the app. Each time one of you takes a screenshot, the others see that spot with a nickname, direction and age. It's the last screenshot, not live tracking. Friends' screenshots never change your own quests or route.

You also see which maps you all have quests on, and which quests you share. Untick **Share my quests with the squad** to keep yours to yourself.

The squad is off until you create or join one, and **Leave squad** stops it. Anyone with the code can see your positions. The relay, [ntfy.sh](https://ntfy.sh), allows 250 messages a day per internet connection.

## Main story

The game's logs don't record story progress, so you tick the steps yourself, separately for each game mode. Each map shows only the step you're on in each chapter. Chapters that need something to start them show **Not started** with a short guide and photos; press **I've started it** and the steps appear.

## Privacy

No account, no ads, no analytics. Your quests, settings and progress stay on your PC.

The app connects to:

| Where | What for |
| --- | --- |
| [tarkov.dev](https://tarkov.dev) | Quest, map and item data, and item pictures |
| [Escape from Tarkov Wiki](https://escapefromtarkov.fandom.com) | Guide photos when you hover a quest, and story steps if the Story tab is on |
| GitHub | App updates, and the map list |
| [ntfy.sh](https://ntfy.sh) | Only while you're in a squad |

Squad messages (nickname, map, last screenshot's position, and your quests if you share them) are encrypted with the squad code. ntfy.sh can't read them and is asked not to store them, but it sees your IP address, as any site does.

Once the app has read a position from a screenshot, it deletes that screenshot so the folder doesn't fill up. Only screenshots with a position in their name are deleted. You can turn this off in Settings.

## Where the data comes from

Quests, zones, spawns and extracts come from [tarkov.dev](https://tarkov.dev), checked once when the app starts:

1. `json.tarkov.dev`, the data files the tarkov.dev website itself loads. Nothing is downloaded unless the data changed.
2. The `api.tarkov.dev` GraphQL API, if those files fail or change format.
3. The last good copy saved on your PC.
4. The copy built into the installer.

Settings → Data → **Check for updates** checks again.

## Credits

- Data and maps: [tarkov.dev](https://tarkov.dev).
- Extract conditions (as of 28 December 2026), story steps and guide photos: [Escape from Tarkov Wiki](https://escapefromtarkov.fandom.com), CC BY-SA.
- End of the Line: adapted from [re3mr's map](https://re3mr.com) ([CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), and so is [the adapted drawing](src/renderer/src/maps/end-of-the-line.svg)): traced, recolored, and each floor placed in game coordinates. A drawing from tarkov.dev replaces it as soon as there is one.
- Lettering: [Chakra Petch](https://github.com/m4rc1e/Chakra-Petch) ([SIL Open Font License](src/renderer/src/fonts/OFL.txt)).

Escape Artist is a fan project. It isn't made or endorsed by Battlestate Games. Escape from Tarkov and its artwork belong to them.

## How it's built

- **`src-tauri/` (Rust, Tauri 2)** handles the system work: one window that switches between overlay and windowed without reloading, click-through, global hotkeys, settings, file storage, finding the EFT install, tailing the game logs (every 2 s, complete lines only), and watching the screenshot folder.
- **`src/shared/` (TypeScript, no platform code)** holds the logic: log parsing, the tarkov.dev data source and converter, quest/map logic and the route solver.
- **`src/renderer/` (React + Leaflet)** is the UI. `platform.ts` is the bridge to the Rust side.

To stay light while you play:
- The UI renders without the GPU, so the graphics card is left to the game.
- While the app isn't focused, WebView2 is asked to trim its memory. Clicking into the app restores normal mode.
- Outside a squad there are no background timers in the interface. Data is checked once per start.
- Downloaded data is cut down to just the fields the app uses.

## Develop

```powershell
npm install
npm run dev                      # app with hot reload (needs Rust + MSVC build tools)
npm test                         # TypeScript tests (vitest) + Rust tests (cargo)
npm run dist                     # refresh the bundled data snapshot, then build the installer
node scripts/demo.mjs windowed   # built app + fake EFT install with real Customs quests
```

### Publishing a new version

```powershell
node scripts/release.mjs 0.4.0   # sets the version everywhere, commits, tags and pushes
```

GitHub then builds, signs and publishes the release (`.github/workflows/release.yml`), and installed copies offer the update the next time they start. Releases are built on GitHub, not on a personal PC, so no local paths end up in the program. The signing key lives outside the project (`%USERPROFILE%\.tauri\escape-artist.key` and `.password`) and in the repository's secrets; keep a backup, because without it installed copies can't receive updates.
