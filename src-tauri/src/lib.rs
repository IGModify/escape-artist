//! Native shell: windows (overlay / windowed), hotkeys, click-through, file access,
//! game log tailing and screenshot watching. Everything else lives in the UI (src/).

mod history;
mod logs;
mod paths;
mod settings;

use notify::{EventKind, RecursiveMode, Watcher};
use serde_json::Value;
use settings::{Bounds, Settings};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, RunEvent, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

struct AppState {
    data_dir: PathBuf,
    settings: Mutex<Settings>,
    log_generation: Arc<AtomicU64>,
    screenshot_watcher: Mutex<Option<notify::RecommendedWatcher>>,
    /// The folder being watched; screenshot_delete only touches files directly inside it.
    screenshot_dir: Mutex<Option<PathBuf>>,
    /// Hotkeys another program already had.
    hotkeys_failed: Mutex<Vec<&'static str>>,
}

const MAIN: &str = "main";

// ---------- window modes ----------

fn default_bounds(overlay: bool) -> Bounds {
    if overlay {
        Bounds { x: 1460.0, y: 100.0, width: 420.0, height: 640.0 }
    } else {
        Bounds { x: 80.0, y: 60.0, width: 1100.0, height: 760.0 }
    }
}

/// One window serves both modes: it is created transparent, and windowed mode simply
/// paints an opaque background and turns the frame back on. No restart, no reload.
/// Must be called without holding the settings lock: resizing fires window events
/// synchronously, and those record the new bounds (which takes the lock).
fn apply_mode(win: &WebviewWindow, overlay: bool, click_through: bool, b: Bounds) {
    let _ = win.set_decorations(!overlay);
    let _ = win.set_shadow(!overlay);
    let _ = win.set_always_on_top(overlay);
    let _ = win.set_ignore_cursor_events(click_through);
    let _ = win.set_size(LogicalSize::new(b.width, b.height));
    let _ = win.set_position(LogicalPosition::new(b.x, b.y));
}

fn remember_bounds(win: &WebviewWindow, state: &AppState) {
    if win.is_minimized().unwrap_or(false) {
        return;
    }
    let (Ok(pos), Ok(size), Ok(scale)) = (win.outer_position(), win.inner_size(), win.scale_factor()) else { return };
    let pos = pos.to_logical::<f64>(scale);
    let size = size.to_logical::<f64>(scale);
    state.settings.lock().unwrap().set_bounds(Bounds { x: pos.x, y: pos.y, width: size.width, height: size.height });
}

/// Applies a settings change from the UI or a hotkey: saves, updates the window, tells the UI.
fn change_settings(app: &AppHandle, patch: Value) -> Value {
    let state = app.state::<AppState>();
    let win = app.get_webview_window(MAIN);
    let mode_changes = patch.get("mode").is_some_and(|m| *m != state.settings.lock().unwrap().value["mode"]);
    if mode_changes {
        if let Some(w) = &win {
            remember_bounds(w, &state); // keep the old mode's position
        }
    }
    let (value, overlay, click, bounds) = {
        let mut s = state.settings.lock().unwrap();
        s.patch(patch.clone());
        if mode_changes {
            s.patch(serde_json::json!({ "clickThrough": false }));
        }
        s.save();
        let overlay = s.overlay();
        (s.value.clone(), overlay, s.click_through(), s.bounds().unwrap_or_else(|| default_bounds(overlay)))
    }; // lock released before touching the window
    if let Some(w) = &win {
        if mode_changes {
            apply_mode(w, overlay, click, bounds);
        } else if patch.get("clickThrough").is_some() {
            let _ = w.set_ignore_cursor_events(click);
        }
    }
    let _ = app.emit("settings", &value);
    value
}

/// While the game has focus the overlay is just a picture: let WebView2 trim its memory.
/// Back to normal as soon as the user clicks into the app, so interaction stays snappy.
#[cfg(windows)]
fn set_low_memory(win: &WebviewWindow, low: bool) {
    let _ = win.with_webview(move |wv| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows::core::Interface;
        let Ok(core) = wv.controller().CoreWebView2() else { return };
        let Ok(core) = core.cast::<ICoreWebView2_19>() else { return }; // older runtime: skip
        let level = if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
        let _ = core.SetMemoryUsageTargetLevel(level);
    });
}

