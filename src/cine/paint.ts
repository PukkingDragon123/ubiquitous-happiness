// v8g C10 the CLOTH BANNER's hand-painted face: a dyed cloth (uneven dye, brush strokes, a fine weave), a stitched trim,
// a darker sleeve at the top where it wraps the pole, a cut bottom edge (swallowtail, points, or torn), painted emblems
// either side of the name, the name in big Alagard (inked outline, a drop shadow, a two-tone fill), the subtitle under
// it between two flourishes, then grime along the edges. Everything outside the cloth's shape is transparent (the
// shader cuts it), and the shape itself carries a painted ink line.
//
//   const cv = paintBanner(1024, 480, 'reef', 'SUNLIT REEF', 'STAGE 1 OF 3 - OUTSIDE YOUR FRONT DOOR')
export type BannerStyleId = 'reef' | 'kelp' | 'graveyard' | 'arctic' | 'abyss' | 'beach' | 'boss' | 'hadal';
type Emblem = 'shell' | 'frond' | 'anchor' | 'flake' | 'lure' | 'sun' | 'skull' | 'vent';
type Edge = 'swallow' | 'points' | 'torn';
export interface BannerStyle {
  cloth: string; cloth2: string; trim: string; ink: string;
  text: [string, string]; outline: string; sub: string; emblem: Emblem; edge: Edge;
  /** the back of the cloth (the dye seen through) */
  back: string;
}
export const BANNER_STYLES: Record<BannerStyleId, BannerStyle> = {
  reef: { cloth: '#a8362f', cloth2: '#d86448', trim: '#f2dca2', ink: '#2a0e0c', text: ['#fff6dc', '#ffcf72'], outline: '#3a1210', sub: '#ffe9c0', emblem: 'shell', edge: 'swallow', back: '#7a2a24' },
  kelp: { cloth: '#2a5230', cloth2: '#4f7f3c', trim: '#dcb458', ink: '#0e1a0c', text: ['#f6f2cc', '#e2c25e'], outline: '#12220e', sub: '#e8e2b0', emblem: 'frond', edge: 'points', back: '#22402a' },
  graveyard: { cloth: '#382830', cloth2: '#5e3c3a', trim: '#cdb88c', ink: '#0e080a', text: ['#f0e4c2', '#cfa86a'], outline: '#100808', sub: '#dccfae', emblem: 'anchor', edge: 'torn', back: '#2a1e24' },
  arctic: { cloth: '#2a5274', cloth2: '#4f86aa', trim: '#eef7ff', ink: '#0a1a2a', text: ['#ffffff', '#c2e8ff'], outline: '#0c2034', sub: '#dff2ff', emblem: 'flake', edge: 'points', back: '#22445e' },
  abyss: { cloth: '#1a1534', cloth2: '#30285a', trim: '#5adfe6', ink: '#04030a', text: ['#eafcff', '#80f0ff'], outline: '#04030c', sub: '#a8eef4', emblem: 'lure', edge: 'swallow', back: '#141028' },
  hadal: { cloth: '#2a1424', cloth2: '#4c2238', trim: '#ff9a5a', ink: '#080306', text: ['#fff0e0', '#ffb070'], outline: '#0c0408', sub: '#ffd8b8', emblem: 'vent', edge: 'torn', back: '#20101c' },
  beach: { cloth: '#d99a2e', cloth2: '#f2c45a', trim: '#2b8c98', ink: '#3a1c08', text: ['#fffaf0', '#fff0b0'], outline: '#5a2a0e', sub: '#fff4d8', emblem: 'sun', edge: 'swallow', back: '#a8741e' },
  boss: { cloth: '#46101a', cloth2: '#741c26', trim: '#e2b250', ink: '#120306', text: ['#fff2cc', '#f2b440'], outline: '#1a0406', sub: '#f4ddb0', emblem: 'skull', edge: 'torn', back: '#320c12' },
};

function hash(n: number) { n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967295; }
function rnd(seed: number) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

