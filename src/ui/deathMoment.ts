// v8h R10 THE DEATH MOMENT: when the blobfish falls, the world slows and drains of colour (the screen does that:
// timeScale + POST.uDesat), a dark band fades in across the middle of the screen, and LOST AT SEA rises out of it
// slowly in large deep-red Alagard, letter-spaced, then holds; under it, faint, what took you. Heavy, quiet sound:
// a low underwater boom on the fall, a slow toll as the words come, the rumble of the deep.
//
//   const dm = new DeathMoment('Taken by The Harpoon King');
//   each frame (real seconds since the fall) on the HUD's PixelUI:   dm.draw(ui, rt)
//   dm.done(rt) -> true once the words have held long enough;  dm.skippable(rt) -> a press may cut it short
//   dm.dispose() when it is over (the 3D blobfish and the band leave the HUD's layer)
//
// The veil and the band are planes BEHIND a little 3D stage, so a live blobfish (belly up, drained of colour, its
// fins limp) sinks slowly down through the band, behind the words, and out into the dark.
import * as THREE from 'three';
import type { PixelUI } from './pixel/ui';
import { audio } from '../audio/audio';
import { UiStage, PlanePool } from './obj/stage';
import { solid } from './obj/plates';
import { BlobModel } from '../player/blobModel';
import { retro } from '../gfx/retro';

const STILL = { disp(_a: number, out: { x: number; y: number }) { out.x = 0; out.y = 0; return out; } };
let bandCv: HTMLCanvasElement | null = null;
/** the band's feathered vertical profile (stretched across the screen) */
function band() {
  if (!bandCv) {
    bandCv = document.createElement('canvas'); bandCv.width = 4; bandCv.height = 128;
    const c = bandCv.getContext('2d')!, g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(4,1,6,0)'); g.addColorStop(0.3, 'rgba(4,1,6,0.82)'); g.addColorStop(0.5, 'rgba(4,1,6,0.9)'); g.addColorStop(0.7, 'rgba(4,1,6,0.82)'); g.addColorStop(1, 'rgba(4,1,6,0)');
    c.fillStyle = g; c.fillRect(0, 0, 4, 128);
  }
  return bandCv;
}

const WORD = 'LOST AT SEA';
const BAND_IN = 0.45, WORD_IN = 1.0, WORD_FULL = 3.1, HOLD_END = 5.6;

export class DeathMoment {
  private cues = new Set<string>();
  private st: UiStage | null = null;
  private planes: PlanePool | null = null;
  private blob: BlobModel | null = null;
  private failed = false;
  private last = -1;
  private vel = new THREE.Vector2();
  constructor(private cause?: string) {}
  dispose() { this.blob?.root.removeFromParent(); this.planes?.clear(); this.st?.detach(); }

  /** the sinking blobfish: belly up, colour drained, drifting down through the band */
  private sink(ui: PixelUI, rt: number, cy: number, bh: number) {
    if (!this.blob && !this.failed) {
      try {
        const m = new BlobModel({ weapon: 'toothpick', armor: 'none', hat: 'none', back: 'none' });
        m.weaponVisible = false;
        m.play('die', true);
        m.setExpression('dead');
        const grey = new THREE.Color('#a29eaa');
        m.root.traverse((ob) => {
          const me = ob as THREE.Mesh; if (!me.isMesh) return;
          const one = (mt: THREE.Material) => { const c = mt.clone() as THREE.MeshStandardMaterial; if (c.color) c.color.lerp(grey, 0.7); retro(c, { snap: 0 }); return c; };
          me.material = Array.isArray(me.material) ? me.material.map(one) : one(me.material);
        });
        m.root.userData.noPixel = true;
        m.root.userData.noInk = true;
        this.blob = m;
      } catch (e) { this.failed = true; console.warn('[death] blob failed', e); }
    }
    const m = this.blob; if (!m || !this.st) return;
    const dt = this.last < 0 ? 0 : Math.max(0, Math.min(0.1, rt - this.last));
    this.last = rt;
    const k = Math.min(1, rt / HOLD_END);
    const x = ui.w / 2 + Math.sin(rt * 0.7) * 14 * (1 - k * 0.6), y = cy - bh * 1.5 + bh * 2.7 * (1 - (1 - k) ** 1.6);
    m.root.scale.setScalar(Math.max(26, ui.h * 0.085));
    m.root.rotation.set(0.2, -0.5 + Math.sin(rt * 0.5) * 0.3, Math.sin(rt * 0.8) * 0.25);
    m.bloat = 0.5 + k * 0.5;
    m.update(dt, { sb: STILL, swim: 0, time: rt, vel: this.vel });
    this.st.put(m.root, x, y, 60);
  }
  skippable(rt: number) { return rt > WORD_FULL - 0.4; }
  done(rt: number) { return rt > HOLD_END; }

