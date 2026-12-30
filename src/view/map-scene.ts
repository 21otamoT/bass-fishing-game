import * as Phaser from 'phaser';
import { FIELD, PX_PER_M, hourAt } from '../sim/data';
import type { Game } from '../sim/game';
import { FISH_REACH, LAKE_H, LAKE_W, PLACES } from '../sim/lake';
import { clamp, lerp } from '../sim/util';
import { paintLake } from './map-art';

/** 地図の絵の、1mあたりの画素数。画面の座標も同じ単位にする */
const PX = 6;
/** 魚探が届く距離(m) */
const SONAR = 21;

/** 湖を真上から見て、ボートを走らせる画面 */
export class MapScene extends Phaser.Scene {
  private boatImg!: Phaser.GameObjects.Image;
  private under!: Phaser.GameObjects.Graphics;
  private over!: Phaser.GameObjects.Graphics;
  private tint!: Phaser.GameObjects.Rectangle;
  private wake: { x: number; y: number; age: number; a: number }[] = [];
  private labels: Phaser.GameObjects.Text[] = [];
  private focus = { x: 0, y: 0 };
  private shown = false;
  private built = false;

  constructor(private game_: Game) {
    super({ key: 'map', active: true });
  }

  show(game: Game) {
    this.game_ = game;
    this.wake = [];
    this.focus = { x: game.boat.x * PX, y: game.boat.y * PX };
  }

  setShown(on: boolean) {
    if (this.shown === on) return;
    this.shown = on;
    if (!this.built) return;
    this.scene.setVisible(on);
    if (on) {
      this.focus = { x: this.game_.boat.x * PX, y: this.game_.boat.y * PX };
      this.cameras.main.fadeIn(260, 12, 58, 68);
    }
  }

  create() {
    const canvas = document.createElement('canvas');
    paintLake(canvas, this.game_.lake, PX);
    this.textures.addCanvas('lakeMap', canvas);
    this.add.image(0, 0, 'lakeMap').setOrigin(0, 0);
    this.under = this.add.graphics();
    this.boatImg = this.add.image(0, 0, 'boatTop').setScale(0.5);
    this.over = this.add.graphics();
    this.tint = this.add.rectangle(-900, -900, LAKE_W * PX + 1800, LAKE_H * PX + 1800, 0x3a2350).setOrigin(0, 0).setAlpha(0);
    for (const p of PLACES) {
      const t = this.add.text(p.x * PX, p.y * PX, p.name, {
        fontFamily: "'Zen Kaku Gothic New', 'Hiragino Kaku Gothic ProN', sans-serif", fontStyle: '700', fontSize: '26px', color: '#fff8e6', stroke: '#0b2f36', strokeThickness: 7, resolution: 2,
      });
      this.labels.push(t.setOrigin(0.5, 0.5).setAlpha(0.95));
    }
    void document.fonts?.ready.then(() => this.labels.forEach((t) => t.updateText()));
    this.built = true;
    this.scene.setVisible(this.shown);
  }

  screenToMeters(px: number, py: number) {
    const cam = this.cameras.main;
    const dpr = this.scale.width / (this.scale.canvas.clientWidth || 1);
    const p = cam.getWorldPoint(px * dpr, py * dpr);
    return { x: p.x / PX, y: p.y / PX };
  }

  update(_time: number, delta: number) {
    if (!this.shown) return;
    const dt = Math.min(delta / 1000, 0.1);
    const { boat, time, weather, phase } = this.game_;
    this.boatImg.setPosition(boat.x * PX, boat.y * PX).setRotation(boat.heading);
    this.moveCamera(dt);
    this.drawUnder(dt);
    this.drawOver();
    const h = hourAt(time);
    const grey = weather.dimAllDay ? 0.12 : 0;
    this.tint.setFillStyle(h > 15 ? 0x5a2c48 : 0x4d6470).setAlpha(Math.max(grey, clamp((h - 15) / 3) * 0.34));
    // 近づいたら名前を消し、魚探の魚を見えるようにする
    for (const t of this.labels) {
      const far = clamp((Math.hypot(t.x / PX - boat.x, t.y / PX - boat.y) - 26) / 8);
      t.setAlpha(far * (phase === 'face' ? 0.4 : 0.95));
    }
  }

  private moveCamera(dt: number) {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    const dpr = width / (this.scale.canvas.clientWidth || 1);
    // 画面を湖で埋め、狭い画面ではボートのまわりを大きく映す
    cam.setZoom(Math.max(width / (LAKE_W * PX), height / (LAKE_H * PX), (3 * dpr) / PX));
    const { boat } = this.game_;
    const k = 1 - Math.exp(-dt * 4);
    this.focus.x = lerp(this.focus.x, (boat.x + Math.cos(boat.heading) * boat.speed * 0.8) * PX, k);
    this.focus.y = lerp(this.focus.y, (boat.y + Math.sin(boat.heading) * boat.speed * 0.8) * PX, k);
    const halfW = width / cam.zoom / 2;
    const halfH = height / cam.zoom / 2;
    cam.centerOn(clamp(this.focus.x, halfW, Math.max(halfW, LAKE_W * PX - halfW)), clamp(this.focus.y, halfH, Math.max(halfH, LAKE_H * PX - halfH)));
  }

