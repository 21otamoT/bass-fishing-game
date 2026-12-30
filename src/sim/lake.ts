import { FIELD, FLOOR_START, FLOOR_STEP, PX_PER_M, type LureId, type Spot } from './data';
import { between, clamp, createRng, lerp, type Rng } from './util';

/** 湖の地図。単位はメートルで、北が上。 */
export const LAKE_W = 300;
export const LAKE_H = 200;
/** ボートが入れる浅さの限界(m) */
export const BOAT_DRAFT = 0.7;
/** 投げた線からこの幅(m)までの物と魚が、横から見た画面に入る */
const COVER_REACH = 3.5;
export const FISH_REACH = 8;

export interface Point {
  x: number;
  y: number;
}
export interface Rock extends Point {
  size: number;
}

export interface Place extends Point {
  name: string;
  r: number;
  count: number;
  lengthCm: [number, number];
  /** 群れに1匹だけ混じる大型 */
  bigCm?: [number, number];
  /** ルアーの好み。1が標準 */
  taste: Record<LureId, number>;
}

export const PLACES: Place[] = [
  { name: '葦の入り江', x: 64, y: 56, r: 19, count: 9, lengthCm: [15, 38], bigCm: [40, 49],
    taste: { topwater: 1.1, spinnerbait: 1.1, crankbait: 0.85, jig: 0.55, worm: 0.85 } },
  { name: '岩の岬', x: 168, y: 95, r: 15, count: 8, lengthCm: [22, 42], bigCm: [41, 52],
    taste: { topwater: 0.85, spinnerbait: 0.9, crankbait: 1.15, jig: 0.85, worm: 0.9 } },
  { name: '沈んだ林', x: 243, y: 58, r: 17, count: 6, lengthCm: [33, 56], bigCm: [49, 60],
    taste: { topwater: 0.8, spinnerbait: 0.65, crankbait: 0.6, jig: 1.15, worm: 1 } },
  { name: '倒木の岸', x: 262, y: 122, r: 13, count: 6, lengthCm: [26, 49],
    taste: { topwater: 1, spinnerbait: 0.85, crankbait: 0.7, jig: 1.1, worm: 1 } },
  { name: '小島', x: 214, y: 118, r: 16, count: 7, lengthCm: [19, 44],
    taste: { topwater: 1, spinnerbait: 0.95, crankbait: 1, jig: 0.85, worm: 0.95 } },
  { name: '沖の岩山', x: 112, y: 112, r: 14, count: 8, lengthCm: [25, 46], bigCm: [44, 55],
    taste: { topwater: 0.8, spinnerbait: 0.9, crankbait: 1.15, jig: 1, worm: 0.9 } },
  { name: '南の草場', x: 152, y: 160, r: 17, count: 8, lengthCm: [15, 40],
    taste: { topwater: 1.1, spinnerbait: 1.1, crankbait: 0.8, jig: 0.6, worm: 0.9 } },
  { name: '桟橋', x: 38, y: 122, r: 9, count: 4, lengthCm: [15, 29],
    taste: { topwater: 0.9, spinnerbait: 0.95, crankbait: 0.95, jig: 0.8, worm: 1.1 } },
];

/** 1日の始まりの位置。heading は進む向き(ラジアン) */
export const START = { x: 54, y: 122, heading: 0 };

const SHORE: [number, number][] = [
  [26, 66], [50, 28], [92, 20], [128, 30], [152, 34], [161, 62], [168, 82], [176, 62], [186, 32], [224, 18], [264, 30],
  [283, 68], [272, 100], [284, 140], [256, 174], [212, 182], [176, 176], [150, 180], [108, 186], [68, 174], [38, 152], [26, 122], [36, 94],
];
/** 岸の傾き。[x, y, 効く範囲, 傾き] */
const SLOPES: [number, number, number, number][] = [
  [62, 48, 26, 0.062], [168, 84, 22, 0.42], [246, 44, 24, 0.12], [274, 122, 18, 0.24], [152, 172, 26, 0.075], [30, 122, 14, 0.2],
];
const MAX_DEPTH = 5.5;

function smoothShore(): Point[] {
  const out: Point[] = [];
  const n = SHORE.length;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((k) => SHORE[(i + k + n) % n]);
    for (let s = 0; s < 6; s++) {
      const t = s / 6;
      const f = (k: 0 | 1) =>
        0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3);
      out.push({ x: f(0), y: f(1) });
    }
  }
  return out;
}

/** 岸からの距離。湖の中が正 */
function shoreDistance(shore: Point[], x: number, y: number): number {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = shore.length - 1; i < shore.length; j = i++) {
    const a = shore[j];
    const b = shore[i];
    const t = clamp(((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1));
    best = Math.min(best, Math.hypot(x - a.x - (b.x - a.x) * t, y - a.y - (b.y - a.y) * t));
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside ? best : -best;
}

const bump = (x: number, y: number, cx: number, cy: number, r: number) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (r * r));