#[cfg(not(windows))]
fn set_low_memory(_: &WebviewWindow, _: bool) {}

// ---------- commands ----------

#[tauri::command]
fn settings_get(state: State<AppState>) -> Value {
    state.settings.lock().unwrap().value.clone()
}

#[tauri::command]
fn settings_set(app: AppHandle, patch: Value) -> Value {
    change_settings(&app, patch)
}

/// Only plain relative paths inside the app's folder ("cache/raw/tasks.json").
fn safe_join(base: &Path, rel: &str) -> Result<PathBuf, String> {
    let p = Path::new(rel);
    if p.components().all(|c| matches!(c, Component::Normal(_))) {
        Ok(base.join(p))
    } else {
        Err(format!("invalid path: {rel}"))
    }
}

#[tauri::command]
fn store_read(state: State<AppState>, path: String) -> Result<Option<String>, String> {
    let file = safe_join(&state.data_dir, &path)?;
    Ok(std::fs::read_to_string(file).ok())
}

#[tauri::command]
fn store_write(state: State<AppState>, path: String, text: String) -> Result<(), String> {
    let file = safe_join(&state.data_dir, &path)?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(file, text).map_err(|e| e.to_string())
}

/// Data shipped with the installer (build/snapshot → resources/snapshot).
#[tauri::command]
fn snapshot_read(app: AppHandle, path: String) -> Result<Option<String>, String> {
    let base = app.path().resource_dir().map_err(|e| e.to_string())?.join("snapshot");
    // `npm run dev` has no installed resources: read the project's build/snapshot instead. Only in
    // debug builds, so release builds never contain the build machine's folder path.
    #[cfg(debug_assertions)]
    let base = if base.is_dir() { base } else { PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("build").join("snapshot") };
    let file = safe_join(&base, &path)?;
    Ok(std::fs::read_to_string(file).ok())
}

#[tauri::command]
fn find_logs_folder() -> Option<String> {
    paths::find_logs_folder().map(|p| p.to_string_lossy().into())
}

#[tauri::command]
fn default_screenshots_folder(app: AppHandle) -> Option<String> {
    let docs = app.path().document_dir().ok()?;
    Some(docs.join("Escape From Tarkov").join("Screenshots").to_string_lossy().into())
}

/// Starts (or restarts) following a Logs folder and returns the quest history of every
/// session, tagged by game mode. None if the folder doesn't exist. Runs off the UI thread:
/// the first scan of a large Logs folder reads every session once (cached afterwards).
#[tauri::command]
async fn logs_watch(app: AppHandle, path: String) -> Option<history::QuestHistory> {
    let state = app.state::<AppState>();
    state.log_generation.fetch_add(1, Ordering::SeqCst); // stops any previous tailer
    let root = PathBuf::from(path);
    if !root.is_dir() {
        return None;
    }
    let generation = state.log_generation.clone();
    let index_file = state.data_dir.join("log-index.json");
    let emitter = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let emit = move |chunk: logs::LogChunk| {
            let _ = emitter.emit("log-chunk", chunk);
        };
        // Follow first, so lines written while history is scanned aren't missed
        // (an event seen by both is harmless: the UI keeps the newest per quest).
        let mut tailer = logs::Tailer::new(root.clone());
        let mut emit = emit;
        tailer.start(&mut emit);
        logs::spawn(tailer, generation, emit);
        history::load(&root, &index_file)
    })
    .await
    .ok()
}

/// Watches the screenshot folder; each new file name carries the player's position.
#[tauri::command]
fn screenshots_watch(app: AppHandle, state: State<AppState>, path: String) -> bool {
    let mut slot = state.screenshot_watcher.lock().unwrap();
    *slot = None;
    *state.screenshot_dir.lock().unwrap() = None;
    let dir = PathBuf::from(path);
    if !dir.is_dir() {
        return false;
    }
    *state.screenshot_dir.lock().unwrap() = Some(dir.clone());
    let watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(event) = res else { return };
        if !matches!(event.kind, EventKind::Create(_) | EventKind::Modify(notify::event::ModifyKind::Name(_))) {
            return;
        }
        for p in event.paths {
            let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            if name.to_ascii_lowercase().ends_with(".png") {
                let _ = app.emit("screenshot", name);
            }
        }
    });
    let Ok(mut w) = watcher else { return false };
    if w.watch(&dir, RecursiveMode::NonRecursive).is_err() {
        return false;
    }
    *slot = Some(w);
    true
}

