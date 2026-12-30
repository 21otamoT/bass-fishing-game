import * as Phaser from 'phaser';
import './style.css';
import { DAY_SECONDS, WEATHERS, type Weather } from './sim/data';
import { Game, type DayState, type GameEvent } from './sim/game';
import { START } from './sim/lake';
import { Store } from './store';
import { Hud } from './view/hud';
import { bindInput } from './view/input';
import { BUMP, DRIVE_GUIDE, FACE_GUIDE, FOULED, LOST, LURE_GUIDE, TOO_CLOSE, noFishMessage, periodMessage, refuseMessage } from './view/messages';
import { MapScene } from './view/map-scene';
import { LakeScene } from './view/scene';
import { Prep, openSheet, showCatch, showHowto, showResult, showSheet, showTitle } from './view/screens';
import { Sound } from './view/sound';

const $ = (id: string) => document.getElementById(id)!;
const touch = matchMedia('(pointer: coarse)').matches;
const AUTOSAVE_SECONDS = 5;

const store = new Store();
const hint = touch ? 'touch' : 'mouse';

/** タイトルの背景。葦の入り江の前に浮かべておく */
function backdrop(): Game {
  const g = new Game({ seed: 3, boat: { x: 80, y: 66, heading: 0 }, weatherId: 'sunny', lures: store.data.lures, time: 0, catches: [] }, 3);
  g.chooseFace();
  g.setFace(-2.5);
  g.startFishing();
  return g;
}

let game = backdrop();
let playing = false;
let nextWeather: Weather = WEATHERS[0];
let refusedThisCast = false;
let sinceSave = 0;

const scene = new LakeScene(game);
const map = new MapScene(game);
const hud = new Hud(game);
const sound = new Sound();
const prep = new Prep();
sound.enabled = store.data.sound;

const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
const phaser = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'stage',
  width: innerWidth * dpr(),
  height: innerHeight * dpr(),
  backgroundColor: '#7cc7cf',
  scale: { mode: Phaser.Scale.NONE, zoom: 1 / dpr() },
  input: { mouse: false, touch: false, keyboard: false },
  audio: { noAudio: true },
  banner: false,
  scene: [scene, map],
});
window.addEventListener('resize', () => {
  phaser.scale.setZoom(1 / dpr());
  phaser.scale.resize(innerWidth * dpr(), innerHeight * dpr());
});

function setGame(next: Game) {
  game = next;
  scene.show(game);
  map.show(game);
  hud.show(game);
}

function saveDay() {
  sinceSave = 0;
  if (playing && game.phase !== 'over' && game.time < DAY_SECONDS) store.save({ day: game.toSave() });
}

function startDay(day: DayState) {
  setGame(new Game(day));
  playing = true;
  saveDay();
  if (store.data.days === 0 && day.time === 0) showHowto(touch, true);
  else resumePlay();
}

function resumePlay() {
  showSheet(null);
  if (game.phase === 'drive' && !game.boat.target) hud.tip(DRIVE_GUIDE[hint], 6);
}

function startFishing() {
  if (!game.startFishing()) {
    hud.tip(TOO_CLOSE);
    return;
  }
  scene.show(game);
  saveDay();
  hud.tip(touch ? '画面を長押しして、離すと投げる' : '左ボタンを長押しして、離すと投げる', 5);
}

function chooseFace() {
  game.chooseFace();
  hud.tip(FACE_GUIDE[hint], 6);
}

function goTitle() {
  saveDay();
  playing = false;
  setGame(backdrop());
  showTitle(store.data);
}

function prepareDay() {
  nextWeather = WEATHERS[Math.floor(Math.random() * WEATHERS.length)];
  prep.open(nextWeather, store.data.lures);
}

