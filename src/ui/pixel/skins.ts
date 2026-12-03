// The UI skins: ONE luxury pixel-art kit (src/ui/pixel/lux.ts) behind the names every screen already uses. Every
// panel, card, slot, plaque, button, tab, keycap, knob and checkbox is painted at ONE texel per UI px (v8f), so the
// UI canvas blows it up by whole numbers with nearest filtering, on the same pixel grid as the Alagard text:
// polished dark lacquer, gold-leaf rules and cast corner pieces, velvet and ivory parchment insets.
//
//   skin('wood', 160, 90)                 panel canvas, 160 x 90 UI px
//   btnSkin('green', 'hover', 64, 22)     button canvas (normal | hover | down | disabled | on)
//   PAD.wood                              content insets [l, t, r, b] (UI px)
//
// Kinds (old names keep working, all of them lux now):
//   wood / stone / cream    the big lacquer frame with gold corner pieces around teal velvet / navy velvet / parchment
//   dark / sail             a slimmer lacquer card around velvet / parchment (sub-panels, speech bubbles)
//   paper                   an ivory card with a fine gold double rule (tooltips, tags, objectives)
//   inset / insetCream      a recessed velvet / parchment well; slot (+ slotBlue / slotTv): a velvet cubby in gold
//   plaque / brass          an embossed gold-leaf plaque / a plainer gold plate
//   blueprint / card / cardSel / tv   navy velvet cards and wells (cardSel: the lit gold rim)
import { luxFrame, luxCard, luxPaper, luxWell, luxPlaque, luxButton, luxTab, luxClose, luxKeycap, luxKnob, luxCheck } from './lux';

export type SkinKind = 'wood' | 'stone' | 'blueprint' | 'paper' | 'tv' | 'dark' | 'slot' | 'slotBlue' | 'slotTv' | 'card' | 'cardSel' | 'plaque'
  | 'cream' | 'inset' | 'insetCream' | 'brass' | 'sail';
export type BtnStyle = 'wood' | 'blue' | 'tv' | 'red' | 'green' | 'gold' | 'stone' | 'dark' | 'brass';
export type BtnState = 'normal' | 'hover' | 'down' | 'disabled' | 'on';

export const PAD: Record<SkinKind, [number, number, number, number]> = {
  wood: [9, 9, 9, 9], stone: [9, 9, 9, 9], cream: [10, 10, 10, 10], blueprint: [7, 7, 7, 7], paper: [6, 5, 6, 7], tv: [5, 5, 5, 5],
  dark: [6, 6, 6, 6], slot: [2, 2, 2, 2], slotBlue: [2, 2, 2, 2], slotTv: [2, 2, 2, 2], card: [4, 4, 4, 4], cardSel: [4, 4, 4, 4],
  plaque: [6, 4, 6, 5], brass: [6, 4, 6, 5], inset: [4, 4, 4, 4], insetCream: [4, 4, 4, 4], sail: [7, 7, 7, 7],
};

/** the kit palette: use these for anything drawn next to the skins (lacquer, gold leaf, ivory, velvet, accents) */
export const KIT = {
  ink: '#140806', ink2: '#1c0e0a',
  teal: ['#061620', '#0d2935', '#17414e', '#245a66', '#3a7a84', '#6aa8a8'],
  brass: ['#5a3608', '#8f6019', '#d6a94f', '#f3d98e', '#fff0b8'],
  cream: ['#c9a874', '#dcc493', '#f2e5c3', '#fcf5df'],
  oil: ['#080d22', '#111a3a', '#1c2a58', '#2e4078'],
  wood: ['#0e0504', '#1a0a07', '#26110b', '#341710', '#442015', '#5a2c1b', '#7a4128'],
  water: ['#061620', '#0d2935', '#17414e', '#3a7a84', '#9cd8d0'],
  sand: ['#a8875a', '#c9a874', '#dcc493', '#f2e5c3'],
  kelp: ['#0f4a24', '#2f8c4c', '#5ab86a', '#a6e09a'],
  coral: ['#5a1016', '#a8303a', '#d04a4a', '#f29a8a'],
  sea: ['#132f66', '#2a58a8', '#3470c0', '#9cc4f0'],
  /** text on velvet / lacquer and on parchment */
  text: '#fbf1d6', textDim: '#a8c4bc', textInk: '#2a1608', textInkDim: '#6e4a2c',
  good: '#2f8c4c', goodLight: '#8ee08a', bad: '#d04a4a', badLight: '#ff8a76', info: '#3470c0', infoLight: '#9cc4f0', gold: '#f3d98e',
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
  wood: (w, h) => luxFrame(w, h, 1, { inset: 'velvet', pad: [8, 8, 8, 8] }),
  stone: (w, h) => luxFrame(w, h, 1, { inset: 'velvet', tone: 'navy', pad: [8, 8, 8, 8] }),
  cream: (w, h) => luxFrame(w, h, 1, { inset: 'parch', pad: [8, 8, 8, 8] }),
  dark: (w, h) => luxCard(w, h, 1, 'velvet'), sail: (w, h) => luxCard(w, h, 1, 'parch', 3), paper: (w, h) => luxPaper(w, h, 1),
  inset: (w, h) => luxWell(w, h, 1, 'velvet'), insetCream: (w, h) => luxWell(w, h, 1, 'parch'), slot: (w, h) => luxWell(w, h, 1, 'slot'),
  slotBlue: (w, h) => luxWell(w, h, 1, 'slot', 'navy'), slotTv: (w, h) => luxWell(w, h, 1, 'slot', 'navy'),
  plaque: (w, h) => luxPlaque(w, h, 1), brass: (w, h) => luxPlaque(w, h, 1, true),
  blueprint: (w, h) => luxCard(w, h, 1, 'velvet', 4, 'navy'), tv: (w, h) => luxWell(w, h, 1, 'velvet', 'navy'),
  card: (w, h) => luxWell(w, h, 1, 'slot', 'navy'), cardSel: (w, h) => luxWell(w, h, 1, 'slot', 'navy', 'on'),
};
/** a panel / card / well canvas of w x h UI px (the `d` argument is kept for callers; art is 1 texel per UI px) */
export function skin(kind: SkinKind, w: number, h: number, _d = 1): HTMLCanvasElement {
  w = Math.max(4, Math.round(w)); h = Math.max(4, Math.round(h));
  return cached(`${kind}|${w}|${h}`, () => KINDS[kind](w, h));
}

