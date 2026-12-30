import { describe, expect, test } from 'vitest';
import { DAY_SECONDS, FIELD, bottomDepth, clockText, periodAt, weightG } from '../src/sim/data';
import { Game } from '../src/sim/game';
import { landingX } from '../src/sim/lure';
import { BOAT_DRAFT, PLACES, START, getLake } from '../src/sim/lake';
import { anchorNear, day, total } from './bots';

const DT = 1 / 60;
const NOON = 100;
const FAR = FIELD.maxX;
const anchored = (name = '南の草場', over = {}) => {
  const g = new Game(day(over), 1);
  anchorNear(g, name);
  return g;
};

describe('投げる', () => {
  test('強く投げるほど遠くへ飛び、釣り場の外には出ない', () => {
    expect(landingX(40, 0.3, FAR)).toBeLessThan(landingX(40, 0.7, FAR));
    expect(landingX(45, 1, 900)).toBe(900);
  });

  test('照準の位置に着水する', () => {
    const g = anchored();
    g.setAngle(35);
    g.press();
    while (g.power < 0.6) g.update(DT);
    const aimed = g.landingX;
    g.release();
    while (g.phase === 'fly') g.update(DT);
    expect(Math.abs(g.lure!.x - aimed)).toBeLessThan(20);
  });

  test('中断すると投げずに戻る', () => {
    const g = anchored();
    g.press();
    g.cancelPress();
    expect(g.phase).toBe('aim');
  });
});

describe('誘う', () => {
  test('巻いて一瞬止めると、巻き続けるよりよく食う', () => {
    const plan = { lure: 'spinnerbait', place: '南の草場' } as const;
    const good = total(plan);
    const flat = total({ ...plan, style: 'steadyReel' });
    expect(good.bites / good.casts).toBeGreaterThan(0.6);
    expect(flat.bites / flat.casts).toBeLessThan(0.45);
  });

  test.each(['worm', 'jig', 'topwater'] as const)('%s は巻き続けると見切られる', (lure) => {
    const r = total({ lure, place: '南の草場', style: 'steadyReel' }, 4);
    expect(r.bites / r.casts).toBeLessThan(0.2);
    expect(r.reasons.tooFast).toBeGreaterThan(0);
  });

  test('動かしすぎると警戒される', () => {
    const r = total({ lure: 'worm', place: '南の草場', style: 'mash' }, 4);
    expect(r.bites).toBe(0);
    expect(r.reasons.spam).toBeGreaterThan(0);
  });

  test('クランクベイトだけが草に引っかかる', () => {
    expect(total({ lure: 'crankbait', place: '南の草場' }, 3).fouled).toBeGreaterThan(0);
    expect(total({ lure: 'spinnerbait', place: '南の草場' }, 3).fouled).toBe(0);
  });
});

describe('状況を読む', () => {
  test('トップウォーターは朝に効き、晴れた日中は効かない', () => {
    const plan = { lure: 'topwater', place: '南の草場', weather: 'sunny', seconds: 80 } as const;
    expect(total(plan).bites).toBeGreaterThan(total({ ...plan, from: NOON }).bites * 1.5);
  });

  test('晴れた日中は、沈んだ林の深場をジグで狙うと重い', () => {
    const noon = { weather: 'sunny', from: NOON } as const;
    const deep = total({ ...noon, lure: 'jig', place: '沈んだ林' });
    const shallow = total({ ...noon, lure: 'spinnerbait', place: '南の草場' });
    expect(deep.top3).toBeGreaterThan(shallow.top3 * 2);
  });

  test('濁った日はワームよりスピナーベイトが効く', () => {
    const muddy = { place: '南の草場', weather: 'afterRain' } as const;
    expect(total({ ...muddy, lure: 'spinnerbait' }).bites).toBeGreaterThan(total({ ...muddy, lure: 'worm' }).bites);
  });

  test('昼になると、晴れの日だけバスが深場へ移る', () => {
    const depth = (weatherId: 'sunny' | 'cloudy', time: number) => {
      const g = new Game(day({ weatherId, time }), 4);
      return g.fish.map((f) => g.homeOf(f)).reduce((a, h) => a + g.lake.depthAt(h.x, h.y), 0) / g.fish.length;
    };
    expect(depth('sunny', NOON)).toBeGreaterThan(depth('sunny', 0) + 1);
    expect(depth('cloudy', NOON)).toBe(depth('cloudy', 0));
  });
});

