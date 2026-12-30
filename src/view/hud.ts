import { FIELD, LURES, clockText } from '../sim/data';
import { TENSION } from '../sim/fight';
import type { Game } from '../sim/game';
import { clamp } from '../sim/util';
import { LAKE_H, LAKE_W } from '../sim/lake';
import { topTotal } from '../store';
import { paintLake } from './map-art';
import { LAST_CALL } from './messages';
import { LakeScene } from './scene';
import { grams, lureButton } from './screens';

const $ = (id: string) => document.getElementById(id)!;
const meters = (px: number) => `${LakeScene.meters(px).toFixed(1)} m`;
const setText = (id: string, value: string) => {
  const el = $(id);
  if (el.textContent !== value) el.textContent = value;
};

/** 釣り場にいる間の文字とボタン。Phaserの外側のHTMLで作る。 */
export class Hud {
  private tipLeft = 0;
  private warned = false;

  constructor(private game: Game) {}

  /** 新しい1日や移動のあとに呼ぶ */
  show(game: Game) {
    this.game = game;
    this.warned = game.timeLeft < 25;
    const buttons = game.lures.map((id) => {
      const b = lureButton(id, LURES[id].summary, () => {
        game.selectLure(id);
        mark();
      });
      b.id = `lure-${id}`;
      return b;
    });
    const mark = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(game.lures[i] === game.lureId)));
    mark();
    $('lures').replaceChildren(...buttons);
    const mini = $('miniMap') as HTMLCanvasElement;
    if (!mini.dataset.done) {
      mini.dataset.done = '1';
      paintLake(mini, game.lake, 1.5);
    }
    setText('conditions', `${game.weather.name}、水温${game.weather.waterTemp}度`);
    this.tip('', 0);
    this.showTotal();
  }

  tip(text: string, seconds = 5) {
    $('tip').textContent = text;
    this.tipLeft = seconds;
  }

  showTotal() {
    setText('total', grams(topTotal(this.game.catches)));
  }

  private updateMap() {
    const { boat, lake } = this.game;
    const name = lake.nameAt(boat.x, boat.y);
    setText('place', name);
    setText('here', name);
    setText('water', `${Math.max(0, lake.depthAt(boat.x, boat.y)).toFixed(1)} m`);
    // 湖の全体が画面に入らないときだけ、小さな地図を出す
    $('mini').classList.toggle('on', innerWidth < LAKE_W * 2.6 || innerHeight < LAKE_H * 2.6);
    $('miniBoat').style.left = `${(boat.x / LAKE_W) * 100}%`;
    $('miniBoat').style.top = `${(boat.y / LAKE_H) * 100}%`;
  }

  update(dt: number) {
    const g = this.game;
    if (document.body.dataset.phase !== g.phase) document.body.dataset.phase = g.phase;
    if (this.tipLeft > 0) {
      this.tipLeft -= dt;
      if (this.tipLeft <= 0) $('tip').textContent = '';
    }
    setText('clock', clockText(g.time));
    if (g.onMap) this.updateMap();
    else setText('place', g.spot.name);
    if (!this.warned && g.timeLeft < 25 && g.phase !== 'bite' && g.phase !== 'fight') {
      this.warned = true;
      this.tip(LAST_CALL);
    }
    if (g.phase === 'charge') {
      $('power').style.width = `${g.power * 100}%`;
      setText('distance', meters(g.landingX - FIELD.tip.x));
    }
    if (g.phase === 'work' && g.lure) {
      setText('range', meters(g.lure.x - FIELD.pickupX));
      setText('depth', g.lure.onBottom ? '底' : g.lure.y < 8 ? '水面' : meters(g.lure.y));
    }
    setText('flick', g.phase === 'bite' ? '合わせる' : '竿先');
    if (g.phase === 'fight' && g.fight) {
      const { tension, move } = g.fight;
      $('tension').style.left = `calc(${clamp(tension / 1.3) * 100}% - 3px)`;
      setText('fightWord', tension > 0.88 ? '離して' : tension < TENSION.slack ? '巻いて' : move === 'warn' || move === 'run' ? '走る' : move === 'jump' ? '跳ねる' : '巻ける');
    }
  }
}
