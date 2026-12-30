import { expect, test } from 'vitest';
import type { Catch } from '../src/sim/game';
import { Store, topTotal } from '../src/store';
import { START } from '../src/sim/lake';
import { day } from './bots';

const memory = (initial?: string) => {
  let value: string | null = initial ?? null;
  return { getItem: () => value, setItem: (_: string, v: string) => { value = v; } };
};
const fish = (weightG: number): Catch => ({ lengthCm: 30, weightG, lureId: 'worm', place: '沖' });

test('上位3匹だけを合計する', () => {
  expect(topTotal([fish(300), fish(900), fish(500), fish(700)])).toBe(2100);
});

test('自己ベストは上回ったときだけ更新され、読み直しても残る', () => {
  const m = memory();
  const s = new Store(() => m);
  expect(s.finishDay([fish(1000)])).toEqual({ total: 1000, previous: 0, isBest: true });
  expect(s.finishDay([fish(400)]).isBest).toBe(false);
  expect(s.finishDay([fish(1000)]).isBest).toBe(false);
  expect(new Store(() => m).data).toMatchObject({ bestTotal: 1000, days: 3 });
});

test('途中の1日を保存して読み直せる。終えると消える', () => {
  const m = memory();
  const state = day({ time: 50, catches: [fish(500)] });
  new Store(() => m).save({ day: state });
  const again = new Store(() => m);
  expect(again.data.day).toEqual(state);
  again.finishDay(state.catches);
  expect(new Store(() => m).data.day).toBeNull();
});

test('壊れたデータや、保存できない環境でも始められる', () => {
  expect(new Store(() => memory('{こわれている')).data.bestTotal).toBe(0);
  const odd = new Store(() => memory(JSON.stringify({ bestTotal: 800, day: { weatherId: 'moon' }, lures: ['worm'] }))).data;
  expect(odd).toMatchObject({ bestTotal: 800, day: null });
  expect(odd.lures).toHaveLength(3);
  const blocked = new Store(() => { throw new Error('blocked'); });
  expect(blocked.save()).toBe(false);
});

test('岸釣りのころの記録と途中の1日を引き継ぐ', () => {
  const old = { lengthCm: 47, weightG: 1660, lureId: 'jig', spotId: 'timber' };
  const { data } = new Store(() => memory(JSON.stringify({
    bestTotal: 4760, biggest: old, days: 4,
    day: { spotId: 'cape', weatherId: 'sunny', lures: ['worm', 'jig', 'topwater'], time: 80, catches: [old] },
  })));
  expect(data).toMatchObject({ bestTotal: 4760, days: 4, biggest: { place: '沈んだ林' } });
  expect(data.day).toMatchObject({ time: 80, boat: START, catches: [{ weightG: 1660, place: '沈んだ林' }] });
});