describe('寄せる', () => {
  const plan = { lure: 'jig', place: '沈んだ林', weather: 'sunny', from: NOON } as const;
  test('張りを見て巻けば取り込める', () => {
    const r = total(plan);
    expect(r.landed / (r.landed + r.snapped + r.slipped)).toBeGreaterThan(0.8);
  });
  test('巻き続けると糸が切れる', () => {
    expect(total({ ...plan, fight: 'holdAll' }, 4).snapped).toBeGreaterThan(0);
  });
  test('緩めたままだと針が外れる', () => {
    const r = total({ ...plan, fight: 'letGo' }, 4);
    expect(r.landed).toBe(0);
    expect(r.slipped).toBeGreaterThan(0);
  });
});

describe('1日の流れ', () => {
  test('5時に始まり、18時に終わる', () => {
    expect(clockText(0)).toBe('5:00');
    expect(clockText(DAY_SECONDS)).toBe('18:00');
    expect([0, NOON, 280].map(periodAt)).toEqual(['morning', 'noon', 'evening']);
    const g = new Game(day({ time: DAY_SECONDS - 0.5 }), 1);
    for (let i = 0; i < 60; i++) g.update(DT);
    expect(g.phase).toBe('over');
    expect(g.takeEvents().filter((e) => e.type === 'dayOver')).toHaveLength(1);
    g.press();
    expect(g.phase).toBe('over');
  });

  test('保存した状態から再開できる', () => {
    const state = day({ boat: { x: 112, y: 95, heading: 1 }, weatherId: 'windy', time: 120, catches: [{ lengthCm: 40, weightG: 1020, lureId: 'jig', place: '岩の岬' }] });
    expect(new Game(JSON.parse(JSON.stringify(state)), 1).toSave()).toEqual(state);
  });
});

describe('ボート', () => {
  const run = (g: Game, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) g.update(DT);
  };

  test('決めた場所まで走って止まり、その間も時間が進む', () => {
    const g = new Game(day(), 1);
    g.boat.target = { x: 112, y: 84 };
    run(g, 12);
    expect(Math.hypot(g.boat.x - 112, g.boat.y - 84)).toBeLessThan(2);
    expect(g.boat.speed).toBeLessThan(0.5);
    expect(g.time).toBeCloseTo(12, 0);
  });

  test('どの向きに走っても、陸や浅瀬に乗り上げない', () => {
    for (let k = 0; k < 16; k++) {
      const g = new Game(day(), 1);
      const a = (k / 16) * Math.PI * 2;
      g.boat.steer = { x: Math.cos(a), y: Math.sin(a) };
      for (let i = 0; i < 30 * 60; i++) {
        g.update(DT);
        expect(g.lake.depthAt(g.boat.x, g.boat.y)).toBeGreaterThanOrEqual(BOAT_DRAFT);
      }
    }
  });

  test('釣りから操縦に戻り、別の場所で釣れる', () => {
    const g = anchored('桟橋');
    const before = g.bass.map((b) => b.id);
    g.drive();
    expect(g.phase).toBe('drive');
    anchorNear(g, '沈んだ林');
    expect(g.phase).toBe('aim');
    expect(g.bass.some((b) => before.includes(b.id))).toBe(false);
  });

  test('岸に向けると岸際までしか投げられず、近すぎると釣り始められない', () => {
    const g = new Game(day({ boat: { ...START, heading: Math.PI } }), 1);
    g.chooseFace();
    expect(g.reach().meters).toBeLessThan(30);
    while (g.lake.depthAt(g.boat.x - 1, g.boat.y) >= BOAT_DRAFT) g.boat.x -= 1;
    expect(g.reach().ok).toBe(false);
    expect(g.startFishing()).toBe(false);
    expect(g.phase).toBe('face');
  });

  test('警戒させた魚は、離れて戻っても警戒したまま', () => {
    const g = anchored();
    const b = g.bass[0];
    b.pressure.worm = 2;
    g.drive();
    g.chooseFace();
    g.startFishing();
    expect(g.fish.find((f) => f.id === b.id)!.pressure.worm).toBe(2);
  });
});

test.each(PLACES.map((p) => p.name))('%s には、朝も昼も届く魚がいて、水中にいる', (name) => {
  for (const time of [0, NOON]) {
    const g = anchored(name, { weatherId: 'sunny', time });
    expect(g.bass.length).toBeGreaterThan(0);
    for (const b of g.bass) {
      expect(b.y).toBeGreaterThan(0);
      expect(b.y).toBeLessThan(bottomDepth(g.spot, b.x));
    }
  }
});

test('魚はすべて湖の中にいる', () => {
  for (const f of new Game(day(), 1).fish) for (const h of [f.dim, f.bright]) expect(getLake().depthAt(h.x, h.y)).toBeGreaterThan(0.5);
  expect(weightG(50)).toBe(2000);
});
