// THE MAIL (v8h R10): opening the mailbox is a first-person moment, not a panel. You look down at the blobfish's own
// fins holding Marge's envelope; break the wax seal (it cracks along a jagged line and tumbles away), the flap swings
// open toward you, the letter slides out, unfolds, and you read it. Then the parcels arc out of the envelope one by
// one and hang above it as live 3D models (rarity glow, sparkles on the rare ones). Pick one: KEEP sends it down to
// your sea chest, SELL bursts it into 3D pearls that fly into the purse (top right). KEEP ALL / SELL ALL do the lot.
// The read letter pins itself top left (click it to read again). Every word floats: no boxes, no panel.
// An empty mailbox: the fins hold up a postcard that says how mail works.
//
//   same API as the old MailPanel: open(); each frame if (ms.draw(ui, dt)) close; on close ms.flush()
//   ms.onMail = (kind, parcel, pearls) => ...      (the screen rings the mailbox bell)
import * as THREE from 'three';
import { PixelUI } from '../ui/pixel/ui';
import { META, type MailItem } from '../meta/meta';
import { ITEMS, getItem, RARITY_COLOR } from '../game/items';
import { audio } from '../audio/audio';
import { UiStage, PlanePool } from '../ui/obj/stage';
import { itemModel, hudModel } from '../backpack/models';
import { drawText, setTextDensity, wrap, lineH, type FontName } from '../ui/pixel/font';
import { drawTurntable, propTurntable, star4 } from '../ui/obj/icon3d';
import { easeInOut, easeOutBack, easeOutCubic, clamp01 } from '../core/math';
import { KIND_LABEL } from './itemCard';
import { mailValue, receiveMail, disposeMail, pearls, isMaterial } from './mail';

type Kind = 'receive' | 'dispose';
type Phase = 'arrive' | 'sealed' | 'break' | 'unfold' | 'read' | 'sort' | 'empty';

/** the envelope (UI px at scale 1), its flap's height, the wax seal's radius, the letter unfolded */
const EW = 168, EH = 104, ED = 6, FH = 62, SR = 14;
const LW = 200, LH = 136;
/** paper texels per UI px (the handwriting stays sharp when the letter comes up close) */
const D = 4;
const INK = '#3b2a1e';
/** the parcels' size and spacing (UI px) */
const ITEM = 40, SP = 62;

interface Pose { x: number; y: number; z: number; s: number; rx: number; ry: number; rz: number }
const pose = (x = 0, y = 0, z = 0, s = 1, rx = 0, ry = 0, rz = 0): Pose => ({ x, y, z, s, rx, ry, rz });
function toward(a: Pose, b: Pose, k: number) { for (const key of Object.keys(a) as (keyof Pose)[]) a[key] += (b[key] - a[key]) * k; }
function apply(o: THREE.Object3D, p: Pose) { o.scale.setScalar(p.s); o.rotation.set(p.rx, p.ry, p.rz); }

interface Parcel {
  m: MailItem; obj: THREE.Group; spin: THREE.Group;
  /** scene time it leaves the envelope (Infinity: still inside) */
  outAt: number;
  x: number; y: number; landed: boolean;
  hov: number; sel: number;
  leave: { kind: Kind; t0: number; x: number; y: number; paid: boolean } | null;
  done: boolean;
}
interface Flyer { obj: THREE.Object3D; x0: number; y0: number; t0: number; dur: number; v: number; arc: number }
interface Floater { text: string; x: number; y: number; t0: number; col: string }
interface Bit { obj: THREE.Object3D; x: number; y: number; z: number; vx: number; vy: number; vz: number; sx: number; sy: number; life: number }

// ------------------------------------------------------------------ paper, wax and fins
function canvasOf(w: number, h: number) { const cv = document.createElement('canvas'); cv.width = Math.round(w * D); cv.height = Math.round(h * D); return cv; }
function texOf(cv: HTMLCanvasElement) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function rng(seed: number) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