/** the cloth's outline (canvas px), inset so the ink line shows all round */
function shapePath(c: CanvasRenderingContext2D, W: number, H: number, edge: Edge, r: () => number) {
  const m = 6, x0 = m, x1 = W - m, y0 = m, y1 = H - m;
  c.beginPath();
  c.moveTo(x0, y0); c.lineTo(x1, y0);
  if (edge === 'swallow') {
    c.lineTo(x1, y1); c.lineTo(W / 2, y1 - H * 0.2); c.lineTo(x0, y1);
  } else if (edge === 'points') {
    const n = 5, tooth = H * 0.12;
    c.lineTo(x1, y1 - tooth);
    for (let i = n; i >= 0; i--) {
      const x = x0 + ((x1 - x0) * i) / n;
      if (i < n) c.lineTo(x + (x1 - x0) / n / 2, y1);
      c.lineTo(x, y1 - tooth);
    }
  } else {
    // torn: a ragged hem, a few deep rips
    c.lineTo(x1, y1 - H * 0.04);
    const n = 34;
    for (let i = n; i >= 0; i--) {
      const x = x0 + ((x1 - x0) * i) / n;
      const rip = r() < 0.12 ? H * (0.08 + r() * 0.1) : 0;
      c.lineTo(x, y1 - H * 0.02 - r() * H * 0.05 - rip);
    }
  }
  c.closePath();
}

