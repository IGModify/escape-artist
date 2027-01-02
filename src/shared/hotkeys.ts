// Global hotkeys. Saved as "Ctrl+Alt+KeyO": the physical key, which is what src-tauri registers.
export type HotkeyAction = 'mode' | 'clickThrough' | 'visible';

/** Same as HOTKEYS in src-tauri/src/lib.rs. */
export const DEFAULT_HOTKEYS: Record<HotkeyAction, string> = { mode: 'Ctrl+Alt+KeyO', clickThrough: 'Ctrl+Alt+KeyL', visible: 'Ctrl+Alt+KeyH' };

export const hotkey = (saved: Partial<Record<HotkeyAction, string>> | undefined, action: HotkeyAction) => saved?.[action] ?? DEFAULT_HOTKEYS[action];

/** "Ctrl+Alt+KeyO" as people write it: "Ctrl+Alt+O". */
export const hotkeyLabel = (combo: string) => combo.replace(/\b(Key|Digit)(?=\w$)/, '').replace(/Numpad(?=\w)/, 'Num ').replace(/Arrow(?=\w)/, '');

type Press = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>;

/**
 * The combination being pressed: null while only Ctrl, Alt or Shift is down, "bad" for one that would
 * take a key away from the game. It needs Ctrl or Alt, or must be an F key.
 */
export function readHotkey(e: Press): string | 'bad' | null {
  if (/^(Control|Alt|Shift|Meta|OS)/.test(e.code) || !e.code) return null;
  if (e.metaKey || !(e.ctrlKey || e.altKey || /^F\d{1,2}$/.test(e.code))) return 'bad';
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.code].filter(Boolean).join('+');
}