/** cream paper with a faint fibre speckle and a warm darkened rim; paint() draws on it in UI px */
function paper(w: number, h: number, seed: number, paint: (c: CanvasRenderingContext2D) => void, base = '#efe3c6'): HTMLCanvasElement {
  const cv = canvasOf(w, h), c = cv.getContext('2d')!;
  c.fillStyle = base; c.fillRect(0, 0, cv.width, cv.height);
  const r = rng(seed);
  for (let i = 0; i < w * h * 0.3; i++) { c.fillStyle = r() < 0.5 ? 'rgba(120,88,50,0.07)' : 'rgba(255,255,255,0.16)'; c.fillRect(r() * cv.width, r() * cv.height, D * (0.4 + r() * 1.4), D * 0.45); }
  const g = c.createRadialGradient(cv.width / 2, cv.height / 2, Math.min(cv.width, cv.height) * 0.25, cv.width / 2, cv.height / 2, Math.hypot(cv.width, cv.height) * 0.55);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(120,76,32,0.24)');
  c.fillStyle = g; c.fillRect(0, 0, cv.width, cv.height);
  c.setTransform(D, 0, 0, D, 0, 0); setTextDensity(c, D);
  paint(c);
  return cv;
}
function ink(c: CanvasRenderingContext2D, str: string, x: number, y: number, font: FontName = 'body', align: 'left' | 'center' | 'right' = 'left', col = INK) {
  return drawText(c, str, x, y, { font, color: col, shadow: null, outline: null, float: false, align });
}
/** the sea-post airmail trim: little red and blue slanted bars along a segment */
function airmail(c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, th = 2.6) {
  const len = Math.hypot(x1 - x0, y1 - y0), n = Math.floor(len / 5);
  c.save(); c.translate(x0, y0); c.rotate(Math.atan2(y1 - y0, x1 - x0));
  for (let i = 0; i < n; i++) {
    c.fillStyle = i % 2 ? '#2f5f9e' : '#b8322a';
    c.beginPath(); c.moveTo(i * 5, 0); c.lineTo(i * 5 + 3, 0); c.lineTo(i * 5 + 3 + th * 0.7, th); c.lineTo(i * 5 + th * 0.7, th); c.closePath(); c.fill();
  }
  c.restore();
}
/** a round SEA POST postmark with wavy cancel lines */
function postmark(c: CanvasRenderingContext2D, x: number, y: number, r: number, rot = -0.2) {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.strokeStyle = 'rgba(47,70,110,0.75)'; c.lineWidth = 0.7;
  c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(0, 0, r - 2.2, 0, Math.PI * 2); c.stroke();
  for (let k = 0; k < 3; k++) { c.beginPath(); for (let i = 0; i <= 20; i++) { const xx = r + 2 + i * 1.6, yy = -3 + k * 3 + Math.sin(i * 0.9) * 0.9; if (i) c.lineTo(xx, yy); else c.moveTo(xx, yy); } c.stroke(); }
  c.restore();
  ink(c, 'SEA', x, y - 4, 'small', 'center', 'rgba(47,70,110,0.85)');
  ink(c, 'POST', x, y + 1, 'small', 'center', 'rgba(47,70,110,0.85)');
}
/** a perforated stamp: a little blue sea with a pink blobfish on it */
function stamp(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  c.fillStyle = '#fbf4e2'; c.fillRect(x, y, w, h);
  c.fillStyle = '#efe3c6';
  for (let i = 0; i <= w; i += 2.5) { c.beginPath(); c.arc(x + i, y, 0.8, 0, Math.PI * 2); c.arc(x + i, y + h, 0.8, 0, Math.PI * 2); c.fill(); }
  for (let i = 0; i <= h; i += 2.5) { c.beginPath(); c.arc(x, y + i, 0.8, 0, Math.PI * 2); c.arc(x + w, y + i, 0.8, 0, Math.PI * 2); c.fill(); }
  const g = c.createLinearGradient(0, y + 2, 0, y + h - 2); g.addColorStop(0, '#6fb8d8'); g.addColorStop(1, '#245c86');
  c.fillStyle = g; c.fillRect(x + 2, y + 2, w - 4, h - 4);
  c.fillStyle = '#e8a3a8'; c.beginPath(); c.ellipse(x + w / 2, y + h * 0.58, w * 0.24, h * 0.2, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#1a1014'; c.fillRect(x + w / 2 - 2.2, y + h * 0.52, 1, 1); c.fillRect(x + w / 2 + 1.2, y + h * 0.52, 1, 1);
}
/** Marge's doodle: a little manatee face and a heart */
function doodle(c: CanvasRenderingContext2D, x: number, y: number) {
  c.save(); c.strokeStyle = INK; c.lineWidth = 0.75; c.lineCap = 'round';
  c.beginPath(); c.ellipse(x, y, 9, 7, 0, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.ellipse(x, y + 3, 5, 3.2, 0, 0, Math.PI * 2); c.stroke();
  c.fillStyle = INK; c.fillRect(x - 4, y - 2.5, 1.2, 1.2); c.fillRect(x + 3, y - 2.5, 1.2, 1.2);
  c.fillRect(x - 1.8, y + 2.4, 0.9, 0.9); c.fillRect(x + 1, y + 2.4, 0.9, 0.9);
  c.beginPath(); c.moveTo(x - 7, y + 5); c.quadraticCurveTo(x - 12, y + 9, x - 9, y + 11); c.stroke();
  c.fillStyle = '#b8322a';
  const hx = x + 14, hy = y - 6;
  c.beginPath(); c.moveTo(hx, hy + 3); c.bezierCurveTo(hx - 4, hy, hx - 3, hy - 3, hx, hy - 1); c.bezierCurveTo(hx + 3, hy - 3, hx + 4, hy, hx, hy + 3); c.fill();
  c.restore();
}
function crop(cv: HTMLCanvasElement, y0: number, h: number) {
  const o = document.createElement('canvas'); o.width = cv.width; o.height = h;
  o.getContext('2d')!.drawImage(cv, 0, y0, cv.width, h, 0, 0, cv.width, h);
  return o;
}

/** the back of the envelope (what you see holding it): fold lines, the pocket under the flap, trim, return address */
function envelopeBack(): HTMLCanvasElement {
  return paper(EW, EH, 11, (c) => {
    // the pocket under the flap: shadowed (you see into it once the flap is up)
    const g = c.createLinearGradient(0, 0, 0, FH);
    g.addColorStop(0, 'rgba(40,24,12,0.7)'); g.addColorStop(1, 'rgba(70,46,24,0.25)');
    c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.lineTo(EW, 0); c.lineTo(EW / 2, FH - 6); c.closePath(); c.fill();
    // the side and bottom flaps' folded edges (a soft crease: a shadow and a highlight)
    const crease = (pts: [number, number][]) => {
      for (const [col, d] of [['rgba(96,62,30,0.38)', 0.5], ['rgba(255,255,255,0.4)', -0.5]] as const) {
        c.strokeStyle = col; c.lineWidth = 0.7; c.beginPath();
        pts.forEach(([x, y], i) => (i ? c.lineTo(x, y + d) : c.moveTo(x, y + d))); c.stroke();
      }
    };
    crease([[0, EH], [EW * 0.5, EH * 0.44], [EW, EH]]);
    crease([[0, 0], [EW * 0.4, EH * 0.52]]); crease([[EW, 0], [EW * 0.6, EH * 0.52]]);
    airmail(c, 2, EH - 4, EW - 2, EH - 4); airmail(c, 2, 1.5, 2, EH - 2, 2.2); airmail(c, EW - 4, 1.5, EW - 4, EH - 2, 2.2);
    ink(c, 'from Marge', EW / 2, EH - 24, 'body', 'center');
    ink(c, 'POST OFFICE BUOY, OPEN SEA', EW / 2, EH - 13, 'small', 'center', 'rgba(59,42,30,0.8)');
    postmark(c, 22, EH - 24, 9);
  });
}
/** the flap (UI px, y down from its hinge): a crease along its edges */
function envelopeFlap(): HTMLCanvasElement {
  return paper(EW, FH, 23, (c) => {
    c.save(); c.beginPath(); c.moveTo(0, 0); c.lineTo(EW, 0); c.lineTo(EW / 2, FH); c.closePath(); c.clip();
    c.strokeStyle = 'rgba(96,62,30,0.4)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(EW / 2, FH); c.lineTo(EW, 0); c.stroke();
    c.restore();
    airmail(c, 3, 2, EW / 2 - 2, FH - 6, 2.2); airmail(c, EW / 2 + 2, FH - 6, EW - 3, 2, 2.2);
  }, '#f3e8cf');
}
/** the seal's face: deep red wax with an embossed scallop shell and a ring of dots */
function sealFace(): HTMLCanvasElement {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(S * 0.42, S * 0.38, 4, S / 2, S / 2, S * 0.5);
  g.addColorStop(0, '#d0423a'); g.addColorStop(0.6, '#a3221e'); g.addColorStop(1, '#6e1310');
  c.fillStyle = g; c.fillRect(0, 0, S, S);
  const emboss = (draw: () => void) => {
    c.save(); c.translate(2, 2.5); c.strokeStyle = 'rgba(60,6,6,0.85)'; c.fillStyle = c.strokeStyle; draw(); c.restore();
    c.save(); c.translate(-1, -1); c.strokeStyle = 'rgba(255,170,150,0.7)'; c.fillStyle = c.strokeStyle; draw(); c.restore();
  };
  const cx = S / 2, by = S * 0.7;
  emboss(() => {
    c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.arc(cx, by, 34, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
    for (let i = 0; i < 7; i++) { const a = Math.PI * (1.12 + (i / 6) * 0.76); c.beginPath(); c.moveTo(cx, by + 2); c.lineTo(cx + Math.cos(a) * 32, by + Math.sin(a) * 32); c.stroke(); }
    c.beginPath(); c.moveTo(cx - 10, by + 6); c.lineTo(cx + 10, by + 6); c.stroke();
    c.lineWidth = 2.2; c.beginPath(); c.arc(cx, S / 2, S * 0.4, 0, Math.PI * 2); c.stroke();
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; c.beginPath(); c.arc(cx + Math.cos(a) * S * 0.45, S / 2 + Math.sin(a) * S * 0.45, 1.6, 0, Math.PI * 2); c.fill(); }
  });
  return cv;
}

/** a blobfish fin seen from above: a soft pink arm whose frilled tip curls over the rim of what it holds */
function makeFin(side: number): THREE.Group {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: '#d99a9e', roughness: 0.75, flatShading: true });
  const blush = new THREE.MeshStandardMaterial({ color: '#e7aeb2', roughness: 0.7, flatShading: true });
  const arm = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), skin);
  arm.scale.set(24, 92, 15); arm.position.set(0, -82, 0);
  g.add(arm);
  for (let i = 0; i < 3; i++) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), i === 1 ? blush : skin);
    l.scale.set(10, 14, 8); l.position.set(-side * (5 + i * 2.5), 4 - i * 12, 10 + i * 0.5); l.rotation.z = side * 0.35;
    g.add(l);
  }
  return g;
}

