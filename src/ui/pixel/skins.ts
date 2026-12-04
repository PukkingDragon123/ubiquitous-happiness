// The UI skins: ONE hand-painted WOODEN pixel-art kit (src/ui/pixel/wood.ts, v8g) behind the names every screen
// already uses. Every panel, card, slot, plaque, button, tab, keycap, knob and checkbox is painted at ONE texel per UI
// px, so the UI canvas blows it up by whole numbers with nearest filtering, on the same pixel grid as the Alagard text:
// oak beams with grain and knots, iron corner straps and nails, stained walnut wells, parchment, painted plank tabs.
//
//   skin('wood', 160, 90)                 panel canvas, 160 x 90 UI px
//   btnSkin('green', 'hover', 64, 22)     button canvas (normal | hover | down | disabled | on)
//   PAD.wood                              content insets [l, t, r, b] (UI px)
//
// Kinds (the old names keep working):
//   wood / stone / cream    the big oak frame (straps, nails) round walnut boards / sea-stained boards / parchment
//   dark / sail             a slimmer oak card round walnut / parchment (sub-panels, speech bubbles, tags)
//   paper                   a tacked parchment card (tooltips, objectives)
//   inset / insetCream      a recessed walnut / parchment well; slot (+ slotBlue / slotTv): a small cubby
//   plaque / brass          a cream-painted sign plank with brass nails / an ochre-painted one
//   blueprint / card / cardSel / tv   sea-stained cards and wells (cardSel: the painted ochre rim)
import { woodFrame, woodCard, woodPaper, woodWell, woodPlaque, woodButton, woodTab, woodClose, woodKeycap, woodKnob, woodCheck, W } from './wood';

export type SkinKind = 'wood' | 'stone' | 'blueprint' | 'paper' | 'tv' | 'dark' | 'slot' | 'slotBlue' | 'slotTv' | 'card' | 'cardSel' | 'plaque'
  | 'cream' | 'inset' | 'insetCream' | 'brass' | 'sail';
export type BtnStyle = 'wood' | 'blue' | 'tv' | 'red' | 'green' | 'gold' | 'stone' | 'dark' | 'brass';
export type BtnState = 'normal' | 'hover' | 'down' | 'disabled' | 'on';

export const PAD: Record<SkinKind, [number, number, number, number]> = {
  wood: [9, 9, 9, 9], stone: [9, 9, 9, 9], cream: [10, 10, 10, 10], blueprint: [7, 7, 7, 7], paper: [6, 5, 6, 7], tv: [5, 5, 5, 5],
  dark: [6, 6, 6, 6], slot: [2, 2, 2, 2], slotBlue: [2, 2, 2, 2], slotTv: [2, 2, 2, 2], card: [4, 4, 4, 4], cardSel: [4, 4, 4, 4],
  plaque: [6, 4, 6, 5], brass: [6, 4, 6, 5], inset: [4, 4, 4, 4], insetCream: [4, 4, 4, 4], sail: [7, 7, 7, 7],
};

/** the kit palette: use these for anything drawn next to the skins (oak, walnut, brass, parchment, paint accents) */
export const KIT = {
  ink: '#170d14', ink2: '#231920',
  /** (kept name) the dark rule tones on walnut cards */
  teal: ['#170d14', '#231920', '#4a2729', '#64362f', '#7f4a36', '#9b623f'],
  brass: ['#542f0c', '#825114', '#d0a034', '#ebc95a', '#fff0a6'],
  cream: ['#b89766', '#d4b884', '#e6d1a1', '#fbf2da'],
  oil: ['#120c12', '#1a1219', '#2d2027', '#443139'],
  wood: ['#1f1119', '#321b22', '#4a2729', '#64362f', '#7f4a36', '#9b623f', '#b57c4b'],
  water: ['#081016', '#112129', '#1d363d', '#315155', '#a2d2b6'],
  sand: ['#94744f', '#b89766', '#d4b884', '#e6d1a1'],
  kelp: ['#1d4229', '#3f7836', '#5b963e', '#bcd97a'],
  coral: ['#601a27', '#ad3a32', '#cc5a3c', '#f5b27a'],
  sea: ['#173a4c', '#2c6d6e', '#438a80', '#a2d2b6'],
  /** text on dark wood and on parchment */
  text: '#f6ead0', textDim: '#bfa98a', textInk: '#2a160c', textInkDim: '#6e4e34',
  good: '#3f7836', goodLight: '#a8d870', bad: '#ad3a32', badLight: '#ff9a7a', info: '#2c6d6e', infoLight: '#a2d2b6', gold: '#ebc95a',
} as const;

// ------------------------------------------------------------------ cache
const cache = new Map<string, HTMLCanvasElement>();
let cacheTexels = 0;
/** painted canvases, LRU, within a texel budget */
function cached(key: string, fn: () => HTMLCanvasElement) {
  let c = cache.get(key);
  if (c) { cache.delete(key); cache.set(key, c); return c; }
  c = fn(); cache.set(key, c); cacheTexels += c.width * c.height;
  while ((cacheTexels > 8e6 || cache.size > 1200) && cache.size > 1) {
    const first = cache.keys().next().value as string;
    const old = cache.get(first)!; cache.delete(first); cacheTexels -= old.width * old.height;
  }
  return c;
}

