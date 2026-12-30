import { FIELD, LURES, bottomDepth, inWeeds, type LureId, type LureSpec, type Spot } from './data';
import { clamp } from './util';

const GRAVITY = 700;

export interface CastPlan {
  vx: number;
  vy: number;
}

/** 角度(度)と強さ(0〜1)から初速を決める */
export function castVelocity(angleDeg: number, power: number): CastPlan {
  const v = 330 + 730 * clamp(power);
  const a = (clamp(angleDeg, 15, 60) * Math.PI) / 180;
  return { vx: Math.cos(a) * v, vy: -Math.sin(a) * v };
}

/** 着水する位置。照準の表示に使う */
export function landingX(angleDeg: number, power: number, endX: number): number {
  const { vx, vy } = castVelocity(angleDeg, power);
  const t = (-vy + Math.sqrt(vy * vy - 2 * GRAVITY * FIELD.tip.y)) / GRAVITY;
  return Math.min(endX, FIELD.tip.x + vx * t);
}

export class Lure {
  readonly spec: LureSpec;
  x = FIELD.tip.x;
  y = FIELD.tip.y;
  vx = 0;
  vy = 0;
  reeling = false;
  /** 巻き続けている時間 */
  reelTime = 0;
  /** 直前に巻いていた時間 */
  lastReelTime = 0;
  /** 止めている時間。竿先を動かすと0に戻る */
  stillTime = 0;
  sinceTwitch = 99;
  onBottom = false;
  /** 草から外したあと、しばらく引っかからない */
  private freeTime = 0;
  /** 草に引っかかっている */
  fouled = false;

  constructor(id: LureId, private readonly spot: Spot) {
    this.spec = LURES[id];
  }

  launch(plan: CastPlan) {
    this.vx = plan.vx;
    this.vy = plan.vy;
  }

  /** 空中を飛ぶ。着水したら着水音の大きさ(0〜1)を返す */
  fly(dt: number): number | null {
    this.vy += GRAVITY * dt;
    this.x = Math.min(this.spot.endX, this.x + this.vx * dt);
    this.y += this.vy * dt;
    if (this.y < 0) return null;
    const loud = clamp((this.vy - 430) / 420);
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    return loud;
  }

  twitch(): number {
    const since = this.sinceTwitch;
    this.sinceTwitch = 0;
    this.stillTime = 0;
    this.fouled = false;
    this.freeTime = 1;
    this.vy = -this.spec.hop;
    this.vx = -this.spec.hop * 0.7;
    return since;
  }

  swim(dt: number, reeling: boolean) {
    this.sinceTwitch += dt;
    if (reeling) {
      this.reelTime += dt;
      this.stillTime = 0;
    } else {
      if (this.reeling) this.lastReelTime = this.reelTime;
      this.reelTime = 0;
      this.stillTime += dt;
    }
    this.reeling = reeling;
    this.freeTime -= dt;
    if (this.spec.snags && reeling && this.freeTime <= 0 && inWeeds(this.spot, this.x, this.y)) this.fouled = true;
    const targetVx = reeling ? -this.spec.reelSpeed * (this.fouled ? 0.3 : 1) : 0;
    let targetVy = reeling ? -this.spec.reelLift : this.spec.sink;
    if (reeling && this.spec.diveTo) targetVy = clamp((this.spec.diveTo - this.y) * 1.2, -60, 75);
    const k = clamp(4.5 * dt);
    this.vx += (targetVx - this.vx) * k;
    this.vy += (targetVy - this.vy) * k;
    this.x += this.vx * dt;
    this.y = Math.max(4, this.y + this.vy * dt);
    const floor = bottomDepth(this.spot, this.x) - 5;
    this.onBottom = this.y >= floor;
    if (this.onBottom) {
      this.y = floor;
      this.vy = Math.min(0, this.vy);
    }
  }
}