function rawDepth(shore: Point[], x: number, y: number): number {
  const d = shoreDistance(shore, x, y);
  if (d < 0) return Math.max(-2, d * 0.35);
  let sum = 0.14;
  let weight = 1;
  for (const [cx, cy, r, slope] of SLOPES) {
    const w = 8 * bump(x, y, cx, cy, r);
    sum += slope * w;
    weight += w;
  }
  const base = MAX_DEPTH * (1 - Math.exp((-1.15 * (sum / weight) * d) / MAX_DEPTH));
  const ripple = 0.22 * Math.sin(x / 9 + Math.sin(y / 13)) * Math.cos(y / 11) * clamp(d / 14);
  const island = 6.6 * bump(x, y, 214, 118, 10);
  const hump = 3.3 * bump(x, y, 112, 112, 13);
  return base + ripple - island - hump;
}

export class Lake {
  readonly weeds: { x: number; y: number; r: number }[] = [];
  readonly rocks: Rock[] = [];
  readonly trunks: Point[] = [];
  readonly logs: Rock[] = [];
  private readonly grid: Float32Array;

  constructor() {
    const shore = smoothShore();
    this.grid = new Float32Array((LAKE_W + 1) * (LAKE_H + 1));
    for (let y = 0; y <= LAKE_H; y++) for (let x = 0; x <= LAKE_W; x++) this.grid[y * (LAKE_W + 1) + x] = rawDepth(shore, x, y);

    const rng = createRng(20);
    const scatter = (cx: number, cy: number, r: number, n: number, lo: number, hi: number, gap: number, put: (p: Point) => void) => {
      const placed: Point[] = [];
      for (let i = 0; i < n * 40 && placed.length < n; i++) {
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * r;
        const p = { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d };
        const depth = this.depthAt(p.x, p.y);
        if (depth < lo || depth > hi || placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < gap)) continue;
        placed.push(p);
        put(p);
      }
    };
    const weed = (p: Point) => this.weeds.push({ ...p, r: between(rng, 2.6, 4.4) });
    scatter(60, 50, 27, 26, 0.5, 2.5, 5, weed);
    scatter(152, 164, 22, 20, 0.5, 2.6, 5, weed);
    scatter(222, 172, 12, 5, 0.5, 2.4, 5, weed);
    scatter(98, 32, 14, 6, 0.5, 2.4, 5, weed);
    const rock = (p: Point) => this.rocks.push({ ...p, size: between(rng, 0.6, 1.5) });
    scatter(168, 92, 17, 26, 0.6, 5.3, 2.4, rock);
    scatter(214, 118, 18, 22, 0.6, 5, 2.6, rock);
    scatter(112, 112, 13, 22, 1, 5, 2.4, rock);
    scatter(150, 100, 140, 40, 1, 5.3, 6, rock);
    scatter(243, 56, 17, 22, 1.4, 5, 3.6, (p) => this.trunks.push(p));
    scatter(36, 122, 10, 5, 0.8, 3.4, 2.6, (p) => this.trunks.push(p));
    const log = (p: Point) => this.logs.push({ ...p, size: between(rng, 0.7, 1) });
    scatter(262, 122, 14, 11, 1, 4.6, 4, log);
    scatter(243, 58, 16, 6, 2, 5, 6, log);
    scatter(196, 40, 12, 3, 1.4, 4, 6, log);
  }

  /** 深さ(m)。陸は負 */
  depthAt(x: number, y: number): number {
    const cx = clamp(x, 0, LAKE_W - 0.001);
    const cy = clamp(y, 0, LAKE_H - 0.001);
    const i = Math.floor(cx);
    const j = Math.floor(cy);
    const at = (a: number, b: number) => this.grid[b * (LAKE_W + 1) + a];
    return lerp(lerp(at(i, j), at(i + 1, j), cx - i), lerp(at(i, j + 1), at(i + 1, j + 1), cx - i), cy - j);
  }

  weedAt(x: number, y: number) {
    return this.weeds.some((w) => (w.x - x) ** 2 + (w.y - y) ** 2 < w.r * w.r);
  }

  nameAt(x: number, y: number): string {
    const near = PLACES.map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) - p.r })).sort((a, b) => a.d - b.d)[0];
    if (near.d < 14) return near.p.name;
    return this.depthAt(x, y) > 4 ? '沖' : '岸沿い';
  }

  /** ボートから angle の向きに切った断面 */
  section(boat: Point, angle: number): Spot {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const at = (x: number) => {
      const m = (x - FIELD.boatX) / PX_PER_M;
      return { x: boat.x + cos * m, y: boat.y + sin * m };
    };
    const depth = (x: number) => {
      const p = at(x);
      const d = this.depthAt(p.x, p.y);
      return d > 0 ? d * PX_PER_M : Math.max(-34, d * 40);
    };
    const floor: number[] = [];
    for (let x = FLOOR_START; x <= 2760; x += FLOOR_STEP) floor.push(depth(x));

    let endX = FIELD.maxX;
    for (let x = FIELD.pickupX; x < FIELD.maxX; x += 10) {
      if (depth(x) < 24) {
        endX = x - 10;
        break;
      }
    }

    const weeds: [number, number][] = [];
    for (let x = FLOOR_START; x < 2700; x += 20) {
      const p = at(x);
      if (!this.weedAt(p.x, p.y) || depth(x) < 20) continue;
      const last = weeds[weeds.length - 1];
      if (last && x - last[1] <= 40) last[1] = x;
      else weeds.push([x, x + 20]);
    }
    const inView = <T extends Point>(list: T[]) =>
      list
        .map((o) => ({ o, ...project(boat, angle, o) }))
        .filter((v) => v.side < COVER_REACH && v.x > FLOOR_START && v.x < 2700)
        .sort((a, b) => a.x - b.x);
    const from = this.nameAt(at(FIELD.boatX + 900).x, at(FIELD.boatX + 900).y);
    return {
      name: from,
      floor,
      weeds,
      logs: inView(this.logs).map((v): [number, number] => [Math.round(v.x), v.o.size]),
      trunks: inView(this.trunks).map((v) => Math.round(v.x)),
      rocks: inView(this.rocks).map((v): [number, number] => [Math.round(v.x), v.o.size]),
      endX,
    };
  }
}