  private drawUnder(dt: number) {
    const g = this.under.clear();
    const { boat, fish, time } = this.game_;
    const last = this.wake[this.wake.length - 1];
    if (boat.speed > 1.5 && (!last || Math.hypot(last.x - boat.x, last.y - boat.y) > 0.7)) this.wake.push({ x: boat.x, y: boat.y, a: boat.heading, age: 0 });
    for (const w of this.wake) {
      w.age += dt;
      const fade = 1 - w.age / 1.8;
      const spread = 1.2 + w.age * 1.7;
      g.fillStyle(0xffffff, 0.5 * Math.max(0, fade));
      for (const s of [-1, 1]) g.fillCircle((w.x - Math.cos(w.a) * 2.6 - Math.sin(w.a) * spread * s) * PX, (w.y - Math.sin(w.a) * 2.6 + Math.cos(w.a) * spread * s) * PX, 2.4 + w.age * 1.5);
    }
    this.wake = this.wake.filter((w) => w.age < 1.8);

    // 魚探に映った魚。近いほどはっきり見える
    const t = this.time.now / 1000;
    for (const f of fish) {
      if (f.awayUntil > time) continue;
      const home = this.game_.homeOf(f);
      const x = home.x + Math.sin(t * 0.5 + f.id) * 0.7;
      const y = home.y + Math.cos(t * 0.4 + f.id * 2) * 0.5;
      const near = clamp((SONAR - Math.hypot(x - boat.x, y - boat.y)) / 6);
      if (!near) continue;
      const a = Math.cos(t * 0.5 + f.id) > 0 ? 0.3 : Math.PI - 0.3;
      const len = (0.7 + f.lengthCm / 24) * PX;
      const cx = x * PX;
      const cy = y * PX;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const at = (u: number, v: number) => [cx + (cos * u - sin * v) * len, cy + (sin * u + cos * v) * len] as const;
      g.fillStyle(0xfff3b0, 0.95 * near);
      const [ax, ay] = at(1, 0);
      const [bx, by] = at(0.1, 0.4);
      const [dx, dy] = at(0.1, -0.4);
      const [ex, ey] = at(-0.8, 0);
      g.fillTriangle(ax, ay, bx, by, dx, dy).fillTriangle(bx, by, dx, dy, ex, ey);
      const [px, py] = at(-1.3, 0.35);
      const [qx, qy] = at(-1.3, -0.35);
      g.fillTriangle(ex + (ax - ex) * 0.08, ey + (ay - ey) * 0.08, px, py, qx, qy);
    }
    g.lineStyle(1.5, 0xffffff, 0.22).strokeCircle(boat.x * PX, boat.y * PX, SONAR * PX);
  }

  private drawOver() {
    const g = this.over.clear();
    const { boat, phase } = this.game_;
    if (phase === 'drive' && boat.target) {
      const pulse = 1 + 0.15 * Math.sin(this.time.now / 160);
      g.lineStyle(3, 0xe8452c, 0.95).strokeCircle(boat.target.x * PX, boat.target.y * PX, 9 * pulse);
      g.fillStyle(0xe8452c).fillCircle(boat.target.x * PX, boat.target.y * PX, 3);
    }
    if (phase !== 'face') return;
    const { face } = this.game_;
    const { meters, ok } = this.game_.reach();
    const cos = Math.cos(face);
    const sin = Math.sin(face);
    const at = (along: number, side: number) => new Phaser.Math.Vector2((boat.x + cos * along - sin * side) * PX, (boat.y + sin * along + cos * side) * PX);
    const from = (FIELD.pickupX - FIELD.boatX) / PX_PER_M;
    const to = Math.max(from, meters);
    const color = ok ? 0xe8452c : 0x5b6570;
    g.fillStyle(color, 0.22).fillPoints([at(from, -FISH_REACH), at(to, -FISH_REACH), at(to, FISH_REACH), at(from, FISH_REACH)], true);
    g.lineStyle(3, color, 0.9).strokePoints([at(from, -FISH_REACH), at(to, -FISH_REACH), at(to, FISH_REACH), at(from, FISH_REACH)], true);
    g.lineStyle(4, color, 1).lineBetween(at(from, 0).x, at(from, 0).y, at(to - 1, 0).x, at(to - 1, 0).y);
    const [tip, l, r] = [at(to, 0), at(to - 2.6, 1.6), at(to - 2.6, -1.6)];
    g.fillStyle(color).fillTriangle(tip.x, tip.y, l.x, l.y, r.x, r.y);
  }
}
