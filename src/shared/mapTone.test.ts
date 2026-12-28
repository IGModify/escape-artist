import { describe, expect, it } from 'vitest';
import { toneColor, toneMap } from './mapTone';

describe('toneMap', () => {
  it('rewrites colours in styles and attributes, not references', () => {
    const out = toneMap('<style>.a { fill:#144043; stroke: red } .b{fill:url(#abc123);fill:none}</style><path fill="#fff" id="fff"/><use href="#144043"/>');
    expect(out).toContain(`fill:${toneColor('#144043')}`);
    expect(out).toContain('stroke: #96382f');
    expect(out).toContain('url(#abc123)');
    expect(out).toContain('fill:none');
    expect(out).toContain(`fill="${toneColor('#ffffff')}" id="fff"`);
    expect(out).toContain('href="#144043"');
  });
  it('darkens and mutes, and leaves black black', () => {
    expect(toneColor('#000')).toBe('#000000');
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(toneColor('#1f6f6f').slice(i, i + 2), 16)) as [number, number, number];
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(40);
    expect(g).toBeLessThan(0x6f);
  });
});
