import { FIELD } from '../sim/data';
import type { Game } from '../sim/game';
import type { MapScene } from './map-scene';
import type { LakeScene } from './scene';

/** 上にはじいたと見なす移動量と時間 */
const FLICK_PX = 30;
const FLICK_MS = 220;

export function bindInput(stage: HTMLElement, current: () => Game, scene: LakeScene, map: MapScene, actions: { chooseFace: () => void; startFishing: () => void }, blocked: () => boolean) {
  let pointer: number | null = null;
  let lastY = 0;
  let trail: { y: number; t: number }[] = [];

  const aimAt = (e: PointerEvent) => {
    const p = scene.screenToWorld(e.clientX, e.clientY);
    const dx = Math.max(1, p.x - FIELD.tip.x);
    current().setAngle((Math.atan2(FIELD.tip.y - p.y, dx) * 180) / Math.PI);
  };

  // 地図の上の操作
  const onMap = () => current().onMap;
  const point = (e: PointerEvent) => {
    const g = current();
    const p = map.screenToMeters(e.clientX, e.clientY);
    if (g.phase === 'drive') g.boat.target = p;
    else g.setFace(Math.atan2(p.y - g.boat.y, p.x - g.boat.x));
  };
  const keys = new Set<string>();
  const steer = () => {
    const axis = (a: string, b: string) => (keys.has(b) ? 1 : 0) - (keys.has(a) ? 1 : 0);
    current().boat.steer = { x: axis('ArrowLeft', 'ArrowRight'), y: axis('ArrowUp', 'ArrowDown') };
  };

  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  stage.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (blocked()) return;
    if (onMap()) {
      if (e.button !== 0 || pointer !== null) return;
      pointer = e.pointerId;
      stage.setPointerCapture(e.pointerId);
      point(e);
      return;
    }
    if (e.pointerType === 'mouse' && e.button === 2) {
      current().flick();
      return;
    }
    if (e.button !== 0 || pointer !== null) return;
    pointer = e.pointerId;
    lastY = e.clientY;
    trail = [{ y: e.clientY, t: e.timeStamp }];
    stage.setPointerCapture(e.pointerId);
    if (e.pointerType === 'mouse') aimAt(e);
    current().press();
  });
  stage.addEventListener('pointermove', (e) => {
    if (blocked()) return;
    if (onMap()) {
      // 向きを選ぶときは、マウスを動かすだけで先に見せる
      if (e.pointerId === pointer || (current().phase === 'face' && e.pointerType === 'mouse')) point(e);
      return;
    }
    if (e.pointerType === 'mouse') {
      // 左ボタンを押したままの右クリックは pointermove で届く
      if (e.button === 2 && e.buttons & 2) current().flick();
      // 力をためている間は画面が動くので、マウスを動かしたときだけ向きを変える
      if (current().phase === 'aim' || (current().phase === 'charge' && (e.movementX || e.movementY))) aimAt(e);
      return;
    }
    if (e.pointerId !== pointer) return;
    if (current().phase === 'charge') current().setAngle(current().angle + (lastY - e.clientY) * 0.25);
    lastY = e.clientY;
    trail.push({ y: e.clientY, t: e.timeStamp });
    trail = trail.filter((p) => e.timeStamp - p.t < FLICK_MS);
    if (current().phase !== 'charge' && trail[0].y - e.clientY > FLICK_PX) {
      trail = [];
      trail.push({ y: e.clientY, t: e.timeStamp });
      current().flick();
    }
  });
  const end = (cancelled: boolean) => (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    if (onMap()) {
      if (current().phase === 'face' && !cancelled) actions.startFishing();
      return;
    }
    if (cancelled) current().cancelPress();
    else current().release();
  };
  stage.addEventListener('pointerup', end(false));
  stage.addEventListener('pointercancel', end(true));
  window.addEventListener('blur', () => {
    pointer = null;
    keys.clear();
    steer();
    current().cancelPress();
  });

  // キーボードだけでも遊べるようにする
  window.addEventListener('keydown', (e) => {
    if (blocked()) return;
    const g = current();
    if (onMap()) {
      if (e.code.startsWith('Arrow')) {
        e.preventDefault();
        if (g.phase === 'drive') {
          keys.add(e.code);
          steer();
        } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') g.setFace(g.face + (e.code === 'ArrowLeft' ? -0.08 : 0.08));
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (g.phase === 'drive') actions.chooseFace();
        else actions.startFishing();
      }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) current().flick();
    } else if (e.code === 'ArrowDown') {
      e.preventDefault();
      if (!e.repeat) current().press();
    } else if (e.code === 'ArrowLeft') current().setAngle(current().angle + 2);
    else if (e.code === 'ArrowRight') current().setAngle(current().angle - 2);
    else if (e.code === 'KeyR') current().recall();
  });
  window.addEventListener('keyup', (e) => {
    if (keys.delete(e.code)) {
      steer();
      return;
    }
    if (e.code === 'ArrowDown') current().release();
  });
}
