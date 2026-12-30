import { BOAT_DRAFT, LAKE_H, LAKE_W, type Lake, type Point } from './lake';
import { clamp } from './util';

const TOP_SPEED = 15;
const TURN = 3;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 地図の上を走るボート。行き先を決めるか、キーで向きを決めて走る。 */
export class Boat {
  speed = 0;
  target: Point | null = null;
  /** キー操作の向き。0,0 なら操作なし */
  steer: Point = { x: 0, y: 0 };
  /** 浅瀬に当たった直後か */
  bumped = false;

  constructor(
    private readonly lake: Lake,
    public x: number,
    public y: number,
    public heading: number,
  ) {}

  get throttle() {
    return this.speed / TOP_SPEED;
  }

  stop() {
    this.speed = 0;
    this.target = null;
    this.steer = { x: 0, y: 0 };
  }

  step(dt: number) {
    this.bumped = false;
    let want: number | null = null;
    let limit = TOP_SPEED;
    if (this.steer.x || this.steer.y) {
      this.target = null;
      want = Math.atan2(this.steer.y, this.steer.x);
    } else if (this.target) {
      const dx = this.target.x - this.x;
      const dy = this.target.y - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1.2) this.target = null;
      else {
        want = Math.atan2(dy, dx);
        limit = Math.min(TOP_SPEED, 1.5 + dist * 1.3);
      }
    }
    let goal = 0;
    if (want !== null) {
      const off = wrap(want - this.heading);
      this.heading = wrap(this.heading + clamp(off, -TURN * dt, TURN * dt));
      goal = limit * clamp(Math.cos(off), 0.12, 1);
    }
    if (this.lake.weedAt(this.x, this.y)) goal = Math.min(goal, TOP_SPEED * 0.45);
    this.speed += (goal - this.speed) * clamp((goal > this.speed ? 1.8 : 3) * dt);
    if (this.speed < 0.05) return;

    const nx = this.x + Math.cos(this.heading) * this.speed * dt;
    const ny = this.y + Math.sin(this.heading) * this.speed * dt;
    if (this.canFloat(nx, ny)) {
      this.x = nx;
      this.y = ny;
    } else if (this.canFloat(nx, this.y) && Math.abs(nx - this.x) > 0.3 * this.speed * dt) {
      this.x = nx;
      this.speed *= 1 - 1.5 * dt;
    } else if (this.canFloat(this.x, ny) && Math.abs(ny - this.y) > 0.3 * this.speed * dt) {
      this.y = ny;
      this.speed *= 1 - 1.5 * dt;
    } else {
      this.bumped = this.speed > 1;
      this.speed = 0;
      this.target = null;
    }
  }

  private canFloat(x: number, y: number) {
    return x > 1 && y > 1 && x < LAKE_W - 1 && y < LAKE_H - 1 && this.lake.depthAt(x, y) >= BOAT_DRAFT;
  }
}
