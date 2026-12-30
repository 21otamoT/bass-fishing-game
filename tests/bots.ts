import { landingX } from '../src/sim/lure';
import { Game, type DayState } from '../src/sim/game';
import type { LureId, WeatherId } from '../src/sim/data';
import { FISH_REACH, PLACES, START, project } from '../src/sim/lake';

export type Style = 'skilled' | 'steadyReel' | 'mash';
export type FightStyle = 'careful' | 'holdAll' | 'letGo';

export interface Plan {
  lure: LureId;
  /** 釣り場の名前 */
  place: string;
  weather?: WeatherId;
  /** 投げる強さ。省くと一番近い魚の少し先を狙う */
  power?: number;
  style?: Style;
  fight?: FightStyle;
  /** 開始時刻(1日の経過秒)と、遊ぶ長さ */
  from?: number;
  seconds?: number;
}

export const day = (over: Partial<DayState> = {}): DayState => ({
  seed: 1, boat: START, weatherId: 'cloudy', lures: ['spinnerbait', 'worm', 'jig'], time: 0, catches: [], ...over,
});

const DT = 1 / 60;

/** 釣り場のまわりで、一番多くの魚に届く位置と向きにボートを置く */
export function anchorNear(g: Game, name: string) {
  const place = PLACES.find((p) => p.name === name)!;
  let best = { score: -1, x: 0, y: 0, face: 0 };
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    for (const d of [14, 19, 24]) {
      const at = { x: place.x + Math.cos(a) * d, y: place.y + Math.sin(a) * d };
      if (g.lake.depthAt(at.x, at.y) < 1.2) continue;
      const face = a + Math.PI;
      const { endX } = g.lake.section(at, face);
      const score = g.fish.filter((f) => {
        const p = project(at, face, g.homeOf(f));
        return p.side < FISH_REACH && p.x > 420 && p.x < endX;
      }).length;
      if (endX > 700 && score > best.score) best = { score, ...at, face };
    }
  }
  g.boat.x = best.x;
  g.boat.y = best.y;
  g.chooseFace();
  g.setFace(best.face);
  if (!g.startFishing()) throw new Error(`${name} で投げられない`);
  return best.score;
}

/** 決まった遊び方で投げ続け、結果を数える */
export function play(seed: number, p: Plan) {
  const { style = 'skilled', fight = 'careful', from = 0, seconds = 100 } = p;
  const g = new Game(day({ seed, weatherId: p.weather ?? 'cloudy', lures: [p.lure], time: from }), seed);
  anchorNear(g, p.place);
  let aimPower = 0.6;
  const s = { casts: 0, notices: 0, bites: 0, landed: 0, snapped: 0, slipped: 0, fouled: 0, reasons: {} as Record<string, number>, weights: [] as number[], fights: [] as number[] };
  let clock = 0, work = 0, reaction = 0, fightStart = 0;
  // 人の反応の遅れをまねて、少し前の状態を見て操作する
  let seen: { pull: boolean; tension: number }[] = [];
  const hold = (on: boolean) => (on ? g.press() : g.release());
  while (g.time < from + seconds && g.phase !== 'over') {
    clock += DT;
    if (g.phase === 'aim') {
      const near = g.bass.map((b) => b.x).filter((x) => x > 420).sort((a, b) => a - b);
      const goal = (near[s.casts % Math.max(1, near.length)] ?? 1000) + 130;
      g.setAngle(32);
      aimPower = p.power ?? 1;
      for (let w = 0; p.power === undefined && w < 1; w += 0.02) if (landingX(32, w, g.spot.endX) >= Math.min(goal, g.spot.endX)) { aimPower = w; break; }
      g.press();
      s.casts++;
      work = 0;
    } else if (g.phase === 'charge') {
      if (g.power >= aimPower || g.power > 0.97) g.release();
    } else if (g.phase === 'work' && g.lure) {
      work += DT;
      reaction = 0;
      const beat = (len: number) => Math.floor(work / len) !== Math.floor((work - DT) / len);
      if (style === 'steadyReel') hold(work > 1);
      else if (style === 'mash') { if (beat(0.2)) g.flick(); }
      else if (g.lure.fouled) { hold(false); if (beat(0.5)) g.flick(); }
      else if (p.lure === 'spinnerbait') hold(work % 2.2 < 1.5);
      else if (p.lure === 'crankbait') hold(work % 2.6 < 2);
      else if (p.lure === 'topwater' ? work > 0.8 : g.lure.onBottom || work > 4) {
        if (beat(2.4)) g.flick();
        hold(work % 2.4 > 2 && work % 2.4 < 2.3);
      }
      if (style !== 'steadyReel' && work > 26) g.recall();
    } else if (g.phase === 'bite') {
      reaction += DT;
      if (reaction > 0.4) { g.flick(); fightStart = clock; seen = []; }
    } else if (g.phase === 'fight' && g.fight) {
      seen.push({ pull: g.fight.move !== 'rest', tension: g.fight.tension });
      const past = seen[Math.max(0, seen.length - 18)];
      hold(fight === 'holdAll' || (fight === 'careful' && (past.pull ? past.tension < 0.35 : past.tension < 0.75)));
    } else if (g.phase === 'caught') g.next();
    g.update(DT);
    for (const e of g.takeEvents()) {
      if (e.type === 'notice') s.notices++;
      if (e.type === 'bite') s.bites++;
      if (e.type === 'fouled') s.fouled++;
      if (e.type === 'refuse') s.reasons[e.reason] = (s.reasons[e.reason] ?? 0) + 1;
      if (e.type === 'fightEnd') {
        s[e.result]++;
        s.fights.push(clock - fightStart);
        if (e.caught) s.weights.push(e.caught.weightG);
      }
    }
  }
  return s;
}

/** 複数回の合計。top3 は1回あたりの上位3匹の重さの平均 */
export function total(plan: Plan, runs = 10) {
  const all = Array.from({ length: runs }, (_, i) => play(i + 1, plan));
  const sum = (f: (s: (typeof all)[number]) => number) => all.reduce((a, r) => a + f(r), 0);
  const reasons: Record<string, number> = {};
  for (const r of all) for (const [k, v] of Object.entries(r.reasons)) reasons[k] = (reasons[k] ?? 0) + v;
  const fights = all.flatMap((r) => r.fights).sort((a, b) => a - b);
  const weights = all.flatMap((r) => r.weights);
  return {
    casts: sum((r) => r.casts), notices: sum((r) => r.notices), bites: sum((r) => r.bites), landed: sum((r) => r.landed),
    snapped: sum((r) => r.snapped), slipped: sum((r) => r.slipped), fouled: sum((r) => r.fouled),
    top3: Math.round(sum((r) => [...r.weights].sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0)) / runs),
    avg: Math.round(weights.reduce((a, b) => a + b, 0) / (weights.length || 1)),
    fight: +(fights[fights.length >> 1] ?? 0).toFixed(1), reasons,
  };
}