function handle(e: GameEvent) {
  switch (e.type) {
    case 'cast':
      refusedThisCast = false;
      sound.cast();
      break;
    case 'splash':
      scene.splash(e.x, 0.25 + 0.75 * e.loud);
      sound.splash(e.loud);
      hud.tip(LURE_GUIDE[game.lureId], 4);
      break;
    case 'twitch':
      if (game.lure && game.lure.y < 12) {
        scene.splash(game.lure.x, 0.15);
        sound.pop();
      } else sound.twitch();
      break;
    case 'bump':
      hud.tip(BUMP, 2.5);
      break;
    case 'fouled':
      hud.tip(FOULED, 4);
      break;
    case 'period':
      hud.tip(periodMessage(e.period, game.weather), 6);
      break;
    case 'notice':
      sound.notice();
      hud.tip('バスが追ってきた。輪がいっぱいになると食いつく', 2.5);
      break;
    case 'refuse':
      refusedThisCast = true;
      hud.tip(refuseMessage(e.reason, game.lureId));
      break;
    case 'bite':
      hud.tip('', 0);
      sound.bite();
      if (e.bass.y < 40) {
        scene.splash(e.bass.x, 1);
        sound.splash(0.8);
      }
      scene.shake(0.8);
      navigator.vibrate?.(60);
      break;
    case 'hooked':
      sound.hook();
      scene.shake(1);
      hud.tip('掛かった。引かれたら離し、弱まったら巻こう', 3.5);
      break;
    case 'fightMove':
      if (e.move === 'run') sound.run();
      if (e.move === 'jump') {
        hud.tip('跳ねる。巻くのを止めて', 1.4);
        setTimeout(() => {
          if (!game.fight) return;
          scene.splash(game.fight.bass.x, 0.9);
          sound.splash(0.8);
        }, 280);
      }
      break;
    case 'fightEnd':
      if (e.result === 'landed' && e.caught) {
        hud.tip('', 0);
        scene.splash(e.bass.x, 0.8);
        sound.landed();
        scene.paintBass($('cardFish') as HTMLCanvasElement);
        showCatch(e.caught, game.catches.length, store.recordCatch(e.caught));
        hud.showTotal();
        saveDay();
      } else if (e.result !== 'landed') {
        if (e.result === 'snapped') sound.snap();
        else sound.lose();
        hud.tip(LOST[e.result], 6);
      }
      break;
    case 'retrieved':
      if (!e.noticed && !refusedThisCast) hud.tip(noFishMessage(game.period, game.weather));
      break;
    case 'dayOver': {
      playing = false;
      hud.tip('', 0);
      sound.dayOver();
      const result = store.finishDay(game.catches);
      showResult(game.catches, result, store.save());
      break;
    }
  }
}

phaser.events.on(Phaser.Core.Events.STEP, (_time: number, delta: number) => {
  const dt = Math.min(delta / 1000, 0.1);
  const active = playing && !openSheet();
  if (active) {
    game.update(dt);
    sinceSave += dt;
    if (sinceSave > AUTOSAVE_SECONDS) saveDay();
    if (game.holding && (game.phase === 'work' || game.phase === 'fight')) sound.reel(game.fight?.tension ?? 0.2);
  }
  sound.engine(active && game.phase === 'drive' ? game.boat.throttle : 0);
  for (const e of game.takeEvents()) handle(e);
  map.setShown(game.onMap);
  scene.setShown(!game.onMap);
  hud.update(dt);
});

bindInput($('stage'), () => game, scene, map, { chooseFace, startFishing }, () => !playing || openSheet() !== null);

/** 押したあとにスペースで再び押されないよう、選択を外す */
const onClick = (id: string, run: () => void) =>
  $(id).addEventListener('click', () => {
    $(id).blur();
    sound.unlock();
    run();
  });

onClick('newDay', prepareDay);
onClick('resume', () => store.data.day && startDay(store.data.day));
onClick('prepBack', goTitle);
onClick('go', () => {
  // 途中の1日を残したまま新しく始めるときは、そこまでの釣果を記録に入れる
  if (store.data.day) store.finishDay(store.data.day.catches);
  store.save({ lures: prep.lures });
  startDay({ seed: Math.floor(Math.random() * 1e9), boat: { ...START }, weatherId: nextWeather.id, lures: prep.lures, time: 0, catches: [] });
});
onClick('move', () => game.drive());
onClick('turn', chooseFace);
onClick('unface', () => game.drive());
onClick('fishHere', chooseFace);
onClick('menu', () => {
  game.cancelPress();
  showHowto(touch, false);
});
onClick('continue', resumePlay);
onClick('toTitle', goTitle);
onClick('resultHome', goTitle);
onClick('again', prepareDay);
onClick('next', () => {
  game.next();
  showSheet(null);
});
onClick('recall', () => game.recall());

const labelSound = () => {
  $('sound').textContent = sound.enabled ? '音を消す' : '音を出す';
  $('sound').setAttribute('aria-pressed', String(sound.enabled));
};
labelSound();
onClick('sound', () => {
  sound.enabled = !sound.enabled;
  store.save({ sound: sound.enabled });
  labelSound();
});

$('flick').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  game.flick();
});
$('flick').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') game.flick();
});
window.addEventListener('pagehide', saveDay);

hud.show(game);
showTitle(store.data);
if (import.meta.env.DEV) Object.defineProperties(window, { __game: { get: () => game }, __map: { value: map } });
