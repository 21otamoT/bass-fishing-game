import {
  DAY_SECONDS, FIELD, LURE_IDS, PX_PER_M, WEATHERS, bottomDepth, periodAt, periodFactor, sizeRank, weightG,
  type LureId, type Period, type Spot, type Weather, type WeatherId,
} from './data';
import {
  appeal, changeInterest, idleSwim, mainBlame, noticeRange, showBass, swimToward, twitchAppeal, willingness,
  type Bass, type RefuseReason,
} from './bass';
import { Boat } from './boat';
import { FISH_REACH, getLake, project, stockLake, type LakeFish } from './lake';
import { Fight, type FightMove, type FightResult } from './fight';
import { Lure, castVelocity, landingX } from './lure';
import { clamp, createRng, type Rng } from './util';

/** drive と face は地図、それ以外は横から見た釣り場 */
export type Phase = 'drive' | 'face' | 'aim' | 'charge' | 'fly' | 'work' | 'bite' | 'fight' | 'caught' | 'over';

export interface Catch {
  lengthCm: number;
  weightG: number;
  lureId: LureId;
  place: string;
}

/** 1日の条件と経過。そのまま保存して再開できる */
export interface DayState {
  /** 魚の配置を決める値 */
  seed: number;
  boat: { x: number; y: number; heading: number };
  weatherId: WeatherId;
  lures: LureId[];
  time: number;
  catches: Catch[];
}

export type GameEvent =
  | { type: 'cast' }
  | { type: 'splash'; x: number; loud: number }
  | { type: 'notice'; bass: Bass }
  | { type: 'refuse'; bass: Bass; reason: RefuseReason }
  | { type: 'bite'; bass: Bass }
  | { type: 'hooked'; bass: Bass }
  | { type: 'fightMove'; move: FightMove }
  | { type: 'fightEnd'; result: FightResult; bass: Bass; caught?: Catch }
  | { type: 'twitch' }
  | { type: 'fouled' }
  | { type: 'period'; period: Period }
  | { type: 'dayOver' }
  | { type: 'bump' }
  | { type: 'retrieved'; noticed: boolean };

const STEP = 1 / 60;
const CHARGE_TIME = 1.25;
const RESPAWN_TIME = 60;
/** これより近くに岸があると、投げる余地がない */
const MIN_REACH = 620;

/** 釣りの進行役。画面のことは知らない。 */
export class Game {
  phase: Phase = 'drive';
  readonly lake = getLake();
  readonly boat: Boat;
  readonly fish: LakeFish[];
  /** 投げる向き(ラジアン) */
  face: number;
  lureId: LureId;
  lures: LureId[];
  spot: Spot;
  weather: Weather;
  period: Period;
  /** 1日の経過秒 */
  time: number;
  angle = 40;
  power = 0;
  lure: Lure | null = null;
  bass: Bass[] = [];
  active: Bass | null = null;
  fight: Fight | null = null;
  biteLeft = 0;
  biteWindow = 1;
  catches: Catch[];
  private events: GameEvent[] = [];
  private rng: Rng;
  private acc = 0;
  private chargeTime = 0;
  private held = false;
  private noticedThisCast = false;

  constructor(private readonly day: DayState, seed = Date.now()) {
    this.rng = createRng(seed);
    this.weather = WEATHERS.find((w) => w.id === day.weatherId)!;
    this.lures = [...day.lures];
    this.lureId = day.lures[0];
    this.time = day.time;
    this.period = periodAt(day.time);
    this.catches = [...day.catches];
    this.boat = new Boat(this.lake, day.boat.x, day.boat.y, day.boat.heading);
    this.fish = stockLake(this.lake, day.seed);
    this.face = day.boat.heading;
    this.spot = this.lake.section(this.boat, this.face);
  }

  toSave(): DayState {
    const { x, y, heading } = this.boat;
    return {
      seed: this.day.seed, boat: { x, y, heading }, weatherId: this.weather.id,
      lures: [...this.lures], time: this.time, catches: [...this.catches],
    };
  }

  get timeLeft() {
    return Math.max(0, DAY_SECONDS - this.time);
  }

