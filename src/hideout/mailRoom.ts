// v8g C10 THE MAIL's backdrop: a composed pixel-art room behind the first-person letter (instead of the hideout
// showing faintly through a dark wash). Painted pixel by pixel at one canvas px per UI px from a small hand-picked
// palette, every surface lit by a quantised light level (ordered dither between the steps):
//   the back wall    dark sea-green planks, nail heads, grain
//   a porthole       a brass ring with rivets, the night sea through it (a light shaft, a fish going by)
//   a shelf          bottles, a jar with a glow-shrimp, a shell; a hanging net in the corner
//   the oil lamp     hanging over the desk: its warm pool lights the middle where the letter is held
//   the desk         warm planks under the fins, an ink pot and quill, a stack of old letters, a candle stub
//   the vignette     everything falls away to near-black at the edges
//   mailRoom(W, H) -> canvas (cached per size);  mailGlow(W, H) -> the lamp's flicker layer (drawn over it, alpha varies)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);
type Ramp = [string, string, string, string];
const P: Record<string, Ramp> = {
  wall: ['#060c0e', '#0e1a1e', '#18292c', '#26403e'],
  wallLine: ['#030607', '#070e10', '#0c1719', '#142624'],
  desk: ['#140a06', '#2e180e', '#55301a', '#8a5430'],
  deskLine: ['#0a0503', '#1a0d07', '#341c0e', '#5a341c'],
  brass: ['#2a1a08', '#5a3a14', '#a8782c', '#f0cc70'],
  sea: ['#020812', '#06142a', '#0c2c4a', '#2a6a88'],
  glass: ['#0a1820', '#18384a', '#3a6a80', '#9ad0e0'],
  paper: ['#3a3024', '#7a6a50', '#c8b48c', '#f0e2c0'],
  ink: ['#020203', '#06080c', '#10141c', '#1c2430'],
  red: ['#2a0808', '#5a1414', '#9a2a1e', '#d8503a'],
  green: ['#061408', '#0e2a14', '#1e5028', '#3a8a40'],
};
const hex = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const RAMP = Object.fromEntries(Object.entries(P).map(([k, r]) => [k, r.map(hex)])) as Record<string, number[][]>;