const KINDS: Record<SkinKind, (w: number, h: number) => HTMLCanvasElement> = {
  wood: (w, h) => woodFrame(w, h, { inset: 'walnut', pad: [8, 8, 8, 8] }),
  stone: (w, h) => woodFrame(w, h, { inset: 'sea', pad: [8, 8, 8, 8] }),
  cream: (w, h) => woodFrame(w, h, { inset: 'parch', pad: [8, 8, 8, 8] }),
  dark: (w, h) => woodCard(w, h, 'walnut', 4), sail: (w, h) => woodCard(w, h, 'parch', 3), paper: (w, h) => woodPaper(w, h),
  inset: (w, h) => woodWell(w, h, 'walnut'), insetCream: (w, h) => woodWell(w, h, 'parch'), slot: (w, h) => woodWell(w, h, 'slot'),
  slotBlue: (w, h) => woodWell(w, h, 'slot'), slotTv: (w, h) => woodWell(w, h, 'slot'),
  plaque: (w, h) => woodPlaque(w, h), brass: (w, h) => woodPlaque(w, h, { paint: W.ochre, base: 5 }),
  blueprint: (w, h) => woodCard(w, h, 'sea', 4), tv: (w, h) => woodWell(w, h, 'sea'),
  card: (w, h) => woodWell(w, h, 'slot'), cardSel: (w, h) => woodWell(w, h, 'slot', 'on'),
};
/** a panel / card / well canvas of w x h UI px (the `d` argument is kept for callers; art is 1 texel per UI px) */
export function skin(kind: SkinKind, w: number, h: number, _d = 1): HTMLCanvasElement {
  w = Math.max(4, Math.round(w)); h = Math.max(4, Math.round(h));
  return cached(`${kind}|${w}|${h}`, () => KINDS[kind](w, h));
}

// ------------------------------------------------------------------ buttons
/** label colours per button style: `text` and its shadow (light paint) or emboss (ochre / bare-wood keys) */
interface BtnPal { text: string; textSh: string }
export const BTN: Record<BtnStyle, BtnPal> = {
  wood: { text: '#fbf0d6', textSh: '#1f1119' }, brass: { text: '#2a160c', textSh: '#fbe39a' }, gold: { text: '#2a160c', textSh: '#fbe39a' },
  green: { text: '#fbf6e4', textSh: '#0e1d1a' }, red: { text: '#fff2e4', textSh: '#220b17' }, blue: { text: '#f4fbf6', textSh: '#0a1522' },
  dark: { text: '#f6ead0', textSh: '#120c12' }, stone: { text: '#f3f0e8', textSh: '#0f1118' }, tv: { text: '#f4fbf6', textSh: '#0a1522' },
};
/** the lip (dark side) under a resting button face; a resting face also leaves 1 px of headroom for the hover lift */
export const LIP = 2;
/**
 * where a button's face sits for a state, relative to its box: [top offset, face height] in UI px. Resting faces
 * start 2 px down (1 px headroom + the outline), hover lifts 1 px, down sinks 2 px, on (toggled) sits 1 px down.
 * The face is h - 5 tall.
 */
export function btnFace(state: BtnState, h: number): [number, number] {
  const top = state === 'hover' ? 1 : state === 'down' ? 4 : state === 'on' ? 3 : 2;
  return [top, h - 5];
}
/** a painted wooden tab button canvas */
export function btnSkin(style: BtnStyle, state: BtnState, w: number, h: number, _d = 1): HTMLCanvasElement {
  w = Math.max(6, Math.round(w)); h = Math.max(8, Math.round(h));
  return cached(`btn|${style}|${state}|${w}|${h}`, () => woodButton(style, state, w, h, btnFace(state, h)));
}

// ------------------------------------------------------------------ small widget art
export const KEYCAP_H = 13;
/** a keycap (no label): a birch (or walnut) peg */
export function keycapBody(w: number, h = KEYCAP_H, dark = false, down = false, _d = 1): HTMLCanvasElement {
  return cached(`kc|${w}|${h}|${dark}|${down}`, () => woodKeycap(w, h, dark, down));
}
/** the close peg: a red-painted wooden block with a cream X; `size` wide, size + 3 tall (UI px) */
export function closeArt(size: number, state: 'normal' | 'hover' | 'down' | 'disabled', _d = 1): HTMLCanvasElement {
  const S = Math.max(11, Math.round(size));
  return cached(`close|${S}|${state}`, () => woodClose(S, state));
}
/** a folder tab (open at its foot): an oak tab; on = lit with a painted ochre edge */
export function tabSkin(state: 'on' | 'hover' | 'off', w: number, h: number, _d = 1): HTMLCanvasElement {
  return cached(`tab|${state}|${w}|${h}`, () => woodTab(state, w, h));
}
/** the slider knob: a wooden peg with a brass band (9 x 14 UI px) */
export function knobArt(state: 'normal' | 'hover' | 'down', _d = 1): HTMLCanvasElement {
  return cached(`knob|${state}`, () => woodKnob(state));
}
/** a checkbox: a little oak crate with a parchment floor and a green brush tick */
export function checkArt(on: boolean, hover: boolean, down: boolean, S = 13, _d = 1): HTMLCanvasElement {
  return cached(`chk|${on}|${hover}|${down}|${S}`, () => woodCheck(on, hover, down, S));
}