  get onMap() {
    return this.phase === 'drive' || this.phase === 'face';
  }

  /** ボートを止めて、投げる向きを選ぶ。釣り場からは向きの選び直しになる */
  chooseFace() {
    if (this.phase !== 'drive' && this.phase !== 'aim') return;
    if (this.phase === 'drive') this.face = this.boat.heading;
    this.boat.stop();
    this.phase = 'face';
    this.held = false;
  }

  setFace(angle: number) {
    if (this.phase === 'face') this.face = angle;
  }

  /** その向きに投げられる距離(m)と、余地があるか */
  reach(angle = this.face): { meters: number; ok: boolean } {
    const { endX } = this.lake.section(this.boat, angle);
    return { meters: (endX - FIELD.boatX) / PX_PER_M, ok: endX >= MIN_REACH };
  }

  /** 選んだ向きで釣り始める。岸が近すぎれば false */
  startFishing(): boolean {
    if (this.phase !== 'face') return false;
    const spot = this.lake.section(this.boat, this.face);
    if (spot.endX < MIN_REACH) return false;
    this.spot = spot;
    this.bass = this.fish.flatMap((f) => {
      const at = this.placeOf(f);
      return at ? [showBass(f, at.x, at.y, this.rng)] : [];
    });
    this.toAim();
    return true;
  }

  /** ボートの操縦に戻る */
  drive() {
    if (this.phase !== 'aim' && this.phase !== 'face') return;
    this.phase = 'drive';
    this.bass = [];
    this.held = false;
  }

  /** いまの時間帯の居場所 */
  homeOf(f: LakeFish) {
    return this.period === 'noon' && !this.weather.dimAllDay ? f.bright : f.dim;
  }

  get landingX() {
    return landingX(this.angle, this.power, this.spot.endX);
  }

  get holding() {
    return this.held;
  }

  takeEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  selectLure(id: LureId) {
    if (this.phase === 'aim' && this.lures.includes(id)) this.lureId = id;
  }

  setAngle(deg: number) {
    if (this.phase === 'aim' || this.phase === 'charge') this.angle = clamp(deg, 15, 60);
  }

  /** 押す: 投げる前なら力をため、水中なら巻く */
  press() {
    this.held = true;
    if (this.phase === 'aim') {
      this.phase = 'charge';
      this.chargeTime = 0;
      this.power = 0;
    }
  }

  release() {
    this.held = false;
    if (this.phase !== 'charge') return;
    this.lure = new Lure(this.lureId, this.spot);
    this.lure.launch(castVelocity(this.angle, this.power));
    this.noticedThisCast = false;
    this.phase = 'fly';
    this.events.push({ type: 'cast' });
  }

  /** 途中で指が画面の外に出たときなど。投げずに戻す */
  cancelPress() {
    this.held = false;
    if (this.phase === 'charge') {
      this.phase = 'aim';
      this.power = 0;
    }
  }

  /** 竿先を動かす。食いついていれば合わせになる */
  flick() {
    if (this.phase === 'bite' && this.active) {
      const b = this.active;
      b.mood = 'hooked';
      this.fight = new Fight(b, this.spot, this.rng);
      this.phase = 'fight';
      this.events.push({ type: 'hooked', bass: b });
      return;
    }
    if (this.phase !== 'work' || !this.lure) return;
    // 食いつく直前の操作は、待てば合うので無視する
    if (this.active?.mood === 'strike') return;
    const since = this.lure.twitch();
    this.events.push({ type: 'twitch' });
    if (this.active) {
      const { gain, blame } = twitchAppeal(this.lure, since);
      changeInterest(this.active, gain, willingness(this.active, this.lureId, this.conditions), blame);
    }
  }

  /** すぐに巻き取って次の一投へ */
  recall() {
    if (this.phase === 'work') this.finishCast();
  }

  /** 釣果の表示を閉じる */
  next() {
    if (this.phase === 'caught') this.toAim();
  }