// ------------------------------------------------------------------ buttons
/** label colours per button style: `text` and its shadow (light lacquer keys) or emboss (gold keys) */
interface BtnPal { text: string; textSh: string }
export const BTN: Record<BtnStyle, BtnPal> = {
  wood: { text: '#fff4dc', textSh: '#1a0806' }, brass: { text: '#2a1606', textSh: '#f8dc8a' }, gold: { text: '#2a1606', textSh: '#fff6d6' },
  green: { text: '#ffffff', textSh: '#0a2a14' }, red: { text: '#ffffff', textSh: '#3a0810' }, blue: { text: '#ffffff', textSh: '#0c1c40' },
  dark: { text: '#f3e7c9', textSh: '#06141a' }, stone: { text: '#f3f0e8', textSh: '#14181e' }, tv: { text: '#ffffff', textSh: '#040c38' },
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
/** a lacquered (or gold-leaf) button canvas */
export function btnSkin(style: BtnStyle, state: BtnState, w: number, h: number, _d = 1): HTMLCanvasElement {
  w = Math.max(6, Math.round(w)); h = Math.max(8, Math.round(h));
  return cached(`btn|${style}|${state}|${w}|${h}`, () => luxButton(style, state, w, h, 1, btnFace(state, h)));
}

// ------------------------------------------------------------------ small widget art
export const KEYCAP_H = 13;
/** a keycap (no label): an ivory (or ebony) key with a soft dish and a fine gold edge */
export function keycapBody(w: number, h = KEYCAP_H, dark = false, down = false, _d = 1): HTMLCanvasElement {
  return cached(`kc|${w}|${h}|${dark}|${down}`, () => luxKeycap(w, h, dark, down, 1));
}
/** the close key: a garnet lacquer key in a gold bezel with an ivory X; `size` wide, size + 3 tall (UI px) */
export function closeArt(size: number, state: 'normal' | 'hover' | 'down' | 'disabled', _d = 1): HTMLCanvasElement {
  const S = Math.max(11, Math.round(size));
  return cached(`close|${S}|${state}`, () => luxClose(S, state, 1));
}
/** a folder tab (open at its foot): lacquer in a gold rim; on = lit */
export function tabSkin(state: 'on' | 'hover' | 'off', w: number, h: number, _d = 1): HTMLCanvasElement {
  return cached(`tab|${state}|${w}|${h}`, () => luxTab(state, w, h, 1));
}
/** the slider knob: a polished gold lozenge with grip lines (9 x 14 UI px) */
export function knobArt(state: 'normal' | 'hover' | 'down', _d = 1): HTMLCanvasElement {
  return cached(`knob|${state}`, () => luxKnob(state, 1));
}
/** a checkbox: a recessed ivory box in a gold rim with an emerald tick */
export function checkArt(on: boolean, hover: boolean, down: boolean, S = 13, _d = 1): HTMLCanvasElement {
  return cached(`chk|${on}|${hover}|${down}|${S}`, () => luxCheck(on, hover, down, S, 1));
}