  private cue(id: string, at: number, rt: number, fn: () => void) { if (rt >= at && !this.cues.has(id)) { this.cues.add(id); fn(); } }

  draw(ui: PixelUI, rt: number) {
    // ---- sound: the fall, the toll, the deep
    this.cue('fall', 0, rt, () => { audio.play('boom_uw1', { vol: 0.5, rate: 0.55, dry: true }); audio.play('heartbeat1', { vol: 0.35, rate: 0.6, dry: true }); });
    this.cue('toll', WORD_IN, rt, () => { audio.play('k_bong', { vol: 0.45, rate: 0.5, dry: true }); audio.play('uw_rumble1', { vol: 0.4, rate: 0.6, dry: true }); });
    this.cue('toll2', WORD_FULL + 0.2, rt, () => audio.play('k_bong', { vol: 0.22, rate: 0.42, dry: true }));

    const c = ui.ctx, W = ui.w, H = ui.h;
    const ss = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
    // ---- a slow dark veil over everything, then the band across the middle (feathered top and bottom): planes
    //      behind the 3D stage, so the sinking blobfish passes in front of them and behind the words
    if (!this.st) { this.st = new UiStage({ key: 1.6, fill: 0.4 }); this.planes = new PlanePool(this.st); }
    this.st.attach(ui);
    const P = this.planes!;
    const ba = ss(BAND_IN, BAND_IN + 1.3, rt);
    const cy = Math.round(H * 0.5), bh = Math.round(H * 0.24);
    P.begin();
    P.draw(solid('#050208'), 0, 0, { w: W, h: H, alpha: 0.35 * ss(0, 2.4, rt), back: true });
    P.draw(band(), 0, cy - bh, { w: W, h: bh * 2, alpha: ba });
    P.end();
    this.sink(ui, rt, cy, bh);

    // ---- the words: deep red, wide-tracked, rising out of the band and settling, then holding (a slow breath)
    const wa = ss(WORD_IN, WORD_FULL, rt);
    if (wa > 0.001) {
      const font = 'title' as const;
      const scale = Math.max(2, Math.min(3.2, (W / 640) * 2.6));
      const track = 3 * scale;
      const letters = [...WORD];
      const ws = letters.map((ch) => (ch === ' ' ? ui.measure('I', font) * 1.6 : ui.measure(ch, font)) * scale);
      const total = ws.reduce((a, b) => a + b, 0) + track * (letters.length - 1);
      const settle = 1 - ss(WORD_IN, WORD_FULL + 0.6, rt);
      const breathe = 1 + Math.sin(Math.max(0, rt - WORD_FULL) * 0.9) * 0.006;
      const s2 = scale * (1 + settle * 0.06) * breathe;
      let x = W / 2 - (total * s2) / scale / 2;
      const y = cy - (ui.cap(font) * s2) / 2 + settle * 6;
      letters.forEach((ch, i) => {
        const w = (ws[i] * s2) / scale;
        if (ch !== ' ') {
          // each letter comes up a breath after the one before it
          const la = ss(WORD_IN + i * 0.07, WORD_FULL + i * 0.07, rt);
          ui.text(ch, x + w / 2, y, { font, color: '#a8221c', align: 'center', scale: s2, alpha: la, glow: '#ff2a1a', glowA: 0.18 * la, bold: true });
        }
        x += w + (track * s2) / scale;
      });
      // a hairline of dried blood-red either side, drawn outward with the words
      const lw = (total * s2) / scale / 2 + 18;
      c.save();
      c.globalAlpha = 0.5 * wa;
      const lg = c.createLinearGradient(W / 2 - lw - 60, 0, W / 2 + lw + 60, 0);
      lg.addColorStop(0, 'rgba(120,20,16,0)'); lg.addColorStop(0.2, 'rgba(150,28,22,0.9)'); lg.addColorStop(0.8, 'rgba(150,28,22,0.9)'); lg.addColorStop(1, 'rgba(120,20,16,0)');
      c.fillStyle = lg;
      const ly = Math.round(cy + (ui.cap(font) * s2) / 2 + 8);
      c.fillRect(W / 2 - (lw + 60) * wa, ly, (lw + 60) * 2 * wa, 1);
      c.restore();
      // what took you, faint and small under the line
      if (this.cause) ui.text(this.cause.toLowerCase(), W / 2, ly + 8, { font: 'small', color: '#b8aca0', align: 'center', alpha: 0.75 * ss(WORD_FULL - 0.3, WORD_FULL + 1.2, rt) });
    }
  }
}