/// The path of a screenshot the UI may delete: a plain .png name directly inside the watched folder.
fn screenshot_path(dir: &Path, name: &str) -> Option<PathBuf> {
    let p = Path::new(name);
    let plain = p.components().count() == 1 && matches!(p.components().next(), Some(Component::Normal(_)));
    (plain && name.to_ascii_lowercase().ends_with(".png")).then(|| dir.join(p))
}

/// Deletes a screenshot once its position has been read. The game may still be writing it,
/// so this retries for a few seconds in the background.
#[tauri::command]
fn screenshot_delete(state: State<AppState>, name: String) -> bool {
    let Some(dir) = state.screenshot_dir.lock().unwrap().clone() else { return false };
    let Some(path) = screenshot_path(&dir, &name) else { return false };
    std::thread::spawn(move || {
        // The game may still be writing it, and OneDrive can hold a new file while it uploads:
        // keep trying for about a minute, quickly at first.
        for attempt in 0..40u64 {
            match std::fs::remove_file(&path) {
                Ok(()) => return,
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => return,
                Err(_) => std::thread::sleep(std::time::Duration::from_millis(if attempt < 10 { 500 } else { 1800 })),
            }
        }
    });
    true
}

/// Squad topics are made by the UI from the squad code: "ea" and 32 hex digits, nothing else.
fn squad_topic_ok(topic: &str) -> bool {
    topic.len() == 34 && topic.starts_with("ea") && topic[2..].bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Sends one encrypted squad message to the relay. Not stored there ("cache=no"): only friends
/// listening right now get it. Done here because ntfy.sh takes messages from apps, not web pages.
#[tauri::command]
async fn squad_send(topic: String, text: String) -> Result<(), String> {
    use tauri_plugin_http::reqwest;
    static CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    if !squad_topic_ok(&topic) || text.len() > 1000 {
        return Err("invalid message".into());
    }
    let client = CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent(concat!("EscapeArtist/", env!("CARGO_PKG_VERSION")))
            .timeout(std::time::Duration::from_secs(15))
            .build()
            .unwrap_or_default()
    });
    let url = format!("https://ntfy.sh/{topic}?cache=no&firebase=no");
    let res = client.post(url).body(text).send().await.map_err(|_| "offline".to_string())?;
    match res.status().as_u16() {
        200 => Ok(()),
        429 => Err("limit".into()),
        s => Err(format!("HTTP {s}")),
    }
}

#[tauri::command]
fn window_minimize(app: AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.minimize();
    }
}

#[tauri::command]
fn app_quit(app: AppHandle) {
    app.exit(0);
}

// ---------- hotkeys ----------

/// What each hotkey does, and its combination until you change it (settings.json "hotkeys").
/// Same as DEFAULT_HOTKEYS in src/shared/hotkeys.ts.
const HOTKEYS: [(&str, &str); 3] = [("mode", "Ctrl+Alt+KeyO"), ("clickThrough", "Ctrl+Alt+KeyL"), ("visible", "Ctrl+Alt+KeyH")];

/// "Ctrl+Alt+KeyO" as a shortcut. It needs Ctrl or Alt, or must be an F key: a hotkey works
/// everywhere, so a plain key would be taken away from the game.
fn read_combo(combo: &str) -> Option<Shortcut> {
    let s: Shortcut = combo.parse().ok()?;
    let f_key = s.key.to_string().strip_prefix('F').is_some_and(|n| n.parse::<u8>().is_ok());
    (f_key || s.mods.intersects(Modifiers::CONTROL | Modifiers::ALT)).then_some(s)
}

/// The hotkeys in use; one that can't be read falls back to its default.
fn hotkeys(settings: &Value) -> Vec<(Shortcut, &'static str)> {
    HOTKEYS
        .iter()
        .filter_map(|(action, default)| {
            let saved = settings["hotkeys"][*action].as_str().and_then(read_combo);
            Some((saved.or_else(|| read_combo(default))?, *action))
        })
        .collect()
}