function emblem(c: CanvasRenderingContext2D, kind: Emblem, cx: number, cy: number, s: number, st: BannerStyle, flip: boolean) {
  c.save();
  c.translate(cx, cy);
  if (flip) c.scale(-1, 1);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const fill = st.trim, ink = st.ink;
  const outlined = (path: () => void, col = fill) => {
    path(); c.lineWidth = s * 0.16; c.strokeStyle = ink; c.stroke();
    path(); c.fillStyle = col; c.fill();
  };
  switch (kind) {
    case 'shell': {
      const fan = () => { c.beginPath(); c.moveTo(0, s * 0.62); for (let i = 0; i <= 8; i++) { const a = Math.PI * (1.08 + (i / 8) * 0.84); const rr = s * (0.82 + (i % 2) * 0.08); c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr + s * 0.3); } c.closePath(); };
      outlined(fan);
      c.strokeStyle = ink; c.lineWidth = s * 0.06; c.globalAlpha = 0.55;
      for (let i = 1; i < 8; i++) { const a = Math.PI * (1.08 + (i / 8) * 0.84); c.beginPath(); c.moveTo(0, s * 0.58); c.lineTo(Math.cos(a) * s * 0.76, Math.sin(a) * s * 0.76 + s * 0.3); c.stroke(); }
      c.globalAlpha = 1;
      outlined(() => { c.beginPath(); c.moveTo(-s * 0.26, s * 0.62); c.lineTo(s * 0.26, s * 0.62); c.lineTo(s * 0.14, s * 0.4); c.lineTo(-s * 0.14, s * 0.4); c.closePath(); });
      break;
    }
    case 'frond': {
      const leaf = () => { c.beginPath(); c.moveTo(0, s * 0.8); c.bezierCurveTo(-s * 0.6, s * 0.3, -s * 0.2, -s * 0.4, s * 0.1, -s * 0.85); c.bezierCurveTo(s * 0.5, -s * 0.3, s * 0.3, s * 0.3, 0, s * 0.8); c.closePath(); };
      outlined(leaf);
      c.strokeStyle = ink; c.lineWidth = s * 0.07; c.globalAlpha = 0.6;
      c.beginPath(); c.moveTo(0, s * 0.78); c.quadraticCurveTo(-s * 0.1, 0, s * 0.08, -s * 0.78); c.stroke();
      for (let i = 0; i < 4; i++) { const y = s * (0.5 - i * 0.32); c.beginPath(); c.moveTo(-s * 0.04, y); c.lineTo(-s * 0.3, y - s * 0.16); c.moveTo(s * 0.0, y - 0.05 * s); c.lineTo(s * 0.24, y - s * 0.2); c.stroke(); }
      c.globalAlpha = 1;
      outlined(() => { c.beginPath(); c.arc(-s * 0.42, s * 0.62, s * 0.14, 0, Math.PI * 2); });
      break;
    }
    case 'anchor': {
      c.lineWidth = s * 0.3; c.strokeStyle = ink;
      const shape = () => { c.beginPath(); c.moveTo(0, -s * 0.55); c.lineTo(0, s * 0.72); c.moveTo(-s * 0.38, -s * 0.3); c.lineTo(s * 0.38, -s * 0.3); c.moveTo(-s * 0.68, s * 0.22); c.quadraticCurveTo(-s * 0.55, s * 0.8, 0, s * 0.74); c.quadraticCurveTo(s * 0.55, s * 0.8, s * 0.68, s * 0.22); };
      shape(); c.stroke();
      c.beginPath(); c.arc(0, -s * 0.72, s * 0.17, 0, Math.PI * 2); c.stroke();
      c.lineWidth = s * 0.15; c.strokeStyle = fill; shape(); c.stroke();
      c.beginPath(); c.arc(0, -s * 0.72, s * 0.17, 0, Math.PI * 2); c.stroke();
      outlined(() => { c.beginPath(); c.moveTo(-s * 0.68, s * 0.22); c.lineTo(-s * 0.84, s * 0.34); c.lineTo(-s * 0.62, s * 0.4); c.closePath(); c.moveTo(s * 0.68, s * 0.22); c.lineTo(s * 0.84, s * 0.34); c.lineTo(s * 0.62, s * 0.4); c.closePath(); });
      break;
    }
    case 'flake': {
      const arms = (w: number, col: string) => {
        c.strokeStyle = col; c.lineWidth = w;
        for (let i = 0; i < 6; i++) {
          c.save(); c.rotate((i / 6) * Math.PI * 2);
          c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -s * 0.8);
          c.moveTo(0, -s * 0.42); c.lineTo(-s * 0.2, -s * 0.6); c.moveTo(0, -s * 0.42); c.lineTo(s * 0.2, -s * 0.6);
          c.moveTo(0, -s * 0.2); c.lineTo(-s * 0.13, -s * 0.3); c.moveTo(0, -s * 0.2); c.lineTo(s * 0.13, -s * 0.3);
          c.stroke(); c.restore();
        }
      };
      arms(s * 0.26, ink); arms(s * 0.12, fill);
      break;
    }
    case 'lure': {
      c.strokeStyle = ink; c.lineWidth = s * 0.22;
      const stalk = () => { c.beginPath(); c.moveTo(-s * 0.2, s * 0.85); c.bezierCurveTo(-s * 0.4, 0, s * 0.5, -s * 0.5, s * 0.1, -s * 0.22); };
      stalk(); c.stroke(); c.strokeStyle = fill; c.lineWidth = s * 0.09; stalk(); c.stroke();
      const g = c.createRadialGradient(s * 0.06, -s * 0.24, 1, s * 0.06, -s * 0.24, s * 0.7);
      g.addColorStop(0, 'rgba(160,255,255,0.75)'); g.addColorStop(1, 'rgba(90,224,232,0)');
      c.fillStyle = g; c.beginPath(); c.arc(s * 0.06, -s * 0.24, s * 0.7, 0, Math.PI * 2); c.fill();
      outlined(() => { c.beginPath(); c.arc(s * 0.06, -s * 0.24, s * 0.24, 0, Math.PI * 2); }, '#e8ffff');
      break;
    }
    case 'vent': {
      outlined(() => { c.beginPath(); c.moveTo(-s * 0.5, s * 0.8); c.lineTo(-s * 0.2, -s * 0.1); c.lineTo(s * 0.2, -s * 0.1); c.lineTo(s * 0.5, s * 0.8); c.closePath(); });
      c.fillStyle = st.trim; c.globalAlpha = 0.85;
      for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(Math.sin(i * 2) * s * 0.12, -s * (0.3 + i * 0.18), s * (0.16 - i * 0.025), 0, Math.PI * 2); c.fill(); }
      c.globalAlpha = 1;
      break;
    }
    case 'sun': {
      c.fillStyle = ink;
      for (let i = 0; i < 12; i++) { c.save(); c.rotate((i / 12) * Math.PI * 2); c.beginPath(); c.moveTo(-s * 0.13, -s * 0.48); c.quadraticCurveTo(s * 0.1, -s * 0.7, 0, -s * 0.92); c.quadraticCurveTo(s * 0.2, -s * 0.66, s * 0.13, -s * 0.48); c.closePath(); c.lineWidth = s * 0.12; c.strokeStyle = ink; c.stroke(); c.fillStyle = fill; c.fill(); c.restore(); }
      outlined(() => { c.beginPath(); c.arc(0, 0, s * 0.46, 0, Math.PI * 2); }, '#ffe9a0');
      c.fillStyle = ink; c.globalAlpha = 0.7;
      c.beginPath(); c.arc(-s * 0.15, -s * 0.06, s * 0.05, 0, Math.PI * 2); c.arc(s * 0.15, -s * 0.06, s * 0.05, 0, Math.PI * 2); c.fill();
      c.lineWidth = s * 0.05; c.strokeStyle = ink; c.beginPath(); c.arc(0, s * 0.04, s * 0.18, 0.3, Math.PI - 0.3); c.stroke();
      c.globalAlpha = 1;
      break;
    }
    case 'skull': {
      outlined(() => { c.beginPath(); c.moveTo(-s * 0.52, s * 0.05); c.bezierCurveTo(-s * 0.6, -s * 0.8, s * 0.6, -s * 0.8, s * 0.52, s * 0.05); c.lineTo(s * 0.34, s * 0.3); c.lineTo(s * 0.3, s * 0.62); c.lineTo(-s * 0.3, s * 0.62); c.lineTo(-s * 0.34, s * 0.3); c.closePath(); }, '#f0e6cc');
      c.fillStyle = ink;
      c.beginPath(); c.ellipse(-s * 0.21, -s * 0.1, s * 0.15, s * 0.17, 0.2, 0, Math.PI * 2); c.ellipse(s * 0.21, -s * 0.1, s * 0.15, s * 0.17, -0.2, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(0, s * 0.1); c.lineTo(-s * 0.07, s * 0.24); c.lineTo(s * 0.07, s * 0.24); c.closePath(); c.fill();
      c.lineWidth = s * 0.05; c.strokeStyle = ink;
      for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * s * 0.1, s * 0.42); c.lineTo(i * s * 0.1, s * 0.6); c.stroke(); }
      // crossed bones behind? a little crown of seaweed: two fronds
      break;
    }
  }
  c.restore();
}

