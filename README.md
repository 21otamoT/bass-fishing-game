# バス釣りゲーム

Phaser 4、TypeScript、Viteで作った2Dのバス釣りゲームです。ボートで湖を走り、好きな場所と向きで釣ります。1日約5分で、上位3匹の合計重量の自己ベストを目指します。Node.js 22以降で動かします。

```
npm install
npm run dev      # 開発用に起動
npm test         # 釣りの計算のテスト
npm run build    # dist/index.html に1ファイルで出力
```

## 構成

- `src/sim/` 釣りの計算。画面を参照しないので単体でテストできる
  - `data.ts` ルアー、天気、時間の数値。調整はまずここから
  - `lake.ts` 湖の地形、障害物、魚の配置と、ボートから見た断面の切り出し
  - `boat.ts` ボートの動き
  - `bass.ts` バスの食い気と見切り
  - `lure.ts` ルアーの飛び方と沈み方
  - `fight.ts` 糸の張りとバスの引き
  - `game.ts` 投げてから釣るまでと、1日の進行
- `src/store.ts` 記録の保存(ブラウザのlocalStorage)
- `src/view/` 画面、操作、音。`map-scene.ts` が湖の地図、`scene.ts` が横から見た釣り場。絵は `art.ts` と `map-art.ts` がコードで描く
- `tests/` 決まった遊び方で何度も釣らせ、狙った難しさになっているかを確かめる