/// Registers the hotkeys in use and remembers which ones another program already has
/// (the buttons in the UI still work).
fn register_hotkeys(app: &AppHandle) {
    let state = app.state::<AppState>();
    let wanted = hotkeys(&state.settings.lock().unwrap().value);
    let keys = app.global_shortcut();
    let _ = keys.unregister_all();
    let failed = wanted.into_iter().filter(|(s, _)| keys.register(*s).is_err()).map(|(_, action)| action).collect();
    *state.hotkeys_failed.lock().unwrap() = failed;
}

/// Changes one hotkey. "used": another of yours has it; "taken": another program has it.
#[tauri::command]
fn hotkey_set(app: AppHandle, state: State<AppState>, action: String, combo: String) -> Result<(), String> {
    let new = read_combo(&combo).ok_or("invalid")?;
    let old = state.settings.lock().unwrap().value.clone();
    let current = hotkeys(&old);
    if !current.iter().any(|(_, a)| *a == action) {
        return Err("invalid".into());
    }
    if current.iter().any(|(s, a)| *a != action && *s == new) {
        return Err("used".into());
    }
    let before = old["hotkeys"].as_object().cloned().unwrap_or_default();
    let mut after = before.clone();
    after.insert(action.clone(), combo.into());
    state.settings.lock().unwrap().patch(serde_json::json!({ "hotkeys": after }));
    register_hotkeys(&app);
    if state.hotkeys_failed.lock().unwrap().contains(&action.as_str()) {
        state.settings.lock().unwrap().patch(serde_json::json!({ "hotkeys": before }));
        register_hotkeys(&app);
        return Err("taken".into());
    }
    change_settings(&app, serde_json::json!({ "hotkeys": after })); // saves and tells the UI
    Ok(())
}

/// Off while you press a new combination in Settings, so the old ones don't fire.
#[tauri::command]
fn hotkeys_pause(app: AppHandle, paused: bool) {
    if paused {
        let _ = app.global_shortcut().unregister_all();
    } else {
        register_hotkeys(&app);
    }
}

#[tauri::command]
fn hotkeys_failed(state: State<AppState>) -> Vec<&'static str> {
    state.hotkeys_failed.lock().unwrap().clone()
}

fn on_hotkey(app: &AppHandle, action: &str) {
    let state = app.state::<AppState>();
    let (overlay, click) = {
        let s = state.settings.lock().unwrap();
        (s.overlay(), s.value["clickThrough"] == true)
    };
    match action {
        "mode" => {
            change_settings(app, serde_json::json!({ "mode": if overlay { "windowed" } else { "overlay" } }));
        }
        "clickThrough" if overlay => {
            change_settings(app, serde_json::json!({ "clickThrough": !click }));
        }
        "visible" => {
            if let Some(w) = app.get_webview_window(MAIN) {
                if w.is_visible().unwrap_or(true) {
                    let _ = w.hide();
                } else {
                    let _ = w.show();
                }
            }
        }
        _ => {}
    }
}