/** Alagard at an integer multiple of 16 px, inked, shadowed and two-tone filled; returns the width drawn */
function bigWord(c: CanvasRenderingContext2D, text: string, cx: number, y: number, k: number, st: BannerStyle, track = 0) {
  const px = 16 * k;
  c.font = `${px}px Alagard`;
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  const chars = [...text];
  const ws = chars.map((ch) => c.measureText(ch).width);
  const total = ws.reduce((a, b) => a + b, 0) + track * (chars.length - 1);
  const draw = (dx: number, dy: number, fill: string | CanvasGradient) => {
    c.fillStyle = fill;
    let x = Math.round(cx - total / 2);
    chars.forEach((ch, i) => { c.fillText(ch, x + dx, y + dy); x += ws[i] + track; });
  };
  const o = Math.max(2, Math.round(k * 0.9));
  // a soft painted drop shadow, then the ink line all round, then the fill
  c.globalAlpha = 0.35; draw(o * 1.5, o * 2.5, st.ink); c.globalAlpha = 1;
  for (let a = 0; a < 16; a++) { const an = (a / 16) * Math.PI * 2; draw(Math.round(Math.cos(an) * o), Math.round(Math.sin(an) * o), st.outline); }
  const cap = px * 0.69;
  const g = c.createLinearGradient(0, y - cap, 0, y);
  g.addColorStop(0, st.text[0]); g.addColorStop(0.55, st.text[0]); g.addColorStop(0.56, st.text[1]); g.addColorStop(1, st.text[1]);
  draw(0, 0, g);
  return total;
}

