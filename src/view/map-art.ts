import { LAKE_H, LAKE_W, PLACES, type Lake } from '../sim/lake';
import { clamp, createRng, lerp } from '../sim/util';

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
/** 深さ(m)ごとの水の色 */
const WATER: [number, RGB][] = ([[0, '#a9dcae'], [0.8, '#6cc6a8'], [1.8, '#3ea99c'], [3, '#24848b'], [4.2, '#176873'], [5.6, '#0f4f60']] as [number, string][]).map(([d, c]) => [d, hex(c)]);
const SAND = hex('#ecd9a0');
const GRASS = hex('#7fb35a');
const WOODS = hex('#5f9a4a');

function waterColor(d: number): RGB {
  for (let i = 1; i < WATER.length; i++) {
    if (d <= WATER[i][0]) {
      const t = (d - WATER[i - 1][0]) / (WATER[i][0] - WATER[i - 1][0]);
      return [0, 1, 2].map((k) => lerp(WATER[i - 1][1][k], WATER[i][1][k], t)) as RGB;
    }
  }
  return WATER[WATER.length - 1][1];
}

/** 湖を真上から描く。px は1mあたりの画素数。地図の画面と準備画面で同じ絵を使う。 */
export function paintLake(canvas: HTMLCanvasElement, lake: Lake, px: number) {
  const w = Math.round(LAKE_W * px);
  const h = Math.round(LAKE_H * px);
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d')!;
  const img = c.createImageData(w, h);
  for (let j = 0, at = 0; j < h; j++) {
    for (let i = 0; i < w; i++, at += 4) {
      const d = lake.depthAt(i / px, j / px);
      let rgb: RGB;
      if (d < -0.55) rgb = d < -1.5 ? WOODS : GRASS;
      else if (d < 0) rgb = SAND;
      else {
        // 1mごとの段で深さを読めるようにする
        const step = Math.floor(d);
        rgb = waterColor(clamp(lerp(step + 0.5, d, 0.45), 0, 5.6));
        if (d < 0.16) rgb = [236, 247, 226];
      }
      img.data[at] = rgb[0];
      img.data[at + 1] = rgb[1];
      img.data[at + 2] = rgb[2];
      img.data[at + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  c.save();
  c.scale(px, px);
  c.lineCap = 'round';
  const rng = createRng(7);

  const blob = (x: number, y: number, r: number, color: string, squash = 1) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, r, r * squash, 0, 0, 7);
    c.fill();
  };
  // 岸の木
  for (let i = 0; i < 900; i++) {
    const x = rng() * LAKE_W;
    const y = rng() * LAKE_H;
    if (lake.depthAt(x, y) > -1) continue;
    const r = 1.8 + rng() * 2;
    blob(x + 0.8, y + 1, r, 'rgba(30,60,40,.35)');
    blob(x, y, r, rng() < 0.5 ? '#3f7d4d' : '#4b8f54');
    blob(x - r * 0.25, y - r * 0.3, r * 0.55, '#6fae63');
  }
  for (const s of lake.weeds) {
    blob(s.x, s.y, s.r, 'rgba(70,140,80,.45)');
    for (let i = 0; i < 16; i++) {
      const a = rng() * 7;
      const d = Math.sqrt(rng()) * s.r;
      const x = s.x + Math.cos(a) * d;
      const y = s.y + Math.sin(a) * d;
      if (lake.depthAt(x, y) < 0.3) continue;
      c.strokeStyle = ['#2f7a48', '#4b9950', '#8cc35f'][i % 3];
      c.lineWidth = 0.35;
      c.beginPath();
      for (const k of [-0.7, 0, 0.7]) {
        c.moveTo(x, y + 0.6);
        c.lineTo(x + k, y - 1);
      }
      c.stroke();
    }
  }
  for (const r of lake.rocks) {
    blob(r.x + 0.3, r.y + 0.4, r.size * 1.15, 'rgba(8,40,50,.4)', 0.8);
    blob(r.x, r.y, r.size * 1.1, '#6f7a6b', 0.8);
    blob(r.x - r.size * 0.25, r.y - r.size * 0.25, r.size * 0.6, '#a3ab93', 0.7);
  }
  const branch = (x: number, y: number, a: number, len: number, width: number) => {
    const line = (dx: number, dy: number, color: string, k: number) => {
      c.strokeStyle = color;
      const seg = (x0: number, y0: number, b: number, l: number, wd: number) => {
        c.lineWidth = wd * k;
        c.beginPath();
        c.moveTo(x0 + dx, y0 + dy);
        c.lineTo(x0 + dx + Math.cos(b) * l, y0 + dy + Math.sin(b) * l);
        c.stroke();
      };
      const sx = x - Math.cos(a) * len * 0.5;
      const sy = y - Math.sin(a) * len * 0.5;
      seg(sx, sy, a, len, width);
      seg(x, y, a + 0.9, len * 0.32, width * 0.6);
      seg(x + Math.cos(a) * len * 0.2, y + Math.sin(a) * len * 0.2, a - 0.8, len * 0.28, width * 0.55);
    };
    line(0.35, 0.45, 'rgba(8,40,50,.4)', 1.1);
    line(0, 0, '#5b4632', 1);
    line(-0.1, -0.12, '#98795a', 0.4);
  };
  for (const l of lake.logs) branch(l.x, l.y, rng() * 7, 6.5 * l.size, 0.95);
  for (const t of lake.trunks) {
    blob(t.x + 0.4, t.y + 0.5, 1.05, 'rgba(8,40,50,.4)');
    blob(t.x, t.y, 0.95, '#5b4632');
    blob(t.x - 0.1, t.y - 0.1, 0.6, '#b08d68');
    blob(t.x - 0.1, t.y - 0.1, 0.25, '#7d5b3f');
  }
  // 桟橋
  let shoreX = 20;
  while (lake.depthAt(shoreX, 122) < -0.3) shoreX += 0.5;
  c.fillStyle = 'rgba(8,40,50,.35)';
  c.fillRect(shoreX - 3, 121.4, 17, 2.8);
  c.fillStyle = '#a67c55';
  c.fillRect(shoreX - 3, 120.6, 17, 2.8);
  c.fillStyle = '#7d5b3f';
  for (let x = shoreX - 2; x < shoreX + 14; x += 1.4) c.fillRect(x, 120.6, 0.18, 2.8);
  c.restore();
}

/** 釣り場の名前を書き込む。小さな地図用 */
export function labelLake(canvas: HTMLCanvasElement, px: number, size: number) {
  const c = canvas.getContext('2d')!;
  c.font = `700 ${size}px 'Zen Kaku Gothic New', sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  for (const p of PLACES) {
    c.strokeStyle = '#0b2f36';
    c.lineWidth = size * 0.3;
    c.strokeText(p.name, p.x * px, p.y * px);
    c.fillStyle = '#fff8e6';
    c.fillText(p.name, p.x * px, p.y * px);
  }
}

