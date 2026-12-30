import * as Phaser from 'phaser';
import { FIELD, PX_PER_M, bottomDepth, hourAt, type LureId } from '../sim/data';
import type { Bass } from '../sim/bass';
import { TENSION } from '../sim/fight';
import type { Game } from '../sim/game';
import { castVelocity } from '../sim/lure';
import { clamp, lerp } from '../sim/util';
import { ART_SCALE, BASS_BODY_WIDTH, createArt } from './art';

const LEFT = -500;
const RIGHT = 2700;
const HAND = { x: 146, y: -112 };
const LURE_COLOR: Record<LureId, number> = { topwater: 0x3d8f6a, spinnerbait: 0xf6d46a, crankbait: 0xe8452c, jig: 0x23403a, worm: 0xa45fae };

interface BassView {
  root: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Image;
  tail: Phaser.GameObjects.Image;
  clarity: number;
  flip: number;
}

/** 釣り場を描く。Game の状態を読むだけで、書き換えない。 */
export class LakeScene extends Phaser.Scene {
  private shown = true;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private bassViews = new Map<number, BassView>();
  private weeds: { img: Phaser.GameObjects.Image; phase: number }[] = [];
  private lureImg!: Phaser.GameObjects.Image;
  private back!: Phaser.GameObjects.Graphics;
  private front!: Phaser.GameObjects.Graphics;
  private skies!: Record<'morning' | 'noon' | 'evening' | 'grey', Phaser.GameObjects.Image>;
  private sun!: Phaser.GameObjects.Image;
  private water!: Phaser.GameObjects.Image;
  private rays: Phaser.GameObjects.Image[] = [];
  private clouds: Phaser.GameObjects.Image[] = [];
  private dusk!: Phaser.GameObjects.Rectangle;
  /** 釣り場ごとに作り直すもの */
  private terrain: Phaser.GameObjects.GameObject[] = [];
  private ready = false;
  private ripples: { x: number; age: number; size: number }[] = [];
  private drops: { x: number; y: number; vx: number; vy: number; age: number }[] = [];
  private focusX = 300;
  private time0 = 0;

  constructor(private game_: Game) {
    super('lake');
  }

  setShown(on: boolean) {
    if (this.shown === on) return;
    this.shown = on;
    if (!this.ready) return;
    this.scene.setVisible(on);
    if (on) this.cameras.main.fadeIn(260, 12, 58, 68);
  }

  /** 新しい1日や、移った先の釣り場を表示する */
  show(game: Game) {
    this.game_ = game;
    this.focusX = 0;
    if (this.ready) this.buildSpot();
  }

  create() {
    createArt(this);
    const width = RIGHT - LEFT;
    const sky = (key: string) => {
      const img = this.add.image(LEFT, 0, key).setOrigin(0, 1);
      img.displayWidth = width;
      return img;
    };
    this.skies = { morning: sky('skyMorning'), noon: sky('skyNoon'), evening: sky('skyEvening'), grey: sky('skyGrey') };
    this.sun = this.add.image(760, -190, 'sun').setScale(ART_SCALE).setScrollFactor(0.25, 1);
    for (const [x, y, s] of [[180, -300, 0.9], [900, -350, 0.7], [1300, -270, 0.55], [520, -520, 1.1]]) {
      this.clouds.push(this.add.image(x, y, 'cloud').setScale(ART_SCALE * s).setScrollFactor(0.2, 1).setAlpha(0.9));
    }
    for (let i = -1; i < 3; i++) this.add.image(i * 1000, 2, 'hillsFar').setOrigin(0, 1).setScale(ART_SCALE).setScrollFactor(0.3, 1);
    for (let i = -1; i < 4; i++) this.add.image(i * 1000 - 300, 3, 'hillsNear').setOrigin(0, 1).setScale(ART_SCALE, ART_SCALE * 0.62).setScrollFactor(0.5, 1);
    this.water = this.add.image(LEFT, 0, 'water').setOrigin(0, 0);
    this.water.setDisplaySize(width, 380);
    this.back = this.add.graphics().setDepth(3);
    for (let x = 300; x < 2100; x += 230) this.rays.push(this.add.image(x, 0, 'ray').setOrigin(0.5, 0).setScale(ART_SCALE * (0.8 + ((x * 7) % 5) / 10), ART_SCALE * 0.9).setDepth(1));
    this.lureImg = this.add.image(0, 0, 'lure-spinnerbait').setScale(ART_SCALE * 0.62).setDepth(7);
    this.add.image(-102, -66, 'boatSide').setOrigin(0, 0).setScale(ART_SCALE).setDepth(8.4);
    this.add.image(104, -42, 'angler').setOrigin(0.5, 1).setScale(ART_SCALE * 0.94).setDepth(8.5);
    this.dusk = this.add.rectangle(LEFT, -1600, width, 3200, 0x3a2350).setOrigin(0, 0).setDepth(8.8).setAlpha(0);
    this.front = this.add.graphics().setDepth(9);
    this.buildSpot();
    this.ready = true;
    this.scene.setVisible(this.shown);
    this.resize();
    this.scale.on('resize', () => this.resize());
  }

