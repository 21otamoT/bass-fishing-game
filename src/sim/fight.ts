import { FIELD, bottomDepth, sizeRank, type Spot } from './data';
import { between, clamp, type Rng } from './util';
import type { Bass } from './bass';

export type FightResult = 'landed' | 'snapped' | 'slipped';
export type FightMove = 'rest' | 'warn' | 'run' | 'jump';

/** 糸の張り。この範囲の外に長くいると失敗する */
export const TENSION = { slack: 0.14, snap: 1 };
const SNAP_GRACE = 0.45;
const SLACK_GRACE = 1.5;
const JUMP_TIME = 0.95;

export class Fight {
  tension = 0.45;
  stamina = 1;
  move: FightMove = 'rest';
  time = 0;
  private moveLeft: number;
  private overTime = 0;
  private slackTime = 0;
  private jumps = 0;

  constructor(
    readonly bass: Bass,
    private readonly spot: Spot,
    private readonly rng: Rng,
  ) {
    this.moveLeft = 0.35;
  }

  /** 失敗までの近さ。0〜1 */
  get danger() {
    return { snap: clamp(this.overTime / SNAP_GRACE), slack: clamp(this.slackTime / SLACK_GRACE) };
  }

  step(dt: number, reeling: boolean): { result?: FightResult; started?: FightMove } {
    const b = this.bass;
    const size = sizeRank(b.lengthCm);
    let started: FightMove | undefined;
    this.time += dt;
    this.moveLeft -= dt;
    if (this.moveLeft <= 0) started = this.nextMove(size);

    const pulling = this.move === 'run' || this.move === 'jump';
    const power = (0.55 + 0.45 * size) * (0.45 + 0.55 * this.stamina);
    let target: number;
    if (reeling) target = pulling ? 1 + 0.5 * power : 0.5 + 0.18 * power;
    else target = pulling ? 0.3 + 0.32 * power : 0.02;
    this.tension += (target - this.tension) * clamp((reeling ? 2.1 : pulling ? 2.6 : 1.5) * dt);

    this.stamina = Math.max(0, this.stamina - dt * (0.03 + 0.11 * this.tension) * (1.35 - 0.75 * size));
    this.swim(dt, reeling, size);

    this.overTime = this.tension >= TENSION.snap ? this.overTime + dt : Math.max(0, this.overTime - dt);
    this.slackTime = this.tension < TENSION.slack ? this.slackTime + dt : Math.max(0, this.slackTime - dt * 2);
    if (this.overTime >= SNAP_GRACE) return { result: 'snapped', started };
    if (this.slackTime >= SLACK_GRACE) return { result: 'slipped', started };
    if (b.x <= FIELD.landX) return { result: 'landed', started };
    return { started };
  }

  private nextMove(size: number): FightMove {
    if (this.move === 'warn') {
      const canJump = this.jumps < 2 && this.bass.y < 190 && this.time > 2.5;
      if (canJump && this.rng() < 0.45) {
        this.jumps++;
        this.move = 'jump';
        this.moveLeft = JUMP_TIME;
      } else {
        this.move = 'run';
        this.moveLeft = between(this.rng, 0.8, 1.3 + 0.8 * size);
      }
    } else if (this.move === 'rest' && this.stamina > 0.12) {
      this.move = 'warn';
      this.moveLeft = 0.45;
    } else {
      this.move = 'rest';
      this.moveLeft = between(this.rng, 1.2, 2.3) + (1 - this.stamina);
    }
    return this.move;
  }

  private swim(dt: number, reeling: boolean, size: number) {
    const b = this.bass;
    let vx: number;
    if (this.move === 'run') vx = reeling ? 20 : 80 + 70 * size;
    else if (this.move === 'jump') vx = reeling ? -20 : 15;
    else vx = reeling ? -(112 - 32 * size) * clamp(this.tension / 0.45) : 10;
    b.vx += (vx - b.vx) * clamp(5 * dt);
    b.x = clamp(b.x + b.vx * dt, FIELD.landX - 10, this.spot.endX);

    const floor = bottomDepth(this.spot, b.x) - 18;
    if (this.move === 'jump') {
      const t = 1 - this.moveLeft / JUMP_TIME;
      // 前半で水面へ上がり、後半で跳ねる
      b.y = t < 0.3 ? b.y + (0 - b.y) * clamp(16 * dt) : -Math.sin(((t - 0.3) / 0.7) * Math.PI) * 78;
    } else {
      const cruise = this.move === 'run' ? floor : Math.min(floor, 40 + 90 * this.stamina + Math.sin(this.time * 2) * 14);
      b.y = Math.min(floor, b.y + (cruise - b.y) * clamp(1.8 * dt));
    }
    b.facing = this.move === 'run' ? 1 : -1;
  }
}
