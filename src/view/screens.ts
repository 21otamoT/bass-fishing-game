import {
  LURES, LURE_IDS, LURE_SLOTS, clockText, type LureId, type Weather,
} from '../sim/data';
import type { Catch } from '../sim/game';
import { topThree, topTotal, type SaveData } from '../store';
import { getLake } from '../sim/lake';
import { lureIcon } from './art';
import { labelLake, paintLake } from './map-art';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const grams = (g: number) => `${g.toLocaleString('ja-JP')} g`;

const SHEETS = ['title', 'prep', 'howto', 'card', 'result'] as const;
type SheetId = (typeof SHEETS)[number];

/** 開いている画面。遊んでいる間は null */
export function openSheet(): SheetId | null {
  return SHEETS.find((id) => !$(id).hidden) ?? null;
}

export function showSheet(id: SheetId | null, focus?: string) {
  for (const s of SHEETS) $(s).hidden = s !== id;
  // 準備とタイトルでは、釣り場の表示を隠す
  document.body.dataset.screen = id === 'title' || id === 'prep' ? id : 'play';
  if (id) $(id).scrollTop = 0;
  if (focus) $(focus).focus({ preventScroll: true });
}

const text = (tag: string, value: string) => {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
};

export function lureButton(id: LureId, note: string, onClick: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  const name = text('span', '');
  // 狭い画面では語の切れ目で折り返す
  const [head, tail] = { topwater: ['トップ', 'ウォーター'], spinnerbait: ['スピナー', 'ベイト'], crankbait: ['クランク', 'ベイト'], jig: ['ラバー', 'ジグ'], worm: ['ワーム', ''] }[id];
  name.append(head, document.createElement('wbr'), tail);
  name.style.wordBreak = 'keep-all';
  b.append(lureIcon(id), name, text('small', note));
  b.addEventListener('click', () => {
    b.blur();
    onClick();
  });
  return b;
}

export function showTitle(save: SaveData) {
  $('titleRecord').textContent = save.bestTotal
    ? `自己ベスト ${grams(save.bestTotal)}${save.biggest ? `、最大 ${save.biggest.lengthCm} cm` : ''}`
    : '1日5分。上位3匹の合計重量に挑戦';
  $('resume').hidden = !save.day;
  if (save.day) $('resume').textContent = `続きから(${clockText(save.day.time)}、${grams(topTotal(save.day.catches))})`;
  showSheet('title', save.day ? 'resume' : 'newDay');
}

/** 1日の準備の画面 */
export class Prep {
  lures: LureId[] = [];
  private readonly pickButtons = new Map<LureId, HTMLButtonElement>();
  private painted = false;

  constructor() {
    for (const id of LURE_IDS) {
      const b = lureButton(id, LURES[id].strength, () => this.toggle(id));
      $('picks').append(b);
      this.pickButtons.set(id, b);
    }
  }

  open(weather: Weather, lures: LureId[]) {
    this.lures = [...lures];
    $('prepTitle').textContent = '今日の準備';
    $('prepWeather').textContent = `夏、${weather.name}`;
    $('prepWater').textContent = `水温${weather.waterTemp}度。${weather.water}`;
    $('prepHint').textContent = weather.hint;
    if (!this.painted) {
      this.painted = true;
      const map = $<HTMLCanvasElement>('prepMap');
      const px = 4;
      paintLake(map, getLake(), px);
      // 狭い画面では、縮んでも名前が読める大きさで描く
      labelLake(map, px, innerWidth < 560 ? 48 : 26);
    }
    this.render();
    showSheet('prep', 'go');
  }

  private toggle(id: LureId) {
    if (this.lures.includes(id)) this.lures = this.lures.filter((l) => l !== id);
    else this.lures = [...this.lures, id].slice(-LURE_SLOTS);
    this.render();
  }

  private render() {
    for (const [id, b] of this.pickButtons) b.setAttribute('aria-pressed', String(this.lures.includes(id)));
    const missing = LURE_SLOTS - this.lures.length;
    $('kitCount').textContent = `${this.lures.length} / ${LURE_SLOTS}`;
    const go = $<HTMLButtonElement>('go');
    go.disabled = missing > 0;
    go.textContent = missing > 0 ? `ルアーをあと${missing}つ選ぶ` : 'ボートに乗る';
  }
}

const KEYS = {
  touch: [['ボート', '行きたい所をタップ。魚が映ったら「ここで釣る」'], ['投げる', '長押しして離す。上下にずらすと角度が変わる'], ['巻く', '押し続ける。離すと止まる'], ['竿先と合わせ', '上にはじくか、右下のボタン'], ['寄せる', '引かれたら離し、弱まったら巻く']],
  mouse: [['ボート', '行きたい所をクリック。矢印キーでも動く'], ['投げる', '左ボタンを長押しして離す。向きはマウスで決める'], ['巻く', '左ボタンを押し続ける。離すと止まる'], ['竿先と合わせ', '右クリックかスペース'], ['寄せる', '引かれたら離し、弱まったら巻く']],
};

/** 操作の説明。最初の1日の前と、途中のメニューで使う */
export function showHowto(touch: boolean, first: boolean) {
  $('keys').replaceChildren(...KEYS[touch ? 'touch' : 'mouse'].flatMap(([k, v]) => [text('dt', k), text('dd', v)]));
  $('howtoTitle').textContent = first ? '操作方法' : 'メニュー';
  $('continue').textContent = first ? '釣りを始める' : '釣りに戻る';
  $('menuRow').hidden = first;
  showSheet('howto', 'continue');
}

export function showCatch(c: Catch, count: number, isBiggest: boolean) {
  $('cardTitle').textContent = c.lengthCm >= 50 ? '大物のバスを釣った' : 'バスを釣った';
  $('cardLength').textContent = `${c.lengthCm} cm`;
  $('cardWeight').textContent = grams(c.weightG);
  $('cardNote').textContent = `${c.place}、${LURES[c.lureId].name}で釣れた。今日の${count}匹目${isBiggest ? '、これまでで最大' : ''}。`;
  showSheet('card', 'next');
}

export function showResult(catches: Catch[], r: { total: number; previous: number; isBest: boolean }, saved: boolean) {
  $('resultTotal').textContent = grams(r.total);
  let line = '釣れなかった。天気を見て、釣り場とルアーを変えてみよう。';
  if (r.isBest) line = r.previous ? `自己ベストを ${grams(r.total - r.previous)} 更新した。` : '最初の記録ができた。';
  else if (r.total) line = r.total === r.previous ? '自己ベストに並んだ。' : `自己ベスト ${grams(r.previous)} まで、あと ${grams(r.previous - r.total)}。`;
  $('resultBest').textContent = line + (saved ? '' : ' このブラウザでは記録を保存できない。');
  $('resultList').replaceChildren(...topThree(catches).map((c) => {
    const li = document.createElement('li');
    li.append(text('b', grams(c.weightG)), text('span', `${c.lengthCm} cm`), text('span', LURES[c.lureId].name), text('span', c.place));
    return li;
  }));
  showSheet('result', 'again');
}