  update(time: number, delta: number) {
    this.time0 = time / 1000;
    const dt = Math.min(delta / 1000, 0.1);
    if (!this.shown) return;
    this.drawBass(dt);
    this.drawLure();
    this.lightSky();
    const sway = this.game_.weather.id === 'windy' ? 0.13 : 0.07;
    for (const w of this.weeds) w.img.rotation = Math.sin(this.time0 * 0.9 + w.phase) * sway;
    this.moveCamera(dt);
    this.drawEffects(dt);
  }

  splash(x: number, power: number) {
    this.ripples.push({ x, age: 0, size: 30 + 70 * power });
    const n = Math.round(6 + 14 * power);
    for (let i = 0; i < n; i++) this.drops.push({ x, y: -2, vx: (Math.random() - 0.5) * 170 * (0.5 + power), vy: -(70 + Math.random() * 190) * (0.5 + power * 0.6), age: 0 });
  }

  shake(power: number) {
    if (!this.calm) this.cameras.main.shake(160, 0.006 * power);
  }

  screenToWorld(px: number, py: number) {
    const cam = this.cameras.main;
    const dpr = this.scale.width / (this.scale.canvas.clientWidth || 1);
    return cam.getWorldPoint(px * dpr, py * dpr);
  }

  private resize() {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    cam.setZoom(Math.min(height / 590, width / 600));
    const viewH = height / cam.zoom;
    for (const s of Object.values(this.skies)) s.displayHeight = Math.max(560, viewH);
  }

  private moveCamera(dt: number) {
    const g = this.game_;
    const cam = this.cameras.main;
    const viewW = this.scale.width / cam.zoom;
    const viewH = this.scale.height / cam.zoom;
    // 横長では、左上の文字に釣り人が隠れないよう左に余白を取る
    const labels = (190 * viewW) / (this.scale.canvas.clientWidth || viewW) - 74;
    let want = viewW / 2 - (viewW > viewH ? Math.max(150, labels) : 0);
    if (g.phase === 'charge') want = Math.max(want, g.landingX + 170 - viewW / 2);
    else if (g.lure && g.phase !== 'caught') want = Math.max(want, g.lure.x + viewW * 0.08);
    this.focusX = lerp(this.focusX, want, 1 - Math.exp(-dt * (g.phase === 'fly' || g.phase === 'charge' ? 9 : 4)));
    // 横長では水底まで、縦長では空と水を広く見せる
    const cy = viewH < 660 ? 92 : lerp(92, 60, clamp((viewH - 660) / 500));
    cam.centerOn(this.focusX, cy);
  }

  /** 時刻と天気に合わせて、空と水の色を変える */
  private lightSky() {
    const { time, weather } = this.game_;
    const h = hourAt(time);
    const morning = 1 - clamp((h - 7.5) / 2.5);
    const evening = clamp((h - 14.5) / 2);
    const cloudy = weather.id === 'cloudy' || weather.id === 'afterRain';
    this.skies.noon.setAlpha(1 - morning);
    this.skies.evening.setAlpha(evening);
    this.skies.grey.setAlpha(cloudy ? 0.8 - 0.3 * evening : 0);
    const arc = Math.sin(((h - 5) / 13) * Math.PI);
    this.sun.setPosition(620 + (h - 5) * 22, -120 - 190 * arc).setAlpha(cloudy ? 0.25 : 1);
    this.water.setTint(weather.id === 'afterRain' ? 0xd9b98a : weather.id === 'sunny' ? 0xffffff : 0xdfe6cf);
    for (const r of this.rays) r.setAlpha(cloudy ? 0.12 : 1 - 0.55 * evening);
    this.dusk.setAlpha(clamp((h - 15.5) / 2.5) * 0.32);
    if (weather.id === 'windy') for (const [i, c] of this.clouds.entries()) c.x = ((c.x + 0.25 + i * 0.05 + 300) % 1900) - 300;
  }

