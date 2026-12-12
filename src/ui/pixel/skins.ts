// The UI skins (v8i P10): every panel, card, slot and widget is a hand-authored 9-slice pixel sprite of the ONE
// nautical kit (src/ui/px/sprites.ts: driftwood mouldings with brass corner caps, rope-bound sea-glass cards, recessed
// wells, brass-riveted cubbies), at one texel per UI px, behind the names every screen already uses:
//
//   skin('wood', 160, 90)                 panel canvas, 160 x 90 UI px
//   PAD.wood                              content insets [l, t, r, b] (UI px)
//
//   wood / cream          the driftwood panel round night-blue boards
//   stone                 the driftwood panel round sea-glass boards
//   dark                  a slimmer driftwood card (sub-panels, tags)
//   paper / sail / blueprint   a rope-bound sea-glass card with brass rings (tooltips, speech, notes)
//   inset / insetCream / tv    a recessed sea-glass well
//   slot / slotBlue / slotTv / card   an item cubby;  cardSel: the cubby lit in brass
//   plaque / brass        a brass-rimmed plate
// All surfaces are dark, so all words are light FLOATING text (1 px ink outline + 1 px drop shadow).
import { nine, spr, NINE, COL } from '../px/kit';

export type SkinKind = 'wood' | 'stone' | 'blueprint' | 'paper' | 'tv' | 'dark' | 'slot' | 'slotBlue' | 'slotTv' | 'card' | 'cardSel' | 'plaque'
  | 'cream' | 'inset' | 'insetCream' | 'brass' | 'sail';
export type BtnStyle = 'wood' | 'blue' | 'tv' | 'red' | 'green' | 'gold' | 'stone' | 'dark' | 'brass';
export type BtnState = 'normal' | 'hover' | 'down' | 'disabled' | 'on';

/** which 9-slice sprite each kind uses */
export const NINE_OF: Record<SkinKind, string> = {
  wood: 'drift', cream: 'drift', stone: 'driftSea', dark: 'slim',
  paper: 'card', sail: 'card', blueprint: 'card',
  inset: 'well', insetCream: 'well', tv: 'well',
  slot: 'slot', slotBlue: 'slot', slotTv: 'slot', card: 'slot', cardSel: 'slotOn',
  plaque: 'plaque', brass: 'plaque',
};
export const PAD = Object.fromEntries(Object.entries(NINE_OF).map(([k, n]) => [k, NINE[n].pad])) as Record<SkinKind, [number, number, number, number]>;

/** the kit palette for anything drawn next to the skins (kept names; v8i: all text is light on dark surfaces) */
export const KIT = {
  ink: COL.ink, ink2: COL.night,
  teal: [COL.ink, COL.night, COL.board, COL.sea1, COL.sea2, COL.sea3],
  brass: [COL.brass0, COL.brass1, COL.brass2, COL.brass3, COL.brass4],
  cream: [COL.wood3, COL.wood4, COL.bone, COL.cream],
  oil: [COL.ink, COL.night, COL.board, COL.sea1],
  wood: [COL.ink, COL.wood0, COL.wood1, COL.wood2, COL.wood3, COL.wood4, COL.bone],
  water: [COL.ink, COL.sea0, COL.sea1, COL.sea2, COL.sea4],
  sand: [COL.wood3, COL.wood4, COL.bone, COL.cream],
  kelp: [COL.sea0, COL.sea2, COL.sea3, COL.sea4],
  coral: [COL.coral0, COL.coral1, COL.coral1, COL.coral2],
  sea: [COL.sea1, COL.sea2, COL.sea3, COL.sea4],
  /** text on the dark surfaces (the old "ink on parchment" names point at light text too) */
  text: COL.cream, textDim: COL.wood4, textInk: COL.cream, textInkDim: COL.wood4,
  good: COL.sea2, goodLight: COL.sea4, bad: COL.coral1, badLight: COL.coral2, info: COL.sea2, infoLight: COL.sea4, gold: COL.brass3,
} as const;

/** a panel / card / well canvas of w x h UI px */
export function skin(kind: SkinKind, w: number, h: number, _d = 1): HTMLCanvasElement {
  return nine(NINE_OF[kind] ?? 'drift', Math.max(4, Math.round(w)), Math.max(4, Math.round(h)));
}

// ------------------------------------------------------------------ buttons (v8h onward: floating words, no box)
interface BtnPal { text: string; textSh: string }
export const BTN: Record<BtnStyle, BtnPal> = {
  wood: { text: COL.cream, textSh: COL.ink }, brass: { text: COL.brass4, textSh: COL.ink }, gold: { text: COL.brass3, textSh: COL.ink },
  green: { text: COL.sea4, textSh: COL.ink }, red: { text: COL.coral2, textSh: COL.ink }, blue: { text: COL.sea4, textSh: COL.ink },
  dark: { text: COL.wood4, textSh: COL.ink }, stone: { text: COL.cream, textSh: COL.ink }, tv: { text: COL.sea4, textSh: COL.ink },
};
export const LIP = 2;
export function btnFace(state: BtnState, h: number): [number, number] {
  const top = state === 'hover' ? 1 : state === 'down' ? 4 : state === 'on' ? 3 : 2;
  return [top, h - 5];
}
/** a boxed button body (only the touch layer's round keys and old callers want one): a slot cubby */
export function btnSkin(_style: BtnStyle, state: BtnState, w: number, h: number, _d = 1): HTMLCanvasElement {
  return nine(state === 'hover' || state === 'down' || state === 'on' ? 'slotOn' : 'slot', Math.max(7, Math.round(w)), Math.max(7, Math.round(h)));
}

// ------------------------------------------------------------------ small widget art
export const KEYCAP_H = 13;
/** (v8h: keys are floating words; kept for callers) an empty canvas the keycap's size */
export function keycapBody(w: number, h = KEYCAP_H, _dark = false, _down = false, _d = 1): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c;
}
/** the close cross (coral; pale coral when hot) */
export function closeArt(_size: number, state: 'normal' | 'hover' | 'down' | 'disabled', _d = 1): HTMLCanvasElement {
  return spr(state === 'hover' || state === 'down' ? 'crossHot' : 'cross');
}
/** a folder tab body (kept for callers): a slot cubby */
export function tabSkin(state: 'on' | 'hover' | 'off', w: number, h: number, _d = 1): HTMLCanvasElement {
  return nine(state === 'on' ? 'slotOn' : 'slot', w, h);
}
/** the slider knob: a brass capstan */
export function knobArt(state: 'normal' | 'hover' | 'down', _d = 1): HTMLCanvasElement { return spr(state === 'normal' ? 'knob' : 'knobHot'); }
/** a toggle: a brass ring, a lit sea-glass gem in it when on */
export function checkArt(on: boolean, _hover: boolean, _down: boolean, _S = 13, _d = 1): HTMLCanvasElement { return spr(on ? 'ringOn' : 'ringOff'); }