export function paintBanner(W: number, H: number, styleId: BannerStyleId, name: string, sub: string, seed = 1, extra?: { skulls?: number }): HTMLCanvasElement {
  const st = BANNER_STYLES[styleId];
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!;
  const r = rnd(seed * 7919 + name.length * 31);
  c.imageSmoothingEnabled = false;
  // ---- the cloth, clipped to its cut shape
  c.save();
  shapePath(c, W, H, st.edge, rnd(seed));
  c.clip();
  const g = c.createLinearGradient(0, 0, W * 0.6, H);
  g.addColorStop(0, st.cloth2); g.addColorStop(0.55, st.cloth); g.addColorStop(1, st.cloth);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // stripes on the beach banner (a deck-chair awning)
  if (styleId === 'beach') {
    c.globalAlpha = 0.22; c.fillStyle = '#fff6e0';
    for (let x = 0; x < W; x += 96) c.fillRect(x + 20, 0, 40, H);
    c.globalAlpha = 1;
  }
  // uneven dye: big soft blotches, lighter and darker
  for (let i = 0; i < 46; i++) {
    const x = r() * W, y = r() * H, rr = 40 + r() * 160;
    const gg = c.createRadialGradient(x, y, 0, x, y, rr);
    const light = r() < 0.5;
    gg.addColorStop(0, light ? 'rgba(255,240,210,0.07)' : 'rgba(10,4,8,0.08)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gg; c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  // brush strokes along the weave
  c.lineCap = 'round';
  for (let i = 0; i < 220; i++) {
    const x = r() * W, y = r() * H, len = 20 + r() * 90;
    c.strokeStyle = r() < 0.5 ? 'rgba(255,236,200,0.05)' : 'rgba(0,0,0,0.06)';
    c.lineWidth = 2 + r() * 6;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + len / 2, y + (r() - 0.5) * 8, x + len, y + (r() - 0.5) * 6); c.stroke();
  }
  // the weave: fine threads both ways
  c.globalAlpha = 0.06; c.fillStyle = '#000';
  for (let y = 0; y < H; y += 3) c.fillRect(0, y, W, 1);
  c.globalAlpha = 0.04;
  for (let x = 0; x < W; x += 3) c.fillRect(x, 0, 1, H);
  c.globalAlpha = 1;
  // the sleeve round the pole: a darker band, its stitched hem
  const sl = Math.round(H * 0.085);
  const sg = c.createLinearGradient(0, 0, 0, sl);
  sg.addColorStop(0, 'rgba(0,0,0,0.45)'); sg.addColorStop(0.7, 'rgba(0,0,0,0.22)'); sg.addColorStop(1, 'rgba(0,0,0,0.32)');
  c.fillStyle = sg; c.fillRect(0, 0, W, sl);
  c.strokeStyle = st.trim; c.globalAlpha = 0.7; c.lineWidth = 2; c.setLineDash([10, 8]);
  c.beginPath(); c.moveTo(14, sl - 6); c.lineTo(W - 14, sl - 6); c.stroke();
  c.setLineDash([]); c.globalAlpha = 1;
  // the trim: a band inset from the edge (the shape stroked inward), inked either side, stitched
  c.save();
  c.lineJoin = 'round';
  const inset = (w: number, col: string, a = 1, dash: number[] = []) => {
    c.save(); c.translate(W / 2, (H + sl) / 2); c.scale(1 - 64 / W, 1 - (64 + sl) / H); c.translate(-W / 2, -(H) / 2);
    shapePath(c, W, H, st.edge === 'torn' ? 'swallow' : st.edge, rnd(seed));
    c.restore();
    c.globalAlpha = a; c.lineWidth = w; c.strokeStyle = col; c.setLineDash(dash); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
  };
  inset(16, st.ink, 0.9); inset(10, st.trim); inset(2, st.ink, 0.45, [7, 7]);
  c.restore();
  // edge grime: a dark wash all round inside the shape
  c.save();
  shapePath(c, W, H, st.edge, rnd(seed));
  c.lineWidth = 40; c.strokeStyle = 'rgba(8,2,4,0.22)'; c.stroke();
  c.lineWidth = 14; c.strokeStyle = 'rgba(8,2,4,0.25)'; c.stroke();
  c.restore();
  // stains and wear
  for (let i = 0; i < 10; i++) {
    const x = r() * W, y = sl + r() * (H - sl), rr = 6 + r() * 26;
    c.fillStyle = `rgba(${r() < 0.5 ? '30,16,8' : '255,240,210'},${0.05 + r() * 0.06})`;
    c.beginPath(); c.ellipse(x, y, rr, rr * (0.5 + r() * 0.5), r() * 3, 0, Math.PI * 2); c.fill();
  }
  // ---- the words and the emblems
  const name2 = name.toUpperCase();
  const fitW = W * 0.68;
  let k = 6;
  c.font = `${16 * k}px Alagard`;
  while (k > 2 && c.measureText(name2).width + name2.length * 2 > fitW) { k--; c.font = `${16 * k}px Alagard`; }
  const nameY = Math.round(sl + (H - sl) * (sub ? 0.5 : 0.6));
  const wName = bigWord(c, name2, W / 2, nameY, k, st, Math.round(k * 0.6));
  const es = Math.min(H * 0.16, 16 * k * 0.55);
  const ex = Math.min(W / 2 - 56 - es * 0.6, wName / 2 + es + 18);
  emblem(c, st.emblem, W / 2 - ex, nameY - 16 * k * 0.36, es, st, false);
  emblem(c, st.emblem, W / 2 + ex, nameY - 16 * k * 0.36, es, st, true);
  if (sub) {
    const s2 = sub.toUpperCase();
    let ks = 2;
    c.font = `${16 * ks}px Alagard`;
    if (c.measureText(s2).width > W * 0.78) ks = 1;
    c.font = `${16 * ks}px Alagard`;
    const sw = c.measureText(s2).width;
    const sy = Math.round(nameY + 16 * k * 0.28 + 16 * ks + 8);
    // ink outline, then the pale paint
    c.textAlign = 'center';
    c.fillStyle = st.outline;
    for (let a = 0; a < 8; a++) { const an = (a / 8) * Math.PI * 2; c.fillText(s2, W / 2 + Math.round(Math.cos(an) * 2 * ks), sy + Math.round(Math.sin(an) * 2 * ks)); }
    c.fillStyle = st.sub; c.fillText(s2, W / 2, sy);
    // flourishes: a painted line with a diamond, either side
    const fy = sy - 16 * ks * 0.35;
    for (const side of [-1, 1]) {
      const x0 = W / 2 + side * (sw / 2 + 16), x1 = W / 2 + side * Math.min(W * 0.4, sw / 2 + 120);
      c.strokeStyle = st.ink; c.lineWidth = 6; c.beginPath(); c.moveTo(x0, fy); c.lineTo(x1, fy); c.stroke();
      c.strokeStyle = st.trim; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x0, fy); c.lineTo(x1, fy); c.stroke();
      c.save(); c.translate(x1, fy); c.rotate(Math.PI / 4); c.fillStyle = st.ink; c.fillRect(-7, -7, 14, 14); c.fillStyle = st.trim; c.fillRect(-4, -4, 8, 8); c.restore();
    }
    // danger: little skulls under a boss's title
    const n = extra?.skulls ?? 0;
    for (let i = 0; i < n; i++) emblem(c, 'skull', W / 2 + (i - (n - 1) / 2) * 34, sy + 28, 12, st, false);
  }
  c.restore();
  // ---- the ink line round the cut shape, and frayed threads off the bottom
  c.save();
  shapePath(c, W, H, st.edge, rnd(seed));
  c.lineJoin = 'round'; c.lineWidth = 6; c.strokeStyle = st.ink; c.stroke();
  c.restore();
  void hash;
  return cv;
}
