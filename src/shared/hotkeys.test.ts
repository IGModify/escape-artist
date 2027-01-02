import { describe, expect, it } from 'vitest';
import { hotkey, hotkeyLabel, readHotkey } from './hotkeys';

const press = (code: string, mods = '') => readHotkey({ code, ctrlKey: mods.includes('c'), altKey: mods.includes('a'), shiftKey: mods.includes('s'), metaKey: mods.includes('m') });

describe('hotkeys', () => {
  it('reads a combination, waiting while only modifiers are down', () => {
    expect(press('ControlLeft', 'c')).toBeNull();
    expect(press('KeyM', 'cs')).toBe('Ctrl+Shift+KeyM');
    expect(press('F7')).toBe('F7');
  });
  it("doesn't take plain keys away from the game", () => {
    for (const [code, mods] of [['KeyW', ''], ['Tab', 's'], ['Digit1', ''], ['KeyL', 'cm']] as const) expect(press(code, mods)).toBe('bad');
  });
  it('shows them as people write them, and falls back to the defaults', () => {
    expect(hotkeyLabel(hotkey(undefined, 'mode'))).toBe('Ctrl+Alt+O');
    expect(hotkeyLabel(hotkey({ mode: 'Alt+Digit1' }, 'mode'))).toBe('Alt+1');
    expect(hotkeyLabel('Ctrl+Numpad5')).toBe('Ctrl+Num 5');
    expect(hotkeyLabel('F7')).toBe('F7');
  });
});