  private buildSpot() {
    for (const o of this.terrain) o.destroy();
    this.terrain = [];
    this.weeds = [];
    for (const v of this.bassViews.values()) v.root.destroy();
    this.bassViews.clear();
    this.ripples = [];
    this.drops = [];
    const { spot } = this.game_;
    const keep = <T extends Phaser.GameObjects.GameObject>(o: T) => {
      this.terrain.push(o);
      return o;
    };
    for (const [x, s] of spot.logs) keep(this.add.image(x, bottomDepth(spot, x) + 12, 'log').setOrigin(0.5, 1).setScale(ART_SCALE * s).setDepth(2));
    for (const x of spot.trunks) {
      const floor = bottomDepth(spot, x) + 14;
      const img = keep(this.add.image(x, floor, 'trunk').setOrigin(0.5, 1).setDepth(2));
      img.setScale(ART_SCALE * (x % 20 ? -1.05 : 1.05), 1);
      img.displayHeight = floor + 34 + (Math.abs(x) % 7) * 9;
    }
    for (const [x, s] of spot.rocks) keep(this.add.image(x, bottomDepth(spot, x) + 8, 'rock').setOrigin(0.5, 1).setScale(ART_SCALE * s).setDepth(2));
    this.addGround(keep(this.add.graphics().setDepth(4)));
    for (const [from, to] of spot.weeds) this.addWeeds(from, to);
  }

  private addGround(g: Phaser.GameObjects.Graphics) {
    const { spot } = this.game_;
    const shape = (offset: number, color: number) => {
      const pts = [new Phaser.Math.Vector2(LEFT, 1400)];
      for (let x = LEFT; x <= RIGHT; x += 12) pts.push(new Phaser.Math.Vector2(x, bottomDepth(spot, x) + offset + Math.sin(x / 31) * 2));
      pts.push(new Phaser.Math.Vector2(RIGHT, 1400));
      g.fillStyle(color).fillPoints(pts, true);
    };
    shape(0, 0x9a8a58);
    shape(7, 0x6d6040);
    shape(34, 0x4a4431);
    shape(90, 0x37342a);
    // 陸になっている所には草を生やす
    g.fillStyle(0x5f9a4a);
    for (let x = LEFT; x < RIGHT; x += 7) {
      const y = bottomDepth(spot, x);
      if (y < -6) g.fillTriangle(x - 5, y + 6, x + 5, y + 6, x + ((x * 13) % 7), y - 14 - Math.abs((x * 31) % 12));
    }
  }

  private addWeeds(from: number, to: number) {
    const { spot } = this.game_;
    let i = 0;
    for (let x = from - 10; x <= to; x += 13, i++) {
      if (i % 9 === 6) continue;
      const img = this.add.image(x, bottomDepth(spot, x) + 8, `weed${i % 3}`).setOrigin(0.5, 1).setScale(ART_SCALE * Math.min(0.62 + ((i * 29) % 10) / 26, (bottomDepth(spot, x) + 30) / 75));
      img.setDepth(i % 3 === 0 ? 6 : 2);
      this.terrain.push(img);
      this.weeds.push({ img, phase: x / 60 });
    }
  }

  private drawBass(dt: number) {
    const g = this.game_;
    const alive = new Set<number>();
    for (const b of g.bass) {
      alive.add(b.id);
      let v = this.bassViews.get(b.id);
      if (!v) {
        const tail = this.add.image(82, 0, 'bassTail').setOrigin(0.06, 0.5).setScale(ART_SCALE);
        const body = this.add.image(0, 0, 'bass').setScale(ART_SCALE);
        v = { root: this.add.container(b.x, b.y, [tail, body]).setDepth(5), body, tail, clarity: 0, flip: -b.facing };
        this.bassViews.set(b.id, v);
      }
      this.poseBass(b, v, dt);
    }
    for (const [id, v] of this.bassViews) {
      if (alive.has(id)) continue;
      v.root.destroy();
      this.bassViews.delete(id);
    }
  }