/** the letter: two halves hinged at the fold (fold 1: folded shut, 0: flat), text painted on its face */
class Letter {
  root = new THREE.Group();
  private inner = new THREE.Group();
  private pivot = new THREE.Group();
  private mats: THREE.Material[] = [];
  private texs: THREE.Texture[] = [];
  constructor(cv: HTMLCanvasElement, private w: number, private h: number) {
    const hh = h / 2;
    const back = new THREE.MeshStandardMaterial({ color: '#e6d6b4', roughness: 1 });
    const face = (c: HTMLCanvasElement) => { const t = texOf(c); this.texs.push(t); const m = new THREE.MeshStandardMaterial({ map: t, roughness: 1 }); this.mats.push(m); return m; };
    const geo = new THREE.BoxGeometry(w, hh, 0.6);
    const a = new THREE.Mesh(geo, [back, back, back, back, face(crop(cv, 0, cv.height / 2)), back]); a.position.y = hh / 2;
    const b = new THREE.Mesh(geo, [back, back, back, back, face(crop(cv, cv.height / 2, cv.height / 2)), back]); b.position.y = -hh / 2;
    this.mats.push(back);
    this.pivot.add(b); this.inner.add(a, this.pivot); this.root.add(this.inner);
  }
  /** 1: folded shut (the bottom half over the top, its blank back up), 0: flat open */
  fold(k: number) {
    this.pivot.rotation.x = -k * Math.PI;
    this.pivot.position.z = 0.8 * k;
    this.inner.position.y = -(this.h / 4) * k;
  }
  get size() { return [this.w, this.h] as const; }
  dispose() { this.root.removeFromParent(); for (const t of this.texs) t.dispose(); for (const m of this.mats) m.dispose(); }
}