/** 地図の点を、断面での位置と、線からの離れ(m)に直す */
export function project(boat: Point, angle: number, p: Point): { x: number; side: number } {
  const dx = p.x - boat.x;
  const dy = p.y - boat.y;
  const along = dx * Math.cos(angle) + dy * Math.sin(angle);
  return { x: FIELD.boatX + along * PX_PER_M, side: Math.abs(-dx * Math.sin(angle) + dy * Math.cos(angle)) };
}

let shared: Lake | null = null;
/** 地形は毎回同じなので、1度だけ作る */
export const getLake = () => (shared ??= new Lake());

interface Home extends Point {
  /** 底からの高さ(px) */
  above: number;
}

/** 湖にいるバス。釣り場を離れても同じ魚が残る */
export interface LakeFish {
  id: number;
  lengthCm: number;
  taste: Record<LureId, number>;
  /** 朝夕と、日差しの弱い日の居場所 */
  dim: Home;
  /** 日差しの強い日中の居場所 */
  bright: Home;
  /** 同じルアーを見た回数。時間とともに薄れる */
  pressure: Record<LureId, number>;
  /** 釣られた魚が戻る時刻(1日の経過秒) */
  awayUntil: number;
}

/** 朝夕は浅いほう、日中は深いほうを選ぶ */
function pickHome(lake: Lake, place: Place, deep: boolean, rng: Rng): Home {
  const options: { p: Point; d: number }[] = [];
  for (let i = 0; i < 60 && options.length < 6; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * place.r * (deep ? 1.15 : 1);
    const p = { x: place.x + Math.cos(a) * r, y: place.y + Math.sin(a) * r };
    const d = lake.depthAt(p.x, p.y);
    if (d > 0.9) options.push({ p, d });
  }
  options.sort((a, b) => (deep ? b.d - a.d : a.d - b.d));
  const { p, d } = options[Math.floor(rng() * 2.5)] ?? { p: place, d: 2 };
  const room = d * PX_PER_M;
  return { ...p, above: deep ? between(rng, 22, 50) : Math.min(room - 30, between(rng, 35, 70 + room * 0.25)) };
}

export function stockLake(lake: Lake, seed: number): LakeFish[] {
  const rng = createRng(seed);
  let id = 1;
  return PLACES.flatMap((place) =>
    Array.from({ length: place.count }, (_, i) => {
      const range = i === 0 && place.bigCm ? place.bigCm : place.lengthCm;
      return {
        id: id++,
        // 大型ほど少なくする
        lengthCm: Math.round(range[0] + rng() ** 1.5 * (range[1] - range[0])),
        taste: place.taste,
        dim: pickHome(lake, place, false, rng),
        bright: pickHome(lake, place, true, rng),
        pressure: { topwater: 0, spinnerbait: 0, crankbait: 0, jig: 0, worm: 0 },
        awayUntil: 0,
      };
    }),
  );
}
