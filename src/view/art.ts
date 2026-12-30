import type * as Phaser from 'phaser';
import { LURE_IDS, type LureId } from '../sim/data';

/** 仮の絵。すべてコードで描き、後で画像に差し替えられるよう名前で引く。 */
const RES = 2;

function paint(scene: Phaser.Scene, key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const tex = scene.textures.createCanvas(key, Math.ceil(w * RES), Math.ceil(h * RES));
  if (!tex) return;
  const c = tex.getContext();
  c.scale(RES, RES);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  draw(c);
  tex.refresh();
}

function gradient(c: CanvasRenderingContext2D, y0: number, y1: number, stops: [number, string][]) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

const fill = (c: CanvasRenderingContext2D, d: string, color: string | CanvasGradient) => {
  c.fillStyle = color;
  c.fill(new Path2D(d));
};
const stroke = (c: CanvasRenderingContext2D, d: string, color: string, width: number) => {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(new Path2D(d));
};

export const ART_SCALE = 1 / RES;
/** バスの絵の、口先から尾の付け根までの幅 */
export const BASS_BODY_WIDTH = 190;

export function createArt(scene: Phaser.Scene) {
  const skies: Record<string, [number, string][]> = {
    skyMorning: [[0, '#4fb0c6'], [0.45, '#8fd0d0'], [0.78, '#ffe9b8'], [1, '#ffd08f']],
    skyNoon: [[0, '#3f9ed6'], [0.5, '#7fc4e8'], [1, '#d9f1f2']],
    skyEvening: [[0, '#5b6fa8'], [0.4, '#c98a9c'], [0.75, '#ff9a5c'], [1, '#ffcf6e']],
    skyGrey: [[0, '#8fa3a8'], [0.6, '#b6c3c2'], [1, '#d8dccf']],
  };
  for (const [key, stops] of Object.entries(skies)) {
    paint(scene, key, 8, 512, (c) => {
      c.fillStyle = gradient(c, 0, 512, stops);
      c.fillRect(0, 0, 8, 512);
    });
  }
  paint(scene, 'water', 8, 400, (c) => {
    c.fillStyle = gradient(c, 0, 400, [[0, '#5cb8a4'], [0.12, '#2f988f'], [0.5, '#176873'], [1, '#0c414f']]);
    c.fillRect(0, 0, 8, 400);
  });
  paint(scene, 'sun', 240, 240, (c) => {
    const g = c.createRadialGradient(120, 120, 0, 120, 120, 120);
    g.addColorStop(0, '#fffbe6');
    g.addColorStop(0.28, '#fff4c6');
    g.addColorStop(0.3, 'rgba(255,240,190,.55)');
    g.addColorStop(1, 'rgba(255,236,180,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 240, 240);
  });
  paint(scene, 'cloud', 320, 90, (c) => {
    fill(c, 'M20 72C-4 70 4 46 30 50C34 22 78 16 94 36C112 6 172 6 184 34C210 20 246 30 246 50C284 42 318 58 300 72Z', '#fff6e2');
    fill(c, 'M20 72C60 58 120 66 170 60C220 56 270 66 300 72Z', '#ffe2bd');
  });
  for (const [key, color, light, seed] of [['hillsFar', '#8fc0b6', '#a9d0bf', 1], ['hillsNear', '#4f9180', '#66a58c', 4]] as const) {
    paint(scene, key, 1000, 170, (c) => {
      let d = 'M0 170L0 100';
      for (let x = 0; x <= 1000; x += 10) {
        const a = (x / 1000) * Math.PI * 2;
        d += `L${x} ${92 - 34 * Math.sin(a * 2 + seed) - 22 * Math.sin(a * 3 + seed * 2) - 7 * Math.sin(a * 11 + seed)}`;
      }
      fill(c, `${d}L1000 170Z`, gradient(c, 20, 170, [[0, light], [1, color]]));
      if (key === 'hillsNear') {
        c.fillStyle = '#3f7d6d';
        for (let x = 6; x < 1000; x += 17) {
          const h = 20 + ((x * 37) % 19);
          c.beginPath();
          c.ellipse(x, 170 - h * 0.35, 11, h * 0.75, 0, 0, 7);
          c.fill();
        }
      }
    });
  }
  paint(scene, 'ray', 260, 340, (c) => {
    c.fillStyle = gradient(c, 0, 340, [[0, 'rgba(230,255,220,.30)'], [1, 'rgba(230,255,220,0)']]);
    c.beginPath();
    c.moveTo(150, 0); c.lineTo(215, 0); c.lineTo(120, 340); c.lineTo(0, 340);
    c.fill();
  });

  // バス。左向き
  paint(scene, 'bass', 210, 96, (c) => {
    fill(c, 'M84 22C92 4 112 2 122 10L130 22Z', '#55702f');
    for (const x of [92, 101, 110, 119]) stroke(c, `M${x} 24L${x + 4} 8`, '#33481f', 1.5);
    fill(c, 'M132 23C142 2 164 8 168 32Z', '#64803a');
    fill(c, 'M136 68C142 88 160 86 160 62Z', '#64803a');
    fill(c, 'M84 72C84 92 104 90 104 72Z', '#7c9048');
    const body = 'M4 46C16 28 48 14 88 16C132 18 160 34 194 41L194 55C160 62 132 78 88 78C50 78 22 68 9 58C6 54 4 50 4 46Z';
    fill(c, body, gradient(c, 14, 78, [[0, '#3f5a26'], [0.34, '#77953f'], [0.56, '#c2c36c'], [0.76, '#f3ecc4'], [1, '#e4d7a4']]));
    c.save();
    c.clip(new Path2D(body));
    c.fillStyle = '#2f4420';
    for (let x = 60; x < 194; x += 13) {
      c.beginPath();
      c.ellipse(x, 47 + Math.sin(x) * 2, 8, 4.5 + ((x * 7) % 4), 0, 0, 7);
      c.fill();
    }
    stroke(c, 'M10 60C40 82 130 84 190 58', 'rgba(120,96,50,.35)', 5);
    c.restore();
    stroke(c, 'M56 24C66 38 66 58 54 72', '#2f4420', 2.5);
    fill(c, 'M66 54C82 50 90 58 88 66C78 68 68 64 66 54Z', '#a8ab58');
    stroke(c, 'M5 49C18 54 30 57 40 57', '#2b3a1c', 2.6);
    fill(c, 'M38 37a7 7 0 1 0-14 0a7 7 0 1 0 14 0', '#f0b63c');
    fill(c, 'M35 37a4 4 0 1 0-8 0a4 4 0 1 0 8 0', '#131a12');
    fill(c, 'M31 35a1.5 1.5 0 1 0-3 0a1.5 1.5 0 1 0 3 0', '#fff');
  });
  paint(scene, 'bassTail', 56, 72, (c) => {
    fill(c, 'M0 29C16 26 30 8 50 3C43 24 43 48 50 69C30 64 16 46 0 43Z', gradient(c, 0, 72, [[0, '#55702f'], [1, '#8b9b4c']]));
    for (const y of [14, 25, 36, 47, 58]) stroke(c, `M12 36L42 ${y}`, '#3b5124', 1.4);
  });

  for (const id of LURE_IDS) paint(scene, `lure-${id}`, 52, 44, (c) => drawLure(c, id));

  for (let i = 0; i < 3; i++) {
    paint(scene, `weed${i}`, 60, 150, (c) => {
      const tones = ['#2f7a48', '#4b9950', '#7ab95a'];
      for (let k = 0; k < 6; k++) {
        const x = 8 + k * 9;
        const lean = ((k * 13 + i * 17) % 23) - 11;
        const top = 8 + ((k * 31 + i * 23) % 62);
        fill(c, `M${x - 3.5} 150C${x - 5} 105 ${x + lean - 5} 75 ${x + lean} ${top}C${x + lean + 5} 80 ${x + 5} 108 ${x + 3.5} 150Z`, tones[(k + i) % 3]);
      }
    });
  }
  paint(scene, 'log', 330, 190, (c) => {
    const limbs: [string, number][] = [
      ['M20 176C100 166 170 150 306 96', 26], ['M120 160C132 118 118 80 92 44', 13], ['M112 92C130 74 142 58 146 34', 7],
      ['M196 138C204 100 224 70 226 24', 14], ['M222 74C246 60 258 46 262 20', 7], ['M214 96C196 84 186 70 182 52', 6], ['M286 104C304 92 316 74 318 54', 8],
    ];
    for (const [d, w] of limbs) stroke(c, d, '#33291f', w);
    c.translate(-1.5, -3);
    for (const [d, w] of limbs) stroke(c, d, '#6b5038', w * 0.6);
    c.translate(-1, -1.5);
    for (const [d, w] of limbs) stroke(c, d, '#90704c', w * 0.16);
  });
  // 立ち木。根元が下端
  paint(scene, 'trunk', 90, 300, (c) => {
    const limbs: [string, number][] = [['M46 300C40 200 50 110 44 14', 19], ['M46 150C64 128 74 112 78 84', 8], ['M43 96C28 80 20 66 18 42', 7], ['M47 226C30 210 20 200 12 178', 7]];
    for (const [d, w] of limbs) stroke(c, d, '#33291f', w);
    c.translate(-1.5, -2);
    for (const [d, w] of limbs) stroke(c, d, '#6f5740', w * 0.62);
    c.translate(-1.5, -1);
    for (const [d, w] of limbs) stroke(c, d, '#98795a', w * 0.16);
  });
  paint(scene, 'rock', 90, 46, (c) => {
    fill(c, 'M2 46C2 20 22 4 46 5C72 6 88 24 88 46Z', '#4a5146');
    fill(c, 'M10 30C16 14 32 8 46 9C60 10 70 16 74 22C54 18 28 20 10 30Z', '#78816b');
  });

  // 横から見たボート。甲板の高さが上から24
  paint(scene, 'boatSide', 370, 110, (c) => {
    fill(c, 'M22 30L2 22L6 16L30 16L34 30Z', '#2a2f33');
    fill(c, 'M4 26L24 26L20 74L30 88L10 92L4 76Z', '#3a4248');
    const hull = 'M20 26L356 20C346 52 318 74 270 78L40 78C28 70 22 50 20 26Z';
    fill(c, hull, gradient(c, 20, 78, [[0, '#fff8e6'], [0.42, '#fff8e6'], [0.43, '#e8452c'], [0.62, '#e8452c'], [0.63, '#0c3a44'], [1, '#082a32']]));
    stroke(c, 'M20 26L356 20', '#0c3a44', 5);
    fill(c, 'M96 24L100 0L128 0L132 24Z', '#0c3a44');
    fill(c, 'M100 4L126 4L128 13L99 13Z', '#2f988f');
    fill(c, 'M138 24L142 -2L156 -2L176 22Z', 'rgba(210,240,245,.75)');
    fill(c, 'M322 21L330 4L336 4L334 21Z', '#3a4248');
  });
  // 真上から見たボート。右が前
  paint(scene, 'boatTop', 96, 48, (c) => {
    const hull = 'M10 8C40 4 66 7 92 24C66 41 40 44 10 40C7 30 7 18 10 8Z';
    c.save();
    c.translate(2, 4);
    fill(c, hull, 'rgba(6,40,50,.4)');
    c.restore();
    fill(c, 'M0 18L12 18L12 30L0 30Z', '#2a2f33');
    fill(c, hull, '#e8452c');
    fill(c, 'M14 12C42 9 62 12 82 24C62 36 42 39 14 36Z', '#fff8e6');
    fill(c, 'M20 14L38 14L38 34L20 34Z', '#c9b98d');
    fill(c, 'M42 14C46 13 48 13 50 14L50 34C48 35 46 35 42 34Z', '#0c3a44');
    fill(c, 'M72 24a9 9 0 1 0-18 0a9 9 0 1 0 18 0', '#b93320');
    fill(c, 'M70 24a6.5 6.5 0 1 0-13 0a6.5 6.5 0 1 0 13 0', '#fffdf4');
    fill(c, 'M68 19C76 20 76 28 68 29Z', '#dcd0b0');
  });

  // 釣り人。足元が下端
  paint(scene, 'angler', 100, 150, (c) => {
    stroke(c, 'M44 92L38 142', '#2b4a63', 15);
    stroke(c, 'M52 92L60 142', '#355a78', 15);
    fill(c, 'M28 150C26 138 46 136 48 150Z', '#4b3628');
    fill(c, 'M52 150C52 138 72 138 72 150Z', '#5d4433');
    fill(c, 'M30 52C32 42 64 42 66 54L64 98L32 98Z', '#e8452c');
    fill(c, 'M30 52C34 46 42 45 44 46L42 98L32 98Z', '#b93320');
    stroke(c, 'M56 56C62 70 74 74 90 66', '#ff6a4a', 11);
    fill(c, 'M97 64a6 6 0 1 0-12 0a6 6 0 1 0 12 0', '#e8b48c');
    fill(c, 'M64 30a16 16 0 1 0-32 0a16 16 0 1 0 32 0', '#e8b48c');
    fill(c, 'M30 28C28 6 64 4 66 24L82 28C80 32 68 32 60 30Z', '#fff8e6');
    fill(c, 'M30 28C29 14 40 9 46 9C40 16 40 24 42 29Z', '#dcd0b0');
    fill(c, 'M60 34a2 2 0 1 0-4 0a2 2 0 1 0 4 0', '#22201c');
  });
}

export function drawLure(c: CanvasRenderingContext2D, id: LureId) {
  c.lineCap = 'round';
  if (id === 'spinnerbait') {
    stroke(c, 'M6 28L10 10L34 8', '#5b6570', 1.8);
    fill(c, 'M32 8C36 0 48 2 50 9C46 15 36 15 32 8Z', '#f6d46a');
    fill(c, 'M35 7C38 3 44 3 47 6C43 6 39 7 35 7Z', '#fffbe0');
    for (const [y, color] of [[24, '#ffe27a'], [28, '#fff'], [32, '#c8e05a'], [36, '#fff'], [40, '#ffe27a']] as const) stroke(c, `M14 30C26 ${26 + (y - 24) * 0.4} 34 ${y} 46 ${y}`, color, 3);
    fill(c, 'M4 29C6 21 18 22 20 30C16 37 7 36 4 29Z', '#fff8e6');
    fill(c, 'M12 28a2.2 2.2 0 1 0-4.4 0a2.2 2.2 0 1 0 4.4 0', '#22201c');
    return;
  }
  if (id === 'topwater') {
    fill(c, 'M10 14C22 6 40 10 48 22C38 30 20 32 8 26Z', '#f3f6ea');
    fill(c, 'M10 14C22 6 40 10 48 22C36 17 22 16 9 20Z', '#3d8f6a');
    fill(c, 'M10 13L3 20L9 27C13 23 13 17 10 13Z', '#e8452c');
    for (const x of [21, 38]) stroke(c, `M${x} 27L${x} 33M${x} 33C${x - 5} 40 ${x - 6} 34 ${x - 5} 33M${x} 33C${x + 5} 40 ${x + 6} 34 ${x + 5} 33`, '#5b6570', 1.6);
    fill(c, 'M20 18a2.6 2.6 0 1 0-5.2 0a2.6 2.6 0 1 0 5.2 0', '#22201c');
    return;
  }
  if (id === 'crankbait') {
    fill(c, 'M10 26L1 36L6 38L15 30Z', 'rgba(225,245,250,.95)');
    fill(c, 'M9 20C16 6 36 6 47 20C38 33 18 35 9 26Z', '#f6d46a');
    fill(c, 'M9 20C16 6 36 6 47 20C34 14 20 14 9 22Z', '#e8452c');
    for (const x of [24, 42]) stroke(c, `M${x} 29L${x} 34M${x} 34C${x - 5} 41 ${x - 6} 35 ${x - 5} 34M${x} 34C${x + 5} 41 ${x + 6} 35 ${x + 5} 34`, '#5b6570', 1.6);
    fill(c, 'M20 20a2.8 2.8 0 1 0-5.6 0a2.8 2.8 0 1 0 5.6 0', '#22201c');
    return;
  }
  if (id === 'jig') {
    for (const [y, color] of [[16, '#2f5a4a'], [21, '#4d7f52'], [26, '#23403a'], [31, '#4d7f52'], [36, '#2f5a4a']] as const) stroke(c, `M14 24C24 ${20 + (y - 16) * 0.4} 32 ${y} 47 ${y + 1}`, color, 3.2);
    stroke(c, 'M10 22C16 6 30 6 30 16', '#cfd6da', 1.8);
    fill(c, 'M20 24a8 8 0 1 0-16 0a8 8 0 1 0 16 0', '#33424a');
    fill(c, 'M12 20a2.5 2.5 0 1 0-5 0a2.5 2.5 0 1 0 5 0', '#8fa3ad');
    return;
  }
  stroke(c, 'M6 26C16 18 24 34 34 26C40 21 44 22 48 14', '#5a2f63', 8);
  stroke(c, 'M6 25C16 17 24 33 34 25C39 21 43 21 47 14', '#a45fae', 3.5);
  stroke(c, 'M12 24C10 36 24 38 24 29', '#cfd6da', 1.8);
  fill(c, 'M9 22a5 5 0 1 0-8 5a5 5 0 1 0 8-5', '#39434a');
}

/** 選択ボタンにも同じ絵を使う */
export function lureIcon(id: LureId): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = 156;
  el.height = 132;
  const c = el.getContext('2d')!;
  c.scale(3, 3);
  drawLure(c, id);
  return el;
}
