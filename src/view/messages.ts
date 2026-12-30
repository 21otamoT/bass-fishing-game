import type { RefuseReason } from '../sim/bass';
import type { FightResult } from '../sim/fight';
import type { LureId, Period, Weather } from '../sim/data';

const rolling = (lure: LureId) => lure === 'spinnerbait' || lure === 'crankbait';

export function refuseMessage(reason: RefuseReason, lure: LureId): string {
  switch (reason) {
    case 'stoppedTooLong': return '見切られた。止めるのは一瞬だけにして、また巻こう';
    case 'monotone': return '見切られた。同じ速さが続くと飽きられる。一瞬止めてみよう';
    case 'tooFast': return '見切られた。このルアーは巻きすぎず、止めて待とう';
    case 'tooStill': return '見切られた。止めたままだと飽きられる。竿先で軽く動かそう';
    case 'spam': return '警戒された。竿先を動かしたら、少し間を置こう';
    case 'fouled': return '草に引っかかったルアーを見て離れた。早めに外そう';
    case 'tooShallow': return rolling(lure) ? 'ボートの近くまで来て引き返した。途中で一瞬止めて、食うきっかけを作ろう' : 'ボートの近くまで来て引き返した。沖でじっくり誘おう';
    case 'wary': return '最後まで警戒していた。ルアーや場所を変えてみよう';
    case 'splash': return '着水音でバスが逃げた。角度を下げて投げると静かになる';
    case 'lateHook': return '合わせが遅れた。食いついたら、すぐに竿先を上げよう';
  }
}

export const LOST: Record<Exclude<FightResult, 'landed'>, string> = {
  snapped: '糸が切れた。引かれている間は、巻くのをやめよう',
  slipped: '針が外れた。糸が緩んだら、巻いて張りを戻そう',
};

export const DRIVE_GUIDE = { touch: '行きたい所をタップ。魚探に魚が映ったら「ここで釣る」', mouse: '行きたい所をクリック。魚探に魚が映ったら「ここで釣る」' };
export const FACE_GUIDE = { touch: '投げたい向きをタップ', mouse: '投げたい向きをクリック' };
export const TOO_CLOSE = '岸が近すぎて投げられない。別の向きを選ぼう';
export const BUMP = '浅くて進めない。まわり道をしよう';
export const FOULED = '草に引っかかった。竿先を動かして外そう';
export const LAST_CALL = 'まもなく日が暮れる。最後の一投を';

export function noFishMessage(period: Period, weather: Weather): string {
  return period === 'noon' && !weather.dimAllDay
    ? 'バスの気配がなかった。日中は沖の深場や物陰を狙おう。ボートで移るのも手だ'
    : 'バスの気配がなかった。魚の影の近くを、同じ深さで通そう。ボートで移るのも手だ';
}

export function periodMessage(period: Period, weather: Weather): string {
  if (period === 'evening') return weather.dimAllDay ? '夕方になった。水面のルアーがまた効きやすい' : '夕方になった。バスが浅場へ戻り、水面にも出やすい';
  return weather.dimAllDay ? '昼になったが、日差しは弱い。バスは浅場に残っている' : '日が高くなった。バスは深場や物陰へ移っていく';
}

export const LURE_GUIDE: Record<LureId, string> = {
  topwater: '浮いたまま、竿先で動かしては2秒ほど止めよう',
  spinnerbait: '少し沈めてから巻き、ときどき一瞬だけ止めよう',
  crankbait: '巻いて潜らせよう。底に当たると食い気を誘う',
  jig: '底まで沈め、竿先で跳ねさせては2秒ほど止めよう',
  worm: '底まで沈め、竿先で動かしては2秒ほど止めよう',
};
