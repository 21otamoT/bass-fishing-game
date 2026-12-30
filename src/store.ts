import { DAY_SECONDS, LURE_IDS, LURE_SLOTS, WEATHERS, type LureId } from './sim/data';
import type { Catch, DayState } from './sim/game';
import { BOAT_DRAFT, START, getLake } from './sim/lake';

const KEY = 'bass-fishing:v1';

export interface SaveData {
  /** 上位3匹の合計重量の自己ベスト */
  bestTotal: number;
  /** これまでの最大の1匹 */
  biggest: Catch | null;
  days: number;
  sound: boolean;
  lures: LureId[];
  /** 途中の1日 */
  day: DayState | null;
}

const fresh = (): SaveData => ({ bestTotal: 0, biggest: null, days: 0, sound: true, lures: ['topwater', 'spinnerbait', 'worm'], day: null });

const isLures = (v: unknown): v is LureId[] =>
  Array.isArray(v) && v.length === LURE_SLOTS && new Set(v).size === LURE_SLOTS && v.every((id) => LURE_IDS.includes(id));
const finite = (...v: unknown[]) => v.every((n) => Number.isFinite(n));

/** 岸釣りだったころの記録は、釣り場をidで持っている */
const OLD_SPOTS: Record<string, string> = { reeds: '葦の浅場', cape: '岩の岬', timber: '沈んだ林' };

function readCatch(v: any): Catch | null {
  const place = typeof v?.place === 'string' ? v.place : OLD_SPOTS[v?.spotId];
  if (!place || !finite(v.lengthCm, v.weightG) || !LURE_IDS.includes(v.lureId)) return null;
  return { lengthCm: v.lengthCm, weightG: v.weightG, lureId: v.lureId, place };
}

function readDay(v: any): DayState | null {
  if (!v || !WEATHERS.some((w) => w.id === v.weatherId) || !isLures(v.lures) || !Array.isArray(v.catches)) return null;
  if (!finite(v.time) || v.time < 0 || v.time >= DAY_SECONDS) return null;
  const catches = v.catches.map(readCatch);
  if (catches.includes(null)) return null;
  const { x, y, heading } = v.boat ?? {};
  const boat = finite(x, y, heading) && getLake().depthAt(x, y) >= BOAT_DRAFT ? { x, y, heading } : { ...START };
  return { seed: finite(v.seed) ? v.seed : 1, boat, weatherId: v.weatherId, lures: v.lures, time: v.time, catches };
}

export const topThree = (catches: Catch[]) => [...catches].sort((a, b) => b.weightG - a.weightG).slice(0, 3);
export const topTotal = (catches: Catch[]) => topThree(catches).reduce((sum, c) => sum + c.weightG, 0);

/** 記録の保存。保存できない環境や壊れたデータでも、遊べる状態で始める。 */
export class Store {
  readonly data: SaveData;

  constructor(private readonly storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => localStorage) {
    this.data = fresh();
    let raw: any;
    try {
      raw = JSON.parse(this.storage().getItem(KEY) ?? 'null');
    } catch {
      return;
    }
    if (!raw || typeof raw !== 'object') return;
    if (Number.isFinite(raw.bestTotal)) this.data.bestTotal = raw.bestTotal;
    if (Number.isFinite(raw.days)) this.data.days = raw.days;
    if (typeof raw.sound === 'boolean') this.data.sound = raw.sound;
    this.data.biggest = readCatch(raw.biggest);
    if (isLures(raw.lures)) this.data.lures = raw.lures;
    this.data.day = readDay(raw.day);
  }

  /** 保存できたら true */
  save(change: Partial<SaveData> = {}): boolean {
    Object.assign(this.data, change);
    try {
      this.storage().setItem(KEY, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  recordCatch(c: Catch): boolean {
    const isBiggest = !this.data.biggest || c.weightG > this.data.biggest.weightG;
    if (isBiggest) this.data.biggest = c;
    return isBiggest;
  }

  /** 1日を終える。自己ベストを更新したかと、以前の記録を返す */
  finishDay(catches: Catch[]): { total: number; previous: number; isBest: boolean } {
    const total = topTotal(catches);
    const previous = this.data.bestTotal;
    const isBest = total > previous;
    this.save({ day: null, days: this.data.days + 1, bestTotal: Math.max(total, previous) });
    return { total, previous, isBest };
  }
}
