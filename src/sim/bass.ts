import { FIELD, bottomDepth, sizeRank, type LureId, type Spot } from './data';
import type { LakeFish } from './lake';
import { clamp, type Rng } from './util';
import type { Lure } from './lure';

export type BassMood = 'idle' | 'follow' | 'strike' | 'leave' | 'hooked';

/** 食わなかった理由。画面側で文章に変える。 */
export type RefuseReason =
  | 'stoppedTooLong'
  | 'monotone'
  | 'tooFast'
  | 'tooStill'
  | 'spam'
  | 'fouled'
  | 'tooShallow'
  | 'wary'
  | 'splash'
  | 'lateHook';

export interface Bass {
  id: number;
  source: LakeFish;
  lengthCm: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 1が沖向き、-1が岸向き */
  facing: 1 | -1;
  home: { x: number; y: number };
  mood: BassMood;
  /** 0で見切り、1で食う */
  interest: number;
  /** 今回の気分。追い始めるたびに変わる */
  temper: number;
  followTime: number;
  /** ルアーを近くで見ている時間 */
  watchTime: number;
  leaveTime: number;
  /** 同じルアーを見た回数。湖の魚と共有する */
  pressure: Record<LureId, number>;
  blame: Partial<Record<RefuseReason, number>>;
  phase: number;
}

/** 湖の魚を、横から見た画面の (x, y) に出す */
export function showBass(source: LakeFish, x: number, y: number, rng: Rng): Bass {
  return {
    id: source.id,
    source,
    lengthCm: source.lengthCm,
    x,
    y,
    vx: 0,
    vy: 0,
    facing: rng() < 0.5 ? 1 : -1,
    home: { x, y },
    mood: 'idle',
    interest: 0,
    temper: 1,
    followTime: 0,
    watchTime: 0,
    leaveTime: 0,
    pressure: source.pressure,
    blame: {},
    phase: rng() * 10,
  };
}

interface Appeal {
  rate: number;
  blame?: RefuseReason;
}

/** 止めて待つルアー(トップウォーター、ジグ、ワーム)の共通の形 */
function pauseAppeal(lure: Lure, good: number, limit: number, rate: number): Appeal {
  if (lure.reeling) return lure.reelTime < 0.7 ? { rate: 0.08 } : { rate: -0.45, blame: 'tooFast' };
  if (lure.stillTime < good) return { rate };
  if (lure.stillTime < limit) return { rate: 0 };
  return { rate: -0.16, blame: 'tooStill' };
}

/** ルアーの動きが、今どれだけ気を引いているか(毎秒の増減)。watched はバスが見ている時間。 */
export function appeal(lure: Lure, watched: number): Appeal {
  if (lure.fouled) return { rate: -0.3, blame: 'fouled' };
  switch (lure.spec.id) {
    case 'spinnerbait':
      if (lure.reeling) return Math.min(lure.reelTime, watched) < 3.2 ? { rate: 0.21 } : { rate: -0.12, blame: 'monotone' };
      if (lure.stillTime < 0.9 && lure.lastReelTime > 0.7) return { rate: 0.6 };
      if (lure.stillTime < 1.4) return { rate: 0 };
      return { rate: -0.65, blame: 'stoppedTooLong' };
    case 'crankbait':
      if (lure.reeling) {
        // 底に当たって向きが変わる動きに反応する
        if (lure.onBottom) return { rate: 0.5 };
        return Math.min(lure.reelTime, watched) < 3.5 ? { rate: 0.24 } : { rate: -0.1, blame: 'monotone' };
      }
      if (lure.stillTime < 0.8 && lure.lastReelTime > 0.9) return { rate: 0.4 };
      if (lure.stillTime < 1.3) return { rate: 0 };
      return { rate: -0.6, blame: 'stoppedTooLong' };
    case 'topwater':
      return pauseAppeal(lure, 2, 4, 0.27);
    case 'jig':
      return pauseAppeal(lure, 2.2, 4.5, 0.25);
    case 'worm':
      return pauseAppeal(lure, 2.6, 5, 0.24);
  }
}

const TWITCH_GAIN: Record<LureId, number> = { topwater: 0.22, spinnerbait: 0.08, crankbait: 0.06, jig: 0.24, worm: 0.2 };

/** 竿先を動かした瞬間の増減 */
export function twitchAppeal(lure: Lure, sinceLast: number): { gain: number; blame?: RefuseReason } {
  if (sinceLast < 0.6) return { gain: -0.24, blame: 'spam' };
  return { gain: TWITCH_GAIN[lure.spec.id] };
}

/** 警戒したバスがどれだけ鈍るか。ワームは影響が小さい */
const caution = (b: Bass, id: LureId) => (id === 'worm' ? 0.12 : 0.2) * Math.min(3, b.pressure[id]);

/** 良い動きをどれだけ素直に受け取るか。大型と警戒した魚は鈍い。conditions は天気と時間帯の相性。 */
export function willingness(b: Bass, lureId: LureId, conditions: number): number {
  const rank = sizeRank(b.lengthCm);
  const size = lureId === 'jig' ? 0.8 + 0.1 * rank : 1.15 - 0.45 * rank;
  return b.temper * b.source.taste[lureId] * conditions * size * (1 - caution(b, lureId));
}

export function noticeRange(b: Bass, lure: Lure, conditions: number): number {
  return lure.spec.visibility * (0.6 + 0.4 * conditions) * (1 - 0.6 * caution(b, lure.spec.id));
}

export function changeInterest(b: Bass, delta: number, scale: number, blame?: RefuseReason) {
  b.interest += delta > 0 ? delta * scale : delta;
  if (blame && delta < 0) b.blame[blame] = (b.blame[blame] ?? 0) - delta;
}

export function mainBlame(b: Bass): RefuseReason {
  const found = Object.entries(b.blame).sort((p, q) => q[1] - p[1])[0];
  return (found?.[0] as RefuseReason | undefined) ?? 'wary';
}

export function swimToward(b: Bass, spot: Spot, tx: number, ty: number, speed: number, dt: number, agility = 4, dash = false) {
  const dx = tx - b.x;
  const dy = ty - b.y;
  const dist = Math.hypot(dx, dy) || 1;
  // 目標の手前で減速する。食いつくときは減速しない
  const v = dash ? speed : Math.min(speed, dist * 3);
  b.vx += ((dx / dist) * v - b.vx) * clamp(agility * dt);
  b.vy += ((dy / dist) * v - b.vy) * clamp(agility * dt);
  b.x = clamp(b.x + b.vx * dt, FIELD.pickupX - 60, spot.endX);
  b.y = clamp(b.y + b.vy * dt, 14, Math.max(16, bottomDepth(spot, b.x) - 14));
  if (Math.abs(b.vx) > 12) b.facing = b.vx > 0 ? 1 : -1;
}

export function idleSwim(b: Bass, spot: Spot, dt: number) {
  b.phase += dt;
  // 時間帯で居場所が変わったときは、少し速く泳いで移る
  const speed = Math.abs(b.home.x - b.x) > 90 ? 75 : 26;
  swimToward(b, spot, b.home.x + Math.sin(b.phase * 0.35) * 45, b.home.y + Math.sin(b.phase * 0.6) * 7, speed, dt, 2);
}