// ---------- app ----------

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window(MAIN) {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        // App updates from GitHub Releases (signed; see plugins.updater in tauri.conf.json).
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let wanted = hotkeys(&app.state::<AppState>().settings.lock().unwrap().value);
                    if let Some((_, action)) = wanted.into_iter().find(|(s, _)| s == shortcut) {
                        on_hotkey(app, action);
                    }
                })
                .build(),
        )
        .setup(|app| {
            // TQO_DATA_DIR lets the demo/test scripts use a throwaway profile.
            let data_dir = std::env::var_os("TQO_DATA_DIR")
                .map(PathBuf::from)
                .unwrap_or(app.path().app_data_dir()?);
            let settings = Settings::load(data_dir.join("settings.json"));

            let overlay = settings.overlay();
            let b = settings.bounds().unwrap_or_else(|| default_bounds(overlay));
            let win = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()))
                .title("Escape Artist")
                .transparent(true)
                .decorations(!overlay)
                .shadow(!overlay)
                .always_on_top(overlay)
                .inner_size(b.width, b.height)
                .position(b.x, b.y)
                .min_inner_size(320.0, 360.0)
                // Software rendering: the UI is a flat map, and this keeps the GPU (and ~130 MB of
                // GPU-process memory) for the game. The --disable-features list is Tauri's default.
                .additional_browser_args(
                    "--disable-gpu --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection",
                )
                .build()?;
            let _ = win.set_ignore_cursor_events(settings.click_through());

            app.manage(AppState {
                data_dir,
                settings: Mutex::new(settings),
                log_generation: Arc::new(AtomicU64::new(0)),
                screenshot_watcher: Mutex::new(None),
                screenshot_dir: Mutex::new(None),
                hotkeys_failed: Mutex::new(Vec::new()),
            });
            register_hotkeys(app.handle());
            Ok(())
        })
        .on_window_event(|win, event| {
            let Some(w) = win.app_handle().get_webview_window(MAIN) else { return };
            match event {
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => remember_bounds(&w, &win.app_handle().state::<AppState>()),
                WindowEvent::Focused(focused) => set_low_memory(&w, !focused),
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            settings_get,
            settings_set,
            store_read,
            store_write,
            snapshot_read,
            find_logs_folder,
            default_screenshots_folder,
            logs_watch,
            screenshots_watch,
            screenshot_delete,
            squad_send,
            hotkey_set,
            hotkeys_pause,
            hotkeys_failed,
            window_minimize,
            app_quit
        ])
        .build(tauri::generate_context!())
        .expect("failed to start Escape Artist");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app.try_state::<AppState>() {
                state.settings.lock().unwrap().save(); // persists window positions
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{hotkeys, read_combo, screenshot_path, squad_topic_ok, HOTKEYS};
    use std::path::Path;

    #[test]
    fn squad_messages_only_go_to_squad_topics() {
        assert!(squad_topic_ok("ea0123456789abcdef0123456789abcdef"));
        for bad in ["", "ea", "ea0123456789abcdef0123456789abcde/", "ea0123456789ABCDEF0123456789abcdef", "xx0123456789abcdef0123456789abcdef", "ea0123456789abcdef0123456789abcdef0"] {
            assert!(!squad_topic_ok(bad), "{bad}");
        }
    }

    #[test]
    fn hotkeys_never_take_a_plain_key_from_the_game() {
        for ok in ["Ctrl+Alt+KeyO", "Alt+Digit1", "Ctrl+Shift+Numpad5", "F7", "Shift+F12", "Alt+Backquote", "Ctrl+BracketLeft", "Ctrl+ArrowUp"] {
            assert!(read_combo(ok).is_some(), "{ok}");
        }
        for bad in ["KeyW", "Shift+KeyW", "Tab", "", "Ctrl+", "Ctrl+Nope"] {
            assert!(read_combo(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn a_broken_saved_hotkey_falls_back_to_the_default() {
        let used = hotkeys(&serde_json::json!({ "hotkeys": { "mode": "F7", "visible": "KeyW" } }));
        assert_eq!(used.iter().map(|(_, a)| *a).collect::<Vec<_>>(), ["mode", "clickThrough", "visible"]);
        assert_eq!(used[0].0, read_combo("F7").unwrap());
        assert_eq!(used[2].0, read_combo(HOTKEYS[2].1).unwrap());
        assert_eq!(hotkeys(&serde_json::json!({})).len(), 3);
    }

    /// Reaches the real relay: cargo test -- --ignored squad_relay
    #[test]
    #[ignore]
    fn squad_relay_accepts_messages() {
        let topic = format!("ea{:032x}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos());
        tauri::async_runtime::block_on(super::squad_send(topic, "dGVzdA==".into())).unwrap();
    }

    #[test]
    fn only_plain_png_names_can_be_deleted() {
        let dir = Path::new("C:/shots");
        assert_eq!(screenshot_path(dir, "2025-01-01[12-00]_1, 2, 3_0, 0, 0, 1_0.0 (0).png"), Some(dir.join("2025-01-01[12-00]_1, 2, 3_0, 0, 0, 1_0.0 (0).png")));
        assert_eq!(screenshot_path(dir, "a.PNG"), Some(dir.join("a.PNG")));
        for bad in ["../a.png", "sub/a.png", "C:/a.png", "/a.png", "a.jpg", "..", ""] {
            assert_eq!(screenshot_path(dir, bad), None, "{bad}");
        }
    }
}