/** a soft round glow (rarity light behind a parcel), cached per colour */
const glows = new Map<string, HTMLCanvasElement>();
function glowOf(col: string) {
  let cv = glows.get(col);
  if (!cv) {
    cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const c = cv.getContext('2d')!, g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, col + 'aa'); g.addColorStop(0.45, col + '44'); g.addColorStop(1, col + '00');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    glows.set(col, cv);
  }
  return cv;
}
let vignette: HTMLCanvasElement | null = null;
function vignetteOf() {
  if (!vignette) {
    const W = 320, H = 180, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d')!;
    const g = c.createRadialGradient(W / 2, H * 0.55, 10, W / 2, H * 0.55, W * 0.62);
    g.addColorStop(0, 'rgba(22,34,42,0.74)'); g.addColorStop(0.55, 'rgba(8,14,22,0.9)'); g.addColorStop(1, 'rgba(2,4,8,0.97)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // a warm lamp pool where the envelope is held
    const w2 = c.createRadialGradient(W / 2, H * 0.56, 4, W / 2, H * 0.56, W * 0.3);
    w2.addColorStop(0, 'rgba(255,214,150,0.16)'); w2.addColorStop(1, 'rgba(255,214,150,0)');
    c.fillStyle = w2; c.fillRect(0, 0, W, H);
    vignette = cv;
  }
  return vignette;
}

// ------------------------------------------------------------------ the scene
export class MailScene {
  /** a parcel was received / disposed of (pearls gained); the screen rings the bell */
  onMail?: (kind: Kind, m: MailItem, v: number) => void;
  private st = new UiStage({ key: 2.4 });
  private planes = new PlanePool(this.st);
  private built = false;
  private env = new THREE.Group();
  private flapPivot = new THREE.Group();
  private seal = new THREE.Group();
  private sealHalves: THREE.Mesh[] = [];
  private crumbGeo = new THREE.TetrahedronGeometry(1.8);
  private sealSide = new THREE.MeshStandardMaterial({ color: '#8c1814', roughness: 0.4 });
  private fins: THREE.Group[] = [];
  private ring!: THREE.Mesh;
  private purseObj!: THREE.Object3D;
  private letter: Letter | null = null;

  private phase: Phase = 'arrive';
  private t = 0;
  private pt = 0;
  private ep = pose();
  private lp = pose();
  private fold = 1;
  private bg = 0;
  private snap = false;
  private parcels: Parcel[] = [];
  private sel: Parcel | null = null;
  private flyers: Flyer[] = [];
  private floaters: Floater[] = [];
  private bits: Bit[] = [];
  private purse = 0;
  private bump = 0;
  private purseAt: [number, number] = [0, 0];
  /** read again from the pinned letter: back to sorting after */
  private rereading = false;

  /** test hook: the parcels in the box (uids, in order) */
  get uids() { return META.mail.map((m) => m.uid); }

  private build() {
    if (this.built) return;
    this.built = true;
    // the envelope: a puffy paper body (you hold its back), the flap hinged at its top edge, the seal on the flap tip
    const paperM = new THREE.MeshStandardMaterial({ color: '#e8d8b6', roughness: 1 });
    const backM = new THREE.MeshStandardMaterial({ map: texOf(envelopeBack()), roughness: 1 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(EW, EH, ED), [paperM, paperM, paperM, paperM, backM, paperM]);
    this.env.add(body);
    const sh = new THREE.Shape();
    sh.moveTo(-EW / 2, 0); sh.lineTo(EW / 2, 0); sh.lineTo(7, -FH + 5); sh.quadraticCurveTo(0, -FH - 1, -7, -FH + 5); sh.lineTo(-EW / 2, 0);
    const flapTex = texOf(envelopeFlap());
    flapTex.repeat.set(1 / EW, 1 / FH); flapTex.offset.set(0.5, 1);
    const flap = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }), [new THREE.MeshStandardMaterial({ map: flapTex, roughness: 1 }), paperM]);
    flap.position.z = ED / 2 + 0.2;
    this.flapPivot.position.set(0, EH / 2, 0);
    this.flapPivot.add(flap);
    this.env.add(this.flapPivot);
    // the wax seal: two halves that meet along a jagged crack, a wobbly rim, an embossed face
    const crack: [number, number][] = [[0, SR], [2.6, SR * 0.55], [-2.2, SR * 0.15], [2.2, -SR * 0.3], [-1.6, -SR * 0.68], [0, -SR]];
    const faceTex = texOf(sealFace());
    const span = SR * 2.3; faceTex.repeat.set(1 / span, 1 / span); faceTex.offset.set(0.5, 0.5);
    const faceM = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.32, metalness: 0.05 });
    for (const side of [1, -1]) {
      const s = new THREE.Shape();
      s.moveTo(crack[0][0], crack[0][1]);
      for (const [x, y] of crack.slice(1)) s.lineTo(x, y);
      for (let i = 1; i <= 16; i++) {
        const a = -Math.PI / 2 + side * (i / 16) * Math.PI;
        const r = SR * (1 + 0.08 * Math.sin(5 * a + 1) * Math.abs(Math.cos(a)));
        s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const geo = new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: true, bevelThickness: 0.9, bevelSize: 0.9, bevelSegments: 2 });
      const half = new THREE.Mesh(geo, [faceM, this.sealSide]);
      this.sealHalves.push(half);
      this.seal.add(half);
    }
    this.flapPivot.add(this.seal);
    this.fins = [makeFin(-1), makeFin(1)];
    // the chosen parcel's halo: a slowly turning gold ring
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.055, 6, 32), new THREE.MeshStandardMaterial({ color: '#ffd36a', emissive: '#b8860b', emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.6 }));
    this.ring.userData.noInk = true;
    this.purseObj = hudModel('pearlCoin');
  }

  /** put the seal back on the flap, the flap down (a fresh envelope) */
  private resetEnvelope() {
    this.flapPivot.rotation.x = 0;
    this.seal.position.set(0, -FH + 10, ED / 2 + 1.4);
    this.seal.rotation.set(0, 0, 0);
    for (const h of this.sealHalves) { this.seal.add(h); h.position.set(0, 0, 0); h.rotation.set(0, 0, 0); h.scale.setScalar(1); }
    this.env.visible = true;
  }

  open() {
    this.build();
    this.clearScene();
    this.t = 0; this.pt = 0; this.bg = 0; this.fold = 1; this.rereading = false;
    this.purse = pearls(); this.bump = 0; this.sel = null;
    this.resetEnvelope();
    // the parcels, in the box's order (they stay in the envelope until the letter has been read)
    this.parcels = META.mail.map((m) => {
      const obj = new THREE.Group(), spin = new THREE.Group();
      const model = itemModel(m.id);
      const [cw, ch] = (model.userData.cells as [number, number] | undefined) ?? [1, 1];
      model.scale.multiplyScalar(ITEM / Math.max(1, cw, ch));
      spin.add(model); obj.add(spin);
      return { m, obj, spin, outAt: Infinity, x: 0, y: 0, landed: false, hov: 0, sel: 0, leave: null, done: false };
    });
    this.letter?.dispose();
    const empty = !this.parcels.length;
    this.letter = empty ? new Letter(this.postcard(), LW, LH) : new Letter(this.letterArt(), LW, LH);
    this.letter.fold(empty ? 0 : 1);
    this.fold = empty ? 0 : 1;
    this.phase = empty ? 'empty' : 'arrive';
    this.env.visible = !empty;
    // start below the screen: everything rises into view
    this.ep = pose(0, 0, 0, 1, -0.32); this.lp = pose(0, 0, 0, 0.78);
    this.arriveFrom = true; this.snap0 = true;
    // dev: ?mailphase=read | sort jumps ahead (screenshots)
    const jump = new URLSearchParams(location.search).get('mailphase');
    if (!empty && (jump === 'read' || jump === 'sort')) this.skipTo(jump);
  }
  private arriveFrom = false;
  private finP = [pose(), pose()];
  private snap0 = true;

  /** jump straight to reading (or sorting): the seal gone, the flap up, the letter flat */
  private skipTo(p: 'read' | 'sort') {
    this.dropSeal(false);
    this.flapPivot.rotation.x = -Math.PI * 0.96;
    this.fold = 0; this.letter?.fold(0);
    this.phase = p; this.pt = 0; this.snap = true;
    if (p === 'sort') this.release(0);
  }

  /** finish every pending keep / sell now (closing mid-animation never loses a parcel or a pearl), then clear up */
  flush() {
    for (const p of this.parcels) if (p.leave && !p.done) this.commit(p);
    this.clearScene();
    this.purse = pearls();
  }
  private clearScene() {
    for (const p of this.parcels) p.obj.removeFromParent();
    for (const f of this.flyers) f.obj.removeFromParent();
    for (const b of this.bits) b.obj.removeFromParent();
    this.flyers = []; this.bits = []; this.floaters = [];
    this.planes.clear();
    this.st.detach();
  }

  // ---------------------------------------------------------------- letter art
  private letterArt(): HTMLCanvasElement {
    const mailed = this.parcels.filter((p) => p.m.from !== 'home').length, home = this.parcels.length - mailed;
    const s = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const first = mailed && home ? `${s(mailed, 'parcel')} came in on the evening tide, and you hauled ${s(home, 'thing')} home yourself. Brave little fish!`
      : mailed ? `${s(mailed, 'parcel')} came in on the evening tide. I tucked ${mailed === 1 ? 'it' : 'them all'} in here for you.`
      : `You made it home with ${s(home, 'thing')}! I tucked ${home === 1 ? 'it' : 'them'} in here so nothing rolls off.`;
    const body = `${first}\nKeep what you like: it goes in your sea chest. Don't want something? Hand it back and I'll pay you in pearls.`;
    return this.paintLetter('Dear Blobby,', body, 'Love, Marge', true);
  }
  private postcard(): HTMLCanvasElement {
    return this.paintLetter('No mail today!', 'Out on a dive, find my post office buoy and mail your loot home. It waits right here, safe, even if you sink.\nWin a whole dive and I bring home everything you carried, too.', 'Marge', false);
  }
  private paintLetter(title: string, body: string, sign: string, folded: boolean): HTMLCanvasElement {
    return paper(LW, LH, folded ? 5 : 9, (c) => {
      const M = 13;
      // a little stamp in the top right corner
      stamp(c, LW - M - 15, 8, 16, 20);
      ink(c, title, M, 12, 'title');
      let font: FontName = 'body';
      let lines = wrap(body, font, LW - M * 2 - 4, D);
      if (lines.length * lineH(font, D) > LH - 70) { font = 'small'; lines = wrap(body, font, LW - M * 2 - 4, D); }
      const lh = lineH(font, D);
      let y = 34;
      for (const l of lines) { ink(c, l, M + 2, y, font); y += lh; }
      ink(c, sign, LW - M - 30, LH - 26, 'title', 'right');
      doodle(c, LW - M - 14, LH - 20);
      if (folded) {
        // the fold's crease across the middle
        c.fillStyle = 'rgba(90,60,30,0.16)'; c.fillRect(0, LH / 2 - 0.4, LW, 0.8);
        c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(0, LH / 2 + 0.4, LW, 0.5);
      }
    });
  }

  // ---------------------------------------------------------------- actions
  private dropSeal(fly: boolean) {
    const [sx, sy] = this.sealAt();
    for (let i = 0; i < this.sealHalves.length; i++) {
      const h = this.sealHalves[i];
      if (!fly) { h.removeFromParent(); continue; }
      const side = i === 0 ? 1 : -1;
      h.scale.setScalar(this.ep.s);
      this.st.put(h, sx + side * 4, sy, 30);
      this.bits.push({ obj: h, x: sx + side * 4, y: sy, z: 30, vx: side * (70 + Math.random() * 30), vy: -150 - Math.random() * 40, vz: 60, sx: side * 5, sy: 3 + Math.random() * 3, life: 1.6 });
    }
    if (!fly) return;
    for (let i = 0; i < 9; i++) {
      const cr = new THREE.Mesh(this.crumbGeo, this.sealSide);
      cr.userData.noInk = true;
      cr.scale.setScalar(this.ep.s * (0.6 + Math.random() * 0.7));
      this.st.put(cr, sx, sy, 32);
      const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 90;
      this.bits.push({ obj: cr, x: sx, y: sy, z: 32, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, vz: 40, sx: (Math.random() - 0.5) * 20, sy: (Math.random() - 0.5) * 20, life: 1.1 });
    }
  }
  /** where the seal sits on screen (UI px) */
  private sealAt(): [number, number] {
    const ly = EH / 2 - FH + 10;
    return [this.ep.x, this.ep.y - ly * this.ep.s * Math.cos(this.ep.rx)];
  }
  private breakSeal() {
    this.phase = 'break'; this.pt = 0;
    this.dropSeal(true);
    audio.play('snap1', { vol: 0.5, dry: true, rate: 0.9 });
    audio.play('crunch1', { vol: 0.4, dry: true, rate: 1.2, delay: 0.03 });
    audio.play('page1', { vol: 0.35, dry: true, delay: 0.14 });
  }
  /** let the parcels out of the envelope (staggered from `delay` s) */
  private release(delay = 0.3) {
    const vis = this.visible();
    vis.forEach((p, i) => { if (p.outAt === Infinity) p.outAt = this.t + delay + i * 0.12; });
  }
  private commit(p: Parcel) {
    if (p.done || !p.leave) return;
    p.done = true;
    p.obj.removeFromParent();
    if (p.leave.kind === 'receive') { const m = receiveMail(p.m.uid); if (m) this.onMail?.('receive', m, 0); }
    else { const v = disposeMail(p.m.uid); if (v) this.onMail?.('dispose', p.m, v); }
  }
  private act(p: Parcel, kind: Kind, delay = 0, quiet = false) {
    if (p.leave || p.done) return;
    p.leave = { kind, t0: this.t + delay, x: p.x, y: p.y, paid: false };
    if (this.sel === p) this.sel = null;
    if (kind === 'dispose') {
      this.floaters.push({ text: `+${mailValue(p.m)}`, x: p.x, y: p.y - 22, t0: this.t + delay, col: '#ffd77a' });
      if (!quiet) { audio.play('coins_pile1', { vol: 0.35, dry: true }); audio.play('k_pluck2', { vol: 0.25, dry: true, rate: 0.8 }); }
    } else {
      const d = ITEMS[p.m.id] ? getItem(p.m.id) : null;
      this.floaters.push({ text: isMaterial(p.m) ? `+${p.m.n} ${d?.name ?? p.m.id}` : 'to your sea chest', x: p.x, y: p.y - 22, t0: this.t + delay, col: '#a6f28e' });
      if (!quiet) audio.play(isMaterial(p.m) ? 'bag_zip1' : 'chest_creak', { vol: 0.35, dry: true });
    }
  }

  /** the parcels hanging above the envelope right now (at most two rows; the rest wait inside) */
  private perRow(W: number) { return Math.max(4, Math.min(8, Math.floor((W - 150) / SP))); }
  private visible(): Parcel[] {
    const W = this.lastW;
    return this.parcels.filter((p) => !p.done && !p.leave).slice(0, this.perRow(W) * 2);
  }
  private lastW = 640;
  private slots(n: number, W: number, H: number): [number, number][] {
    const per = this.perRow(W), out: [number, number][] = [];
    const rows = n > per ? 2 : 1, top = rows === 2 ? Math.ceil(n / 2) : n;
    for (let i = 0; i < n; i++) {
      const r = i < top ? 0 : 1, inRow = r === 0 ? top : n - top, j = r === 0 ? i : i - top;
      const off = j - (inRow - 1) / 2;
      out.push([W / 2 + off * SP, H * 0.45 + r * 56 + off * off * 1.4]);
    }
    return out;
  }

  // ---------------------------------------------------------------- the frame
  /** returns true when the scene wants to close */
  draw(ui: PixelUI, dt: number): boolean {
    this.t += dt; this.pt += dt;
    const W = ui.w, H = ui.h, inp = ui.input;
    this.lastW = W;
    this.st.attach(ui);
    let close = false;
    // ---- input (a click anywhere, Enter or Space moves the moment on; PUT AWAY / Esc closes)
    const closeR: [number, number, number, number] = [8, 6, 112, 20];
    const overClose = ui.hover(...closeR);
    const go = (ui.pressed && !overClose) || !!inp?.keyHit('Enter') || !!inp?.keyHit('Space');
    if (this.phase === 'sealed' && go) this.breakSeal();
    else if ((this.phase === 'break' || this.phase === 'unfold') && go && this.pt > 0.15) {
      // impatient: straight to the letter
      this.flapPivot.rotation.x = -Math.PI * 0.96; this.fold = 0; this.phase = 'read'; this.pt = 0;
    } else if (this.phase === 'read' && go && this.pt > 0.25) {
      this.phase = 'sort'; this.pt = 0;
      if (!this.rereading) this.release(0.35);
      this.rereading = false;
      audio.play('sw_swish1', { vol: 0.25, dry: true });
    } else if (this.phase === 'empty' && go && this.pt > 0.4) close = true;
    // ---- the phase clock
    if (this.phase === 'arrive' && this.pt > 0.55) { this.phase = 'sealed'; this.pt = 0; }
    if (this.phase === 'break') {
      const k = clamp01((this.pt - 0.12) / 0.5);
      this.flapPivot.rotation.x = -Math.PI * 0.96 * easeInOut(k);
      if (this.pt > 1.05) { this.phase = 'unfold'; this.pt = 0; audio.play('page2', { vol: 0.4, dry: true, delay: 0.2 }); }
    }
    if (this.phase === 'unfold') {
      this.fold = 1 - easeInOut(clamp01((this.pt - 0.2) / 0.55));
      if (this.pt > 0.85) { this.phase = 'read'; this.pt = 0; }
    }
    // ---- poses: where the envelope, the letter and the fins want to be
    const s0 = Math.min(1.5, (W * 0.44) / EW, (H * 0.5) / EH);
    const sRead = Math.min(1.45, (H * 0.64) / LH, (W * 0.6) / LW);
    const sway = Math.sin(this.t * 1.1) * 0.03, bob = Math.sin(this.t * 1.6) * 2;
    let envT: Pose, letT: Pose;
    const sealed = this.phase === 'arrive' || this.phase === 'sealed' || this.phase === 'break';
    if (sealed) envT = pose(W / 2, H * 0.53 + bob, 0, s0, -0.32, sway * 0.6, sway);
    else if (this.phase === 'unfold' || this.phase === 'read') envT = pose(W / 2, H + EH * 0.05 * s0, 0, s0 * 0.92, -0.45, 0, sway * 0.5);
    else envT = pose(W / 2, H - 20 + bob * 0.5, 0, Math.min(1, s0 * 0.72), -0.5, 0, sway * 0.4);
    if (this.phase === 'empty') envT = pose(W / 2, H + 200, 0, s0, -0.4);
    // the letter: inside, sliding out, up close to read, pinned top left while sorting
    const inside = pose(envT.x, envT.y, 0, envT.s * 0.78, envT.rx, envT.ry, envT.rz);
    if (this.phase === 'break') {
      const k = easeInOut(clamp01((this.pt - 0.5) / 0.55));
      letT = { ...inside, y: this.ep.y - EH * this.ep.s * 0.62 * k, z: 0 };
    } else if (this.phase === 'unfold' || this.phase === 'read' || this.phase === 'empty') {
      letT = pose(W / 2, H * 0.44 + bob * 0.6, 70, sRead, -0.12, sway * 0.5, sway * 0.4);
    } else if (this.phase === 'sort') {
      letT = pose(66, 82 + bob * 0.4, 40, 0.42, -0.1, 0.12, -0.1);
    } else letT = inside;
    // ease (the letter follows the envelope exactly while it is inside)
    const k = this.snap ? 1 : 1 - Math.exp(-dt * 7);
    if (this.arriveFrom) {
      this.ep = { ...envT, y: H + EH * s0 }; this.lp = { ...letT, y: H + LH * sRead };
      this.arriveFrom = false;
    }
    toward(this.ep, envT, this.phase === 'arrive' ? 1 - Math.exp(-dt * 9) : k);
    if (sealed && this.phase !== 'break') this.lp = { ...inside, x: this.ep.x, y: this.ep.y, s: this.ep.s * 0.78, rx: this.ep.rx, ry: this.ep.ry, rz: this.ep.rz };
    else if (this.phase === 'break') { this.lp.x = this.ep.x; this.lp.s = this.ep.s * 0.78; this.lp.rx = this.ep.rx; this.lp.rz = this.ep.rz; this.lp.z = 0; this.lp.y += (letT.y - this.lp.y) * (1 - Math.exp(-dt * 16)); }
    else toward(this.lp, letT, k);
    this.snap0 = this.snap || this.snap0; this.snap = false;
    this.bg = Math.min(1, this.bg + dt * 3);
    // ---- place the 3D: the envelope, the letter, the fins holding whichever one is in hand
    if (this.env.visible) { this.st.put(this.env, this.ep.x, this.ep.y, this.ep.z); apply(this.env, this.ep); }
    const L = this.letter!;
    L.fold(this.fold);
    this.st.put(L.root, this.lp.x, this.lp.y, this.lp.z); apply(L.root, this.lp);
    L.root.visible = !(this.phase === 'arrive' || this.phase === 'sealed');
    // the fins hold whatever is in hand: the envelope, or the letter (by its bottom corners) while you read it
    const holdLetter = this.phase === 'empty' || this.phase === 'read' || (this.phase === 'unfold' && this.pt > 0.3);
    const hx = holdLetter ? this.lp.x : this.ep.x, hy = holdLetter ? this.lp.y : this.ep.y;
    const hw = (holdLetter ? LW * this.lp.s : EW * this.ep.s) / 2, hh = (holdLetter ? LH * this.lp.s : EH * this.ep.s) / 2;
    const hs = Math.max(0.7, holdLetter ? this.lp.s * 0.8 : this.ep.s * 0.8);
    const fk = this.snap0 ? 1 : 1 - Math.exp(-dt * 10);
    this.fins.forEach((f, i) => {
      const side = i ? 1 : -1;
      const fy = hy + hh * (holdLetter ? 0.62 : 0.18) + Math.sin(this.t * 1.6 + i * 0.6) * 1.5;
      const fp = this.finP[i], ft = pose(hx + side * (hw - 5), fy, (holdLetter ? this.lp.z : this.ep.z) + 8, hs);
      toward(fp, ft, fk);
      this.st.put(f, fp.x, fp.y, fp.z);
      f.scale.setScalar(fp.s);
      f.rotation.set(-0.25, side * 0.15, side * 0.5 + Math.sin(this.t * 1.3 + i) * 0.03);
    });
    this.snap0 = false;
    // ---- the planes behind it all: the dark lamp-lit vignette, each parcel's rarity glow
    this.planes.begin();
    this.planes.draw(vignetteOf(), 0, 0, { w: W, h: H, alpha: this.bg * ui.fadeAlpha, back: true });
    // ---- parcels, pearls, crumbs
    this.drawParcels(ui, dt, W, H);
    this.drawBits(dt);
    this.drawPurse(ui, dt, W);
    this.drawFlyers(ui, dt);
    this.planes.end();
    // ---- the words (all floating)
    this.words(ui, W, H);
    for (const f of this.floaters) {
      const age = this.t - f.t0;
      if (age < 0) continue;
      const q = age / 1.1, a = q < 0.7 ? 1 : Math.max(0, 1 - (q - 0.7) / 0.3);
      ui.text(f.text, f.x, f.y - Math.round(easeOutCubic(Math.min(1, q)) * 20), { font: 'body', color: f.col, align: 'center', alpha: a });
    }
    this.floaters = this.floaters.filter((f) => this.t - f.t0 < 1.1);
    if (this.phase !== 'empty' && ui.button('mail:close', 'PUT AWAY', closeR[0], closeR[1], closeR[2], closeR[3], { font: 'body', key: 'Escape', sfx: '' })) close = true;
    if (this.phase === 'empty' && this.pt > 0.6 && ui.button('mail:ok', 'THANKS, MARGE', W / 2 - 70, H - 30, 140, 22, { style: 'gold', font: 'body' })) close = true;
    if (Math.random() < dt * 1.2) ui.bubble(W * (0.2 + Math.random() * 0.6), H + 4, { r: 1 + Math.random() * 1.5, vy: -14, life: 3 });
    return close;
  }

  /** the floating words for the moment: prompts, the chosen parcel, KEEP / SELL, the all-buttons */
  private words(ui: PixelUI, W: number, H: number) {
    if (this.phase === 'sealed') {
      const [sx, sy] = this.sealAt();
      const a = clamp01(this.pt * 2.5);
      const y = this.ep.y + (EH / 2) * this.ep.s * 0.95 + 10;
      ui.wave('BREAK THE SEAL', W / 2, y, { font: 'title', color: '#ffd77a', align: 'center', alpha: a }, 1);
      ui.text(PixelUI.touch ? 'tap to open it' : 'click, or press Enter', W / 2, y + ui.lh('title') + 1, { font: 'small', color: '#d8ccb0', align: 'center', alpha: a * 0.85 });
      ui.hookAt(sx + SR * this.ep.s + 6 + Math.sin(this.t * 4) * 2, sy - 6, 16, a);
    }
    if (this.phase === 'read' && this.pt > 0.3) {
      const a = clamp01((this.pt - 0.3) * 3);
      const y = Math.min(H - 22, this.lp.y + (LH / 2) * this.lp.s + 12);
      ui.wave(this.rereading ? 'BACK TO THE PARCELS' : 'SEE WHAT SHE SENT', W / 2, y, { font: 'title', color: '#ffd77a', align: 'center', alpha: a }, 1);
    }
    if (this.phase !== 'sort') return;
    // the pinned letter: click to read again
    const pw = LW * this.lp.s, ph = LH * this.lp.s;
    const overPin = ui.hover(this.lp.x - pw / 2, this.lp.y - ph / 2, pw, ph);
    if (overPin) {
      ui.text('read again', this.lp.x, this.lp.y + ph / 2 + 4, { font: 'small', color: '#ffd77a', align: 'center' });
      ui.cursor = 'point';
      if (ui.pressed) { this.phase = 'read'; this.pt = 0.2; this.rereading = true; audio.play('page1', { vol: 0.35, dry: true }); return; }
    }
    const live = this.parcels.filter((p) => !p.done && !p.leave);
    const landed = this.visible().filter((p) => p.landed);
    if (!this.sel || this.sel.leave || this.sel.done) this.sel = landed[0] ?? null;
    const p = this.sel;
    const cx = W / 2;
    if (p) {
      const d = ITEMS[p.m.id] ? getItem(p.m.id) : null;
      const col = d ? (d.rarity === 'common' ? '#f4e2b8' : RARITY_COLOR[d.rarity]) : '#cdbb9c';
      let y = 12;
      const name = d ? d.name + (p.m.level > 1 ? ` +${p.m.level - 1}` : '') : 'A soggy parcel';
      ui.wave(name, cx, y, { font: 'title', color: col, align: 'center' }, 1);
      y += ui.lh('title') + 1;
      const kind = d ? (isMaterial(p.m) ? 'MATERIAL' : KIND_LABEL[d.kind] ?? d.kind.toUpperCase()) : 'UNKNOWN';
      const sub = `${d ? d.rarity.toUpperCase() + ' ' : ''}${kind}${p.m.n > 1 ? `  x${p.m.n}` : ''}${p.m.from === 'home' ? '  ·  CARRIED HOME' : ''}`;
      ui.text(sub, cx, y, { font: 'small', color: '#cdbb9c', align: 'center' });
      y += 11;
      if (d?.desc) y += ui.textBox(d.desc, cx - 150, y, 300, { font: 'small', color: '#efe3c6', align: 'center' }) + 4;
      // KEEP / SELL for the chosen parcel
      const v = mailValue(p.m), sellL = `SELL +${v}`;
      const bw1 = 74, bw2 = Math.max(84, ui.measure(sellL, 'body') + 30), gap = 10, bx = cx - (bw1 + gap + bw2) / 2;
      if (ui.button('mail:keep', 'KEEP', bx, y, bw1, 20, { style: 'green', font: 'body', sfx: '' })) this.act(p, 'receive');
      const sx = bx + bw1 + gap;
      if (ui.button('mail:sell', sellL, sx, y, bw2, 20, { style: 'gold', font: 'body', sfx: '' })) this.act(p, 'dispose');
      const tw = ui.measure(sellL, 'body');
      drawTurntable(ui.ctx, propTurntable('pearlCoin', 72), sx + (bw2 + tw) / 2 + 3, y + 4 + ui.liftOff, 12, 12, { t: ui.t, turn: 0.8, alpha: ui.fadeAlpha });
    } else if (!live.length && !this.flyers.length) {
      ui.wave('ALL SORTED!', cx, 18, { font: 'title', color: '#a6f28e', align: 'center' }, 1.2);
      ui.text("the mailbox is empty again", cx, 18 + ui.lh('title') + 2, { font: 'small', color: '#d8ccb0', align: 'center' });
    }
    // more waiting inside the envelope
    const waiting = live.length - this.visible().length;
    if (waiting > 0) ui.text(`${waiting} more inside`, W / 2, H - 14, { font: 'small', color: '#efe3c6', align: 'center' });
    // KEEP ALL / SELL ALL beside the envelope
    if (live.length > 1) {
      const total = live.reduce((a, q) => a + mailValue(q.m), 0);
      const ew = (EW * this.ep.s) / 2 + 14, by = H - 34;
      if (ui.button('mail:keepAll', 'KEEP ALL', W / 2 - ew - 104, by, 104, 22, { style: 'green', font: 'body', sfx: '' })) {
        live.forEach((q, i) => this.act(q, 'receive', i * 0.06, true));
        audio.play('chest_creak', { vol: 0.4, dry: true }); audio.play('bag_zip1', { vol: 0.3, dry: true, delay: 0.1 });
      }
      const sl = `SELL ALL +${total}`, sw = Math.max(110, ui.measure(sl, 'body') + 30);
      if (ui.button('mail:sellAll', sl, W / 2 + ew, by, sw, 22, { style: 'gold', font: 'body', sfx: '' })) {
        live.forEach((q, i) => this.act(q, 'dispose', i * 0.06, true));
        audio.play('coins_many1', { vol: 0.45, dry: true });
      }
    }
  }

  /** the parcels: out of the envelope in an arc, hanging and turning, hover lifts, the chosen one ringed */
  private drawParcels(ui: PixelUI, dt: number, W: number, H: number) {
    const vis = this.phase === 'sort' || this.phase === 'read' ? this.visible() : [];
    if (this.phase === 'sort') for (const [i, p] of vis.entries()) if (p.outAt === Infinity) p.outAt = this.t + 0.1 + i * 0.1;
    const slots = this.slots(vis.length, W, H);
    const mx = this.ep.x, my = this.ep.y - (EH / 2) * this.ep.s * Math.cos(this.ep.rx);
    let hovered: Parcel | null = null;
    const ringOn = this.phase === 'sort' && this.sel && !this.sel.leave ? this.sel : null;
    vis.forEach((p, i) => {
      const [tx, ty] = slots[i];
      if (this.t < p.outAt) { p.obj.removeFromParent(); p.x = mx; p.y = my; return; }
      const k = Math.min(1, (this.t - p.outAt) / 0.55);
      let sc = 1, spinY = 0, z = 20;
      if (!p.landed) {
        const e = easeOutCubic(k);
        p.x = mx + (tx - mx) * e; p.y = my + (ty - my) * e - Math.sin(Math.PI * k) * 46;
        sc = 0.2 + 0.8 * easeOutBack(k); spinY = (1 - e) * Math.PI * 3; z = 20 * e;
        if (k >= 1) {
          p.landed = true;
          audio.play('k_tick2', { vol: 0.25, dry: true, rate: 0.9 + (i % 5) * 0.06 });
          const r = ITEMS[p.m.id] ? getItem(p.m.id).rarity : 'common';
          if (r === 'epic' || r === 'legendary') audio.play('jin_good', { vol: 0.25, dry: true });
          ui.splash(p.x, p.y, 3);
        }
      } else {
        const kk = 1 - Math.exp(-dt * 10);
        p.x += (tx - p.x) * kk; p.y += (ty - p.y) * kk;
      }
      const over = this.phase === 'sort' && p.landed && ui.hover(p.x - 28, p.y - 28, 56, 56);
      if (over) hovered = p;
      p.hov += ((over ? 1 : 0) - p.hov) * Math.min(1, dt * 14);
      p.sel += ((ringOn === p ? 1 : 0) - p.sel) * Math.min(1, dt * 12);
      const bobY = Math.sin(this.t * 1.7 + i * 1.3) * 2;
      this.st.put(p.obj, p.x, p.y + bobY - p.hov * 3, z + p.hov * 40 + p.sel * 16);
      p.obj.scale.setScalar(sc * (1 + p.hov * 0.16 + p.sel * 0.08));
      p.spin.rotation.set(-0.15 - p.hov * 0.2, spinY + Math.sin(this.t * 0.8 + i * 1.7) * 0.5 + p.hov * Math.sin(this.t * 3) * 0.2, Math.sin(this.t * 1.1 + i) * 0.05);
      // the rarity light behind it, sparkles on the rare ones, the stack count
      const d = ITEMS[p.m.id] ? getItem(p.m.id) : null;
      const col = d ? RARITY_COLOR[d.rarity] : '#cdbb9c';
      const gs = 66 + p.hov * 14 + p.sel * 8;
      this.planes.draw(glowOf(col), p.x - gs / 2, p.y - gs / 2 + bobY, { w: gs, h: gs, alpha: (0.55 + p.hov * 0.35) * sc * ui.fadeAlpha });
      if (this.phase !== 'sort') return;
      if (d && (d.rarity === 'rare' || d.rarity === 'epic' || d.rarity === 'legendary')) {
        for (let s = 0; s < 2; s++) {
          const a = this.t * 1.4 + s * Math.PI + i, tw = 0.5 + 0.5 * Math.sin(this.t * 5 + s * 2 + i);
          ui.ctx.save(); star4(ui.ctx, p.x + Math.cos(a) * 19, p.y + bobY + Math.sin(a) * 13, 1 + 2 * tw, '#ffffff', tw * 0.9 * ui.fadeAlpha); ui.ctx.restore();
        }
      }
      if (p.m.n > 1) ui.text(`x${p.m.n}`, p.x + 20, p.y + 10 + bobY, { font: 'body', color: '#efe3c6', align: 'right' });
      if (over && ringOn !== p) ui.text(d ? d.name : p.m.id, p.x, p.y - 38 + bobY, { font: 'small', color: d && d.rarity !== 'common' ? col : '#efe3c6', align: 'center' });
    });
    if (hovered) { ui.cursor = 'point'; if (ui.pressed && this.sel !== hovered) { this.sel = hovered; audio.play('k_tick2', { vol: 0.3, dry: true, rate: 1.2 }); } }
    // the halo ring around the chosen parcel
    if (ringOn && ringOn.landed) {
      this.st.put(this.ring, ringOn.x, ringOn.y + 12 + Math.sin(this.t * 1.7) * 1.5, 10);
      this.ring.scale.setScalar(27 * (0.8 + 0.2 * ringOn.sel));
      this.ring.rotation.set(1.25, 0, this.t * 0.8);
    } else this.ring.removeFromParent();
    // leaving parcels: KEEP drops away to the chest (bottom left), SELL swells, spins and bursts into pearls
    for (const p of this.parcels) {
      if (!p.leave || p.done) continue;
      const lk = (this.t - p.leave.t0) / (p.leave.kind === 'receive' ? 0.5 : 0.42);
      if (lk < 0) continue;
      if (lk >= 1) { this.commit(p); continue; }
      if (p.leave.kind === 'receive') {
        const e = lk * lk;
        const x = p.leave.x + (-30 - p.leave.x) * e, y = p.leave.y + (H + 30 - p.leave.y) * e - Math.sin(Math.PI * lk) * 30;
        this.st.put(p.obj, x, y, 30);
        p.obj.scale.setScalar(1 - 0.7 * e);
        p.spin.rotation.y += dt * 9;
      } else {
        const sw = lk < 0.35 ? 1 + 0.35 * easeOutBack(lk / 0.35) : 1.35 * (1 - easeInOut((lk - 0.35) / 0.65));
        this.st.put(p.obj, p.leave.x, p.leave.y, 40);
        p.obj.scale.setScalar(Math.max(0.01, sw));
        p.spin.rotation.y += dt * 22;
        if (!p.leave.paid && lk > 0.3) {
          p.leave.paid = true;
          const v = mailValue(p.m), n = Math.min(10, Math.max(1, v));
          for (let j = 0; j < n; j++) {
            const o = hudModel('pearlCoin');
            this.flyers.push({ obj: o, x0: p.leave.x + ((j * 7) % 9) - 4, y0: p.leave.y - ((j * 5) % 7), t0: this.t + j * 0.045, dur: 0.6 + ((j * 13) % 7) * 0.04, v: v / n, arc: 40 + ((j * 11) % 5) * 9 });
          }
          ui.splash(p.leave.x, p.leave.y, 5);
        }
      }
    }
  }

  /** seal halves and wax crumbs tumbling down out of shot */
  private drawBits(dt: number) {
    for (const b of this.bits) {
      b.life -= dt;
      b.vy += 520 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.obj.rotation.x += b.sx * dt; b.obj.rotation.y += b.sy * dt;
      this.st.put(b.obj, b.x, b.y, b.z);
      if (b.life <= 0) b.obj.removeFromParent();
    }
    this.bits = this.bits.filter((b) => b.life > 0);
  }
  /** the purse: a live 3D pearl coin turning top right, the count beside it in gold (pops as pearls land) */
  private drawPurse(ui: PixelUI, dt: number, W: number) {
    if (this.phase !== 'sort') { this.purseObj.removeFromParent(); return; }
    this.bump = Math.max(0, this.bump - dt * 4);
    const x = W - 22, y = 22;
    this.purseAt = [x, y];
    this.st.put(this.purseObj, x, y, 30);
    this.purseObj.scale.setScalar(22 * (1 + this.bump * 0.25));
    this.purseObj.rotation.set(0.15, this.t * 1.3 + this.bump * 2, 0);
    const b = this.bump;
    ui.text(String(Math.round(this.purse)), x - 16, y - Math.round(ui.cap('title') / 2), { font: 'title', align: 'right', color: b > 0.5 ? '#fff4c0' : '#ffd77a', scale: 1 + b * 0.2, glow: b > 0.05 ? '#ffd77a' : undefined, glowA: b * 0.6 });
    ui.text('PEARLS', x - 16, y + Math.round(ui.cap('title') / 2) + 4, { font: 'small', align: 'right', color: '#d8ccb0' });
  }
  /** pearls arcing from a sold parcel into the purse; each one lands with a tick and bumps the count */
  private drawFlyers(ui: PixelUI, dt: number) {
    void dt;
    const [tx, ty] = this.purseAt;
    for (const f of this.flyers) {
      const k = (this.t - f.t0) / f.dur;
      if (k < 0) { f.obj.removeFromParent(); continue; }
      if (k >= 1) {
        f.obj.removeFromParent();
        if (f.v > 0) { this.purse += f.v; f.v = 0; this.bump = 1; audio.play('coin', { vol: 0.16, dry: true, rate: 1.1 + (Math.round(this.purse) % 7) * 0.04 }); ui.splash(tx, ty, 2); }
        continue;
      }
      const e = easeInOut(k);
      this.st.put(f.obj, f.x0 + (tx - f.x0) * e, f.y0 + (ty - f.y0) * e - Math.sin(Math.PI * k) * f.arc, 60);
      f.obj.scale.setScalar(10);
      f.obj.rotation.set(0.3, this.t * 9 + f.arc, 0);
    }
    this.flyers = this.flyers.filter((f) => this.t - f.t0 < f.dur + 0.02);
    if (!this.flyers.length && !this.parcels.some((p) => p.leave && !p.done)) this.purse = pearls();
  }
}