  private poseBass(b: Bass, v: BassView, dt: number) {
    const lure = this.game_.lure;
    // 水が濁っているので、ルアーから離れた魚は影だけ見える
    const near = lure && this.game_.phase !== 'fly' ? clamp(1.5 - Math.hypot(b.x - lure.x, b.y - lure.y) / 200) : 0;
    v.clarity = lerp(v.clarity, b.mood === 'hooked' ? 1 : near, clamp(dt * 5));
    v.flip = lerp(v.flip, -b.facing, clamp(dt * 9));
    const size = (b.lengthCm * 2.1) / BASS_BODY_WIDTH;
    const flip = Math.abs(v.flip) < 0.15 ? 0.15 * Math.sign(v.flip || 1) : v.flip;
    v.root.setPosition(b.x, b.y).setScale(size * flip, size).setAlpha(lerp(0.3, 1, v.clarity));
    const shade = Phaser.Display.Color.GetColor(lerp(12, 255, v.clarity), lerp(48, 255, v.clarity), lerp(56, 255, v.clarity));
    v.body.setTint(shade);
    v.tail.setTint(shade);
    const speed = Math.hypot(b.vx, b.vy);
    const beat = this.time0 * (4 + speed * 0.07) + b.phase;
    v.tail.scaleX = ART_SCALE * (0.72 + 0.28 * Math.cos(beat));
    const jumping = b.mood === 'hooked' && b.y < 0;
    v.root.rotation = jumping ? Math.sin(this.time0 * 24) * 0.5 : clamp(b.vy / 400, -0.35, 0.35) * b.facing;
  }

  private drawLure() {
    const { lure, phase } = this.game_;
    const shown = !!lure && phase !== 'fight' && phase !== 'bite';
    this.lureImg.setVisible(shown);
    if (!shown || !lure) return;
    this.lureImg.setTexture(`lure-${lure.spec.id}`).setPosition(lure.x, lure.y);
    this.lureImg.rotation = phase === 'fly' ? this.time0 * 12 : clamp(-lure.vy / 260, -0.5, 0.5) + (lure.reeling ? Math.sin(this.time0 * 26) * 0.07 : 0);
  }

  private drawEffects(dt: number) {
    const g = this.front.clear();
    this.drawSurface(this.back.clear());
    this.drawTackle(g);
    if (this.game_.phase === 'charge') this.drawAim(g);
    this.drawInterest(g);
    for (const r of this.ripples) {
      r.age += dt;
      const t = r.age / 1.1;
      g.lineStyle(2.5, 0xffffff, 0.8 * (1 - t)).strokeEllipse(r.x, 1, r.size * (0.4 + t * 2.4), 7 * (0.5 + t));
    }
    this.ripples = this.ripples.filter((r) => r.age < 1.1);
    g.fillStyle(0xeafff8, 0.95);
    for (const d of this.drops) {
      d.age += dt;
      d.vy += 620 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      g.fillCircle(d.x, d.y, 2.6);
    }
    this.drops = this.drops.filter((d) => d.y < 4 && d.age < 2);
  }

  private drawSurface(g: Phaser.GameObjects.Graphics) {
    const cam = this.cameras.main;
    const half = this.scale.width / cam.zoom / 2 + 30;
    const from = this.focusX - half;
    const chop = this.game_.weather.id === 'windy' ? 2.6 : 1;
    const wave = (x: number) => chop * (Math.sin(x / 38 + this.time0 * 1.4) * 1.8 + Math.sin(x / 17 - this.time0 * chop) * 0.9);
    g.lineStyle(4, 0xdff7e6, 0.85).beginPath();
    g.moveTo(from, wave(from));
    for (let x = from + 10; x < this.focusX + half; x += 10) g.lineTo(x, wave(x));
    g.strokePath();
    // 日の照り返し
    if (this.sun.alpha < 1) return;
    g.fillStyle(0xfff0c0, 0.4);
    const gleam = 760 + cam.scrollX * 0.75;
    for (let i = 0; i < 9; i++) g.fillEllipse(gleam + Math.sin(this.time0 * 0.8 + i * 2) * (14 + i * 5), 8 + i * 5, 90 - i * 8, 2.4);
  }