const cache = new Map<string, HTMLCanvasElement>();
export function mailRoom(W: number, H: number): HTMLCanvasElement {
  W = Math.max(64, Math.round(W)); H = Math.max(64, Math.round(H));
  const key = `${W}x${H}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!;
  const img = c.createImageData(W, H), d = img.data;
  const mat = new Array<string>(W * H);
  const extra = new Float32Array(W * H);
  const deskY = Math.round(H * 0.62);
  // ---- materials
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (y >= deskY) {
      // the desk: planks receding to the wall (lines converge), a lighter front edge
      const dy = (y - deskY) / (H - deskY);
      const lane = (x - W / 2) / (0.6 + dy * 1.4);
      const seam = Math.abs(((lane / 26) % 1 + 1) % 1 - 0.5) > 0.47;
      const grain = Math.sin(lane * 0.35 + Math.sin(y * 0.6) * 1.5) > 0.86;
      mat[i] = y === deskY || y === deskY + 1 ? 'deskLine' : seam || grain ? 'deskLine' : 'desk';
      if (y === deskY + 2) extra[i] = 0.6;
    } else {
      const seam = x % 22 === 0;
      const grain = Math.sin(y * 0.21 + Math.floor(x / 22) * 5.1) > 0.94 && x % 22 > 3;
      mat[i] = seam || grain ? 'wallLine' : 'wall';
      if (x % 22 === 11 && (y % 40 === 8 || y % 40 === 9)) mat[i] = 'brass';
    }
  }
  // ---- the porthole, upper left
  const pr = Math.round(H * 0.15), pcx = Math.round(W * 0.17), pcy = Math.round(H * 0.3);
  for (let y = pcy - pr - 4; y <= pcy + pr + 4; y++) for (let x = pcx - pr - 4; x <= pcx + pr + 4; x++) {
    if (x < 0 || y < 0 || x >= W || y >= deskY) continue;
    const r = Math.hypot(x - pcx, y - pcy), i = y * W + x;
    if (r <= pr) {
      mat[i] = 'sea';
      // a light shaft slanting down through the glass, and a fish going by
      const sh = (x - pcx) - (y - pcy) * 0.45;
      if (sh > -5 && sh < 3) extra[i] = 1.2 - (y - pcy + pr) / (pr * 2);
      const fx = pcx - pr * 0.3, fy = pcy + pr * 0.35;
      if (Math.abs(y - fy) < 2 && x > fx - 5 && x < fx + 3 || (Math.abs(y - fy) < 3.5 && Math.abs(x - (fx + 4)) < 1)) mat[i] = 'ink';
      if (r > pr - 2 && Math.atan2(y - pcy, x - pcx) < -1.6 && Math.atan2(y - pcy, x - pcx) > -2.6) mat[i] = 'glass';
    } else if (r <= pr + 4) {
      mat[i] = 'brass';
      const a = Math.atan2(y - pcy, x - pcx);
      extra[i] = -Math.sin(a + 0.8) * 0.9;
      if (Math.abs(r - (pr + 2)) < 0.8 && Math.abs(((a / (Math.PI * 2)) * 12) % 1 - 0.5) < 0.09) mat[i] = 'ink';
    }
  }
  // ---- a shelf, upper right, with bottles, a glowing jar and a shell
  const sy = Math.round(H * 0.36), sx0 = Math.round(W * 0.72), sx1 = Math.min(W - 6, Math.round(W * 0.96));
  for (let x = sx0; x <= sx1; x++) for (let k = 0; k < 4; k++) mat[(sy + k) * W + x] = k === 0 ? 'desk' : k === 3 ? 'deskLine' : 'desk';
  const bottle = (bx: number, h: number, w: number, m: string) => {
    for (let y = sy - h; y < sy; y++) for (let x = bx - w; x <= bx + w; x++) {
      const neck = y < sy - h + Math.round(h * 0.35);
      if (neck && Math.abs(x - bx) > Math.max(1, Math.round(w / 3))) continue;
      const i = y * W + x; mat[i] = m; extra[i] = x === bx - w + 1 ? 0.9 : x === bx + w ? -0.6 : 0;
    }
  };
  bottle(sx0 + 8, 18, 3, 'green'); bottle(sx0 + 18, 13, 4, 'glass'); bottle(sx0 + 30, 22, 3, 'red');
  bottle(sx0 + 42, 12, 5, 'glass');
  for (let y = sy - 10; y < sy; y++) for (let x = sx0 + 37; x <= sx0 + 47; x++) if ((x + y) % 5 === 0) extra[y * W + x] = 1.4;
  // a hanging net in the top right corner: a diagonal mesh
  for (let y = 0; y < H * 0.24; y++) for (let x = Math.round(W * 0.84); x < W; x++) {
    const u = x - W * 0.84, v = y;
    if (u * 0.6 + v > W * 0.16 + H * 0.05) continue;
    if (((u + v) % 7 < 0.9) || ((u - v + 700) % 7 < 0.9)) mat[y * W + x] = 'paper';
  }
  // ---- the hanging lamp over the desk (top centre): a chain, a brass cap, a glowing glass, a brass foot
  const lx = Math.round(W / 2), ly = Math.round(H * 0.12);
  for (let y = 0; y < ly; y++) if (y % 3 !== 2) mat[y * W + lx] = 'brass';
  for (let y = ly; y < ly + 18; y++) for (let x = lx - 8; x <= lx + 8; x++) {
    const k = y - ly, hw = k < 4 ? 3 + k : k < 14 ? 6 - Math.abs(k - 9) * 0.25 : 4;
    if (Math.abs(x - lx) > hw) continue;
    const i = y * W + x;
    mat[i] = k < 4 || k >= 14 ? 'brass' : 'paper';
    extra[i] = k >= 4 && k < 14 ? 2.5 : 0;
  }
  // ---- desk things: an ink pot and quill (left), a stack of letters (right), a candle stub
  const ix = Math.round(W * 0.2), iy = deskY + Math.round((H - deskY) * 0.35);
  for (let y = iy - 9; y < iy; y++) for (let x = ix - 6; x <= ix + 6; x++) { const k = y - (iy - 9); const hw = k < 3 ? 3 : 6; if (Math.abs(x - ix) <= hw) { mat[y * W + x] = 'ink'; extra[y * W + x] = x === ix - hw + 1 ? 1.6 : 0; } }
  for (let k = 0; k < 22; k++) { const x = ix + 2 + Math.round(k * 0.55), y = iy - 9 - k; if (y >= 0) { mat[y * W + x] = 'paper'; if (k > 6) mat[y * W + x + 1] = 'paper'; if (k > 12) mat[y * W + x - 1] = 'paper'; } }
  const lsx = Math.round(W * 0.8), lsy = deskY + Math.round((H - deskY) * 0.42);
  for (let n = 0; n < 4; n++) for (let y = lsy - n * 3 - 3; y < lsy - n * 3; y++) for (let x = lsx - 18 + n * 2; x <= lsx + 18 - n; x++) { mat[y * W + x] = y === lsy - n * 3 - 1 ? 'deskLine' : 'paper'; }
  for (let y = lsy - 16; y < lsy - 12; y++) for (let x = lsx - 3; x <= lsx + 3; x++) mat[y * W + x] = 'red';
  // ---- light: the lamp's pool (centre), the vignette, the porthole's own glow
  const ex = W / 2, ey = H * 0.45;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, m = mat[i];
    const dx = (x - ex) / (W * 0.52), dy = (y - ey) / (H * 0.62);
    const pool = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
    const edge = Math.min(x, W - 1 - x) / (W * 0.14), edgeY = Math.min(y, H - 1 - y) / (H * 0.18);
    const vig = Math.min(1, Math.min(edge, edgeY));
    let l = 0.5 + pool * 2.6 + extra[i] - (1 - vig) * 1.2;
    if (m === 'sea') l = 1.2 + extra[i];
    l += BAYER[(x & 3) + (y & 3) * 4] * 0.9;
    const lv = Math.max(0, Math.min(3, Math.floor(l)));
    const col = RAMP[m][lv];
    d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; d[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  cache.set(key, cv);
  return cv;
}

/** the lamp's warm pool as its own layer (dithered, transparent), for a slow flicker over the room */
const glows = new Map<string, HTMLCanvasElement>();
export function mailGlow(W: number, H: number): HTMLCanvasElement {
  W = Math.max(64, Math.round(W)); H = Math.max(64, Math.round(H));
  const key = `${W}x${H}`;
  const hit = glows.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!; c.fillStyle = '#ffcf80';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - W / 2) / (W * 0.34), dy = (y - H * 0.4) / (H * 0.5);
    const k = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
    if (k * 16 * 0.7 > BAYER[(x & 3) + (y & 3) * 4] * 16 + 8) c.fillRect(x, y, 1, 1);
  }
  glows.set(key, cv);
  return cv;
}
