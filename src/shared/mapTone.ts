// Mutes tarkov.dev's bright map drawings to the app's dark, worn look, so the markers stand out. The
// colours are rewritten once when a drawing loads (a CSS filter would be redone on every pan and zoom).

const NAMED: Record<string, string> = { red: '#ff0000', white: '#ffffff', gray: '#808080', grey: '#808080' };
/** Danger zones stay recognisably red. */
const isDanger = ([r, g, b]: number[]) => r! > 170 && g! < 70 && b! < 70;

export function toneColor(hex: string): string {
  const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex;
  const rgb = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16));
  if (isDanger(rgb)) return '#96382f';
  const [r, g, b] = rgb as [number, number, number];
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const keep = 0.36;
  // Mostly grey, slightly warm, darker, a touch more contrast.
  const out = [r, g, b].map((v, i) => {
    const muted = (luma + (v - luma) * keep) * [1.04, 1, 0.92][i]! * 0.74;
    return Math.max(0, Math.min(255, Math.round((muted - 128) * 1.14 + 128)));
  });
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** The drawing with every fill, stroke and gradient colour toned. References like url(#id) are left alone. */
export function toneMap(svg: string): string {
  return svg.replace(
    /((?:fill|stroke|stop-color|color)\s*(?::|=\s*["'])\s*)(#(?:[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])|(?:red|white|gr[ae]y)\b)/gi,
    (_, before: string, color: string) => before + toneColor(NAMED[color.toLowerCase()] ?? color),
  );
}