  private drawTackle(g: Phaser.GameObjects.Graphics) {
    const { phase, power, lure, fight, lureId } = this.game_;
    const bend = fight ? clamp(fight.tension) : phase === 'bite' ? 0.4 : lure?.reeling ? 0.16 : 0.04;
    const back = phase === 'charge' ? power : 0;
    const tip = {
      x: lerp(FIELD.tip.x, 84, back) - bend * 14,
      y: lerp(FIELD.tip.y, -214, back) + bend * 46,
    };
    const mid = { x: lerp(188, 120, back), y: lerp(-150, -186, back) - bend * 18 };
    const rod = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(HAND.x, HAND.y), new Phaser.Math.Vector2(mid.x, mid.y), new Phaser.Math.Vector2(tip.x, tip.y));
    const pts = rod.getPoints(14);
    for (let i = 1; i < pts.length; i++) g.lineStyle(5 - i * 0.26, 0x2a2f33).lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
    g.fillStyle(0x2a2f33).fillCircle(HAND.x - 2, HAND.y + 9, 7);
    g.fillStyle(0xf0b63c).fillCircle(HAND.x - 2, HAND.y + 9, 3);

    const end = lure ? { x: lure.x - 12, y: lure.y } : { x: tip.x + 2, y: tip.y + 34 };
    const tight = fight ? fight.tension : lure?.reeling || phase === 'bite' ? 0.8 : 0.35;
    const sag = lure ? (1 - clamp(tight)) * Math.min(70, (end.x - tip.x) * 0.12) : 0;
    let color = 0xfafff5;
    if (fight && fight.tension > 0.85) color = 0xff5a3c;
    else if (fight && fight.tension < TENSION.slack) color = 0x9fdcff;
    const line = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(tip.x, tip.y),
      new Phaser.Math.Vector2((tip.x + end.x) / 2, (tip.y + end.y) / 2 + sag),
      new Phaser.Math.Vector2(end.x, end.y),
    );
    g.lineStyle(fight ? 2.4 : 1.6, color, 0.9);
    const lp = line.getPoints(18);
    for (let i = 1; i < lp.length; i++) g.lineBetween(lp[i - 1].x, lp[i - 1].y, lp[i].x, lp[i].y);
    if (!lure) {
      g.fillStyle(LURE_COLOR[lureId]).fillCircle(end.x, end.y + 3, 5);
    }
  }

  private drawAim(g: Phaser.GameObjects.Graphics) {
    const { angle, power, landingX } = this.game_;
    const v = castVelocity(angle, power);
    g.fillStyle(0xe8452c, 0.95);
    for (let t = 0.08; t < 3; t += 0.09) {
      const x = FIELD.tip.x + v.vx * t;
      const y = FIELD.tip.y + v.vy * t + 350 * t * t;
      if (y > 0) break;
      g.fillCircle(x, y, 3.2);
    }
    g.lineStyle(4, 0xe8452c).strokeEllipse(landingX, 2, 46, 13);
    g.fillStyle(0xe8452c).fillTriangle(landingX - 9, -30, landingX + 9, -30, landingX, -12);
  }

  /** ルアーのまわりの輪が、追っているバスの食い気を表す */
  private drawInterest(g: Phaser.GameObjects.Graphics) {
    const { active, lure, phase } = this.game_;
    if (!active || !lure || phase !== 'work') return;
    const full = clamp(active.interest);
    g.lineStyle(4, 0xffffff, 0.3).strokeCircle(lure.x, lure.y, 25);
    g.lineStyle(5, full > 0.75 ? 0xff5a3c : 0xffe27a, 1).beginPath();
    g.arc(lure.x, lure.y, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * full);
    g.strokePath();
  }

  /** 釣果の表示に、釣り場と同じバスの絵を写す */
  paintBass(canvas: HTMLCanvasElement) {
    const c = canvas.getContext('2d')!;
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.drawImage(this.textures.get('bassTail').getSourceImage() as HTMLCanvasElement, 366, 24);
    c.drawImage(this.textures.get('bass').getSourceImage() as HTMLCanvasElement, 0, 0);
  }

  static meters(px: number) {
    return Math.max(0, px) / PX_PER_M;
  }
}