  update(dt: number) {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.step(STEP);
    }
  }

  private toAim() {
    this.phase = 'aim';
    this.lure = null;
    this.active = null;
    this.fight = null;
    this.power = 0;
    this.held = false;
  }

  private finishCast() {
    if (this.active) this.refuse(this.active, 'tooShallow');
    this.events.push({ type: 'retrieved', noticed: this.noticedThisCast });
    this.toAim();
  }

  /** 天気と時間帯が、今のルアーに合っているか。1が標準 */
  private get conditions() {
    return this.weather.lure[this.lureId] * periodFactor(this.lureId, this.period, this.weather);
  }

  /** 横から見た画面での定位置。画面に入らない魚は null */
  private placeOf(f: LakeFish): { x: number; y: number } | null {
    if (f.awayUntil > this.time) return null;
    const home = this.homeOf(f);
    const { x, side } = project(this.boat, this.face, home);
    if (side > FISH_REACH || x < FIELD.pickupX + 60 || x > this.spot.endX) return null;
    const floor = bottomDepth(this.spot, x);
    return { x, y: clamp(floor - home.above, 24, Math.max(26, floor - 18)) };
  }

  /** 時間帯の変わり目に、魚を次の居場所へ向かわせる */
  private moveFish() {
    if (this.onMap) return;
    for (const f of this.fish) {
      const at = this.placeOf(f);
      const shown = this.bass.find((b) => b.source === f);
      if (shown) shown.home = at ?? { x: this.spot.endX, y: shown.home.y };
      else if (at) {
        const b = showBass(f, this.spot.endX, at.y, this.rng);
        b.home = at;
        this.bass.push(b);
      }
    }
  }

  private passTime(dt: number) {
    // 釣果を見ている間は時間を止める
    if (this.phase === 'caught') return;
    this.time += dt;
    const period = periodAt(this.time);
    if (period !== this.period) {
      this.period = period;
      this.moveFish();
      this.events.push({ type: 'period', period });
    }
    // 食いついている間とやりとり中は、終わるまで待つ
    const busy = this.phase === 'bite' || this.phase === 'fight' || this.active?.mood === 'strike';
    if (this.time >= DAY_SECONDS && !busy) {
      this.toAim();
      this.phase = 'over';
      this.events.push({ type: 'dayOver' });
    }
  }

  private step(dt: number) {
    if (this.phase === 'over') return;
    this.passTime(dt);
    for (const f of this.fish) for (const id of LURE_IDS) f.pressure[id] = Math.max(0, f.pressure[id] - dt / 45);
    for (const b of this.bass) {
      if (b.mood === 'idle') idleSwim(b, this.spot, dt);
      if (b.mood === 'leave') {
        b.leaveTime -= dt;
        swimToward(b, this.spot, b.home.x, b.home.y, 200, dt, 3);
        if (b.leaveTime <= 0) b.mood = 'idle';
      }
    }
    if (this.phase === 'drive') {
      this.boat.step(dt);
      if (this.boat.bumped) this.events.push({ type: 'bump' });
    } else if (this.phase === 'charge') {
      this.chargeTime += dt;
      const t = (this.chargeTime / CHARGE_TIME) % 2;
      this.power = t < 1 ? t : 2 - t;
    } else if (this.phase === 'fly' && this.lure) {
      const loud = this.lure.fly(dt);
      if (loud !== null) this.land(loud);
    } else if (this.phase === 'work' && this.lure) {
      const wasFouled = this.lure.fouled;
      this.lure.swim(dt, this.held);
      if (this.lure.fouled && !wasFouled) this.events.push({ type: 'fouled' });
      this.stepBass(dt, this.lure);
      if (this.phase === 'work' && this.lure.x <= FIELD.pickupX) this.finishCast();
    } else if (this.phase === 'bite') {
      this.stepBite(dt);
    } else if (this.phase === 'fight' && this.fight && this.lure) {
      const { result, started } = this.fight.step(dt, this.held);
      this.lure.x = this.fight.bass.x - 20;
      this.lure.y = this.fight.bass.y;
      if (started) this.events.push({ type: 'fightMove', move: started });
      if (result) this.endFight(result);
    }
  }

  private land(loud: number) {
    const lure = this.lure!;
    this.phase = 'work';
    this.events.push({ type: 'splash', x: lure.x, loud });
    const scared = this.bass
      .filter((b) => b.mood === 'idle' && Math.hypot(b.x - lure.x, b.y) < 60 + 190 * loud)
      .filter((b) => loud > 0.75 - 0.4 * sizeRank(b.lengthCm));
    for (const b of scared) this.refuse(b, 'splash');
  }

  private stepBass(dt: number, lure: Lure) {
    if (!this.active) {
      const near = this.bass
        .filter((b) => b.mood === 'idle' && Math.abs(b.y - lure.y) < lure.spec.reach)
        .map((b) => ({ b, d: Math.hypot(b.x - lure.x, b.y - lure.y) }))
        .filter(({ b, d }) => d < noticeRange(b, lure, this.conditions))
        .sort((p, q) => p.d - q.d)[0];
      if (!near) return;
      const b = near.b;
      b.mood = 'follow';
      b.interest = 0.35 + 0.25 * this.rng();
      b.temper = 0.45 + 0.85 * this.rng();
      b.followTime = 0;
      b.watchTime = 0;
      b.blame = {};
      this.active = b;
      this.noticedThisCast = true;
      this.events.push({ type: 'notice', bass: b });
    }
    const b = this.active;
    if (!b) return;
    const dist = Math.hypot(b.x - lure.x, b.y - lure.y);

    if (b.mood === 'strike') {
      swimToward(b, this.spot, lure.x, lure.y, 420, dt, 12, true);
      if (dist < 24) {
        this.phase = 'bite';
        this.biteWindow = 1 - 0.25 * sizeRank(b.lengthCm);
        this.biteLeft = this.biteWindow;
        this.events.push({ type: 'bite', bass: b });
      }
      return;
    }

    b.followTime += dt;
    // 興味が高いほど距離を詰める
    const gap = 40 + 75 * (1 - clamp(b.interest));
    const side = lure.vx < -20 || b.x > lure.x ? 1 : -1;
    swimToward(b, this.spot, lure.x + side * gap, lure.y + 6, 215, dt, 4);
    if (dist < 190) b.facing = lure.x > b.x ? 1 : -1;
    if (dist < 190) {
      b.watchTime += dt;
      const { rate, blame } = appeal(lure, b.watchTime);
      changeInterest(b, rate * dt * (0.85 + 0.3 * this.rng()), willingness(b, lure.spec.id, this.conditions), blame);
    }
    // 長く見せるほど警戒が増す
    changeInterest(b, -(0.05 + 0.03 * sizeRank(b.lengthCm)) * dt, 1, 'wary');
    if (b.interest >= 1 && dist < 130) b.mood = 'strike';
    else if (b.interest <= 0) this.refuse(b, mainBlame(b));
    else if (b.followTime > 14) this.refuse(b, 'wary');
  }

  private stepBite(dt: number) {
    const b = this.active!;
    const lure = this.lure!;
    this.biteLeft -= dt;
    b.x += 34 * dt;
    b.facing = 1;
    lure.x = b.x + 18;
    lure.y = b.y;
    if (this.biteLeft <= 0) {
      this.phase = 'work';
      this.refuse(b, 'lateHook');
    }
  }

  private refuse(b: Bass, reason: RefuseReason) {
    b.mood = 'leave';
    b.leaveTime = 7;
    b.pressure[this.lureId] = Math.min(3, b.pressure[this.lureId] + 1);
    if (this.active === b) this.active = null;
    this.events.push({ type: 'refuse', bass: b, reason });
  }

  private endFight(result: FightResult) {
    const b = this.fight!.bass;
    const index = this.bass.indexOf(b);
    let caught: Catch | undefined;
    if (result === 'landed') {
      caught = { lengthCm: b.lengthCm, weightG: weightG(b.lengthCm), lureId: this.lureId, place: this.spot.name };
      this.catches.push(caught);
    }
    this.bass.splice(index, 1);
    b.source.awayUntil = this.time + RESPAWN_TIME;
    this.events.push({ type: 'fightEnd', result, bass: b, caught });
    this.toAim();
    if (caught) this.phase = 'caught';
  }
}
