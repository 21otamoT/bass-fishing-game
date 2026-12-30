import { clamp } from './util';

/**
 * 座標: x は岸から沖へ、y は水面が0で下が正。単位はワールドpx。
 * 60pxを1mとして表示する。
 */
export const PX_PER_M = 60;

export type LureId = 'topwater' | 'spinnerbait' | 'crankbait' | 'jig' | 'worm';
export const LURE_IDS: LureId[] = ['topwater', 'spinnerbait', 'crankbait', 'jig', 'worm'];
/** 1日に持っていけるルアーの数 */
export const LURE_SLOTS = 3;

export interface LureSpec {
  id: LureId;
  name: string;
  summary: string;
  /** 準備画面での説明 */
  strength: string;
  /** 巻いたときに岸へ寄る速さ */
  reelSpeed: number;
  /** 巻いたときに浮き上がる速さ */
  reelLift: number;
  /** 巻くと潜る深さ。クランクベイトだけが持つ */
  diveTo?: number;
  /** 止めたときに沈む速さ。負なら浮く */
  sink: number;
  /** 竿先を動かしたときの跳ね上がり */
  hop: number;
  /** バスが気づく距離 */
  visibility: number;
  /** 上下にどれだけ離れたバスまで気づくか */
  reach: number;
  /** 草に引っかかるか */
  snags: boolean;
}

export const LURES: Record<LureId, LureSpec> = {
  topwater: {
    id: 'topwater', name: 'トップウォーター', summary: '水面で動かし、止めて待つ', strength: '朝夕の穏やかな水面に強い。日中と風は苦手',
    reelSpeed: 95, reelLift: 40, sink: -60, hop: 45, visibility: 270, reach: 190, snags: false,
  },
  spinnerbait: {
    id: 'spinnerbait', name: 'スピナーベイト', summary: '巻いて誘い、一瞬だけ止める', strength: '濁り、風、草まわりに強い。澄んだ水は苦手',
    reelSpeed: 135, reelLift: 7, sink: 62, hop: 70, visibility: 290, reach: 105, snags: false,
  },
  crankbait: {
    id: 'crankbait', name: 'クランクベイト', summary: '巻いて潜らせ、底に当てる', strength: '中層を速く広く探れる。草に引っかかりやすい',
    reelSpeed: 165, reelLift: 0, diveTo: 175, sink: -26, hop: 40, visibility: 300, reach: 115, snags: true,
  },
  jig: {
    id: 'jig', name: 'ラバージグ', summary: '底で跳ねさせ、止めて待つ', strength: '木や岩に付く大型に強い。小型は食いにくい',
    reelSpeed: 80, reelLift: 30, sink: 112, hop: 165, visibility: 185, reach: 105, snags: false,
  },
  worm: {
    id: 'worm', name: 'ワーム', summary: '底まで沈め、動かしては止める', strength: '澄んだ水や食い気の低い魚に強い。濁りは苦手',
    reelSpeed: 85, reelLift: 34, sink: 92, hop: 150, visibility: 200, reach: 105, snags: false,
  },
};

export type WeatherId = 'sunny' | 'cloudy' | 'windy' | 'afterRain';

export interface Weather {
  id: WeatherId;
  name: string;
  waterTemp: number;
  water: string;
  hint: string;
  /** ルアーごとの相性。1が標準 */
  lure: Record<LureId, number>;
  /** 日中も朝夕のように浅場で動くか */
  dimAllDay: boolean;
}

export const WEATHERS: Weather[] = [
  {
    id: 'sunny', name: '晴れ', waterTemp: 27, water: '風がなく、澄んでいる', dimAllDay: false,
    hint: '日が高くなると、バスは深場や物陰へ移りそうだ。',
    lure: { topwater: 1, spinnerbait: 0.78, crankbait: 0.9, jig: 1, worm: 1.12 },
  },
  {
    id: 'cloudy', name: '曇り', waterTemp: 25, water: '風がなく、少し濁っている', dimAllDay: true,
    hint: '日差しが弱い。日中もバスは浅場に残りそうだ。',
    lure: { topwater: 1.1, spinnerbait: 1, crankbait: 1, jig: 1, worm: 1 },
  },
  {
    id: 'windy', name: '晴れ、強い風', waterTemp: 26, water: '波があり、少し濁っている', dimAllDay: false,
    hint: '波で水面のルアーは目立たない。巻いて目立つものがよさそうだ。',
    lure: { topwater: 0.5, spinnerbait: 1.15, crankbait: 1.1, jig: 0.95, worm: 0.85 },
  },
  {
    id: 'afterRain', name: '雨上がり', waterTemp: 23, water: '風がなく、強く濁っている', dimAllDay: true,
    hint: '濁りで遠くが見えない。目立つルアーで近くを通したい。',
    lure: { topwater: 0.85, spinnerbait: 1.2, crankbait: 1.08, jig: 0.95, worm: 0.65 },
  },
];

/** 1日の長さ(秒)。ゲーム内では5時から18時 */
export const DAY_SECONDS = 300;
const DAY_START = 5;
const DAY_HOURS = 13;

export type Period = 'morning' | 'noon' | 'evening';
export const hourAt = (seconds: number) => DAY_START + (clamp(seconds, 0, DAY_SECONDS) / DAY_SECONDS) * DAY_HOURS;

export function clockText(seconds: number): string {
  const h = hourAt(seconds);
  return `${Math.floor(h)}:${String(Math.floor((h % 1) * 6) * 10).padStart(2, '0')}`;
}

export function periodAt(seconds: number): Period {
  const h = hourAt(seconds);
  return h < 9 ? 'morning' : h < 15 ? 'noon' : 'evening';
}

/** 水面のルアーは、薄暗い時間ほど効く */
export function periodFactor(lure: LureId, period: Period, weather: Weather): number {
  if (lure !== 'topwater') return 1;
  if (period !== 'noon') return 1.2;
  return weather.dimAllDay ? 0.75 : 0.28;
}

/** ボートから見た湖の断面。湖の地図から切り出して作る(lake.ts) */
export interface Spot {
  name: string;
  /** 等間隔の深さ。floorStart から FLOOR_STEP ごと */
  floor: number[];
  weeds: [number, number][];
  /** 沈んだ木の位置と大きさ */
  logs: [number, number][];
  /** 立ち木の位置 */
  trunks: number[];
  rocks: [number, number][];
  /** 投げられる一番遠い位置。先が岸なら岸際になる */
  endX: number;
}

export const FLOOR_START = -600;
export const FLOOR_STEP = 30;

export const FIELD = {
  tip: { x: 232, y: -128 },
  /** ボートの中心 */
  boatX: 90,
  /** ここまで巻いたら回収 */
  pickupX: 300,
  /** 魚を取り込む位置 */
  landX: 310,
  /** 岸がないときに届く限界 */
  maxX: 1950,
};

export function bottomDepth(spot: Spot, x: number): number {
  const at = clamp((x - FLOOR_START) / FLOOR_STEP, 0, spot.floor.length - 1.001);
  const i = Math.floor(at);
  return spot.floor[i] + (spot.floor[i + 1] - spot.floor[i]) * (at - i);
}

/** 草の中かどうか。草の高さは底から約80px */
export const inWeeds = (spot: Spot, x: number, y: number) =>
  y > bottomDepth(spot, x) - 80 && spot.weeds.some(([from, to]) => x > from && x < to);

/** 0が最小級、1が最大級 */
export const sizeRank = (lengthCm: number) => clamp((lengthCm - 15) / 45);

export const weightG = (lengthCm: number) => Math.round((0.016 * lengthCm ** 3) / 10) * 10;
