/** 効果音。音声ファイルを使わず、その場で合成する。 */
export class Sound {
  enabled = true;
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastClick = 0;

  /** ブラウザの制限により、最初の操作の中で呼ぶ */
  unlock() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.out = this.ctx.createGain();
        this.out.gain.value = 0.5;
        this.out.connect(this.ctx.destination);
        this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      void this.ctx.resume().catch(() => {});
    } catch {
      this.ctx = null; // 音が使えない環境では無音で遊べる
    }
  }

  private motor: { osc: OscillatorNode; gain: GainNode } | null = null;

  /** ボートのエンジン。0で止まる。毎フレーム呼ぶ */
  engine(throttle: number) {
    if (!this.ctx || !this.out) return;
    if (!this.motor) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const soft = this.ctx.createBiquadFilter();
      soft.type = 'lowpass';
      soft.frequency.value = 260;
      osc.type = 'sawtooth';
      gain.gain.value = 0;
      osc.connect(soft).connect(gain).connect(this.out);
      osc.start();
      this.motor = { osc, gain };
    }
    const t = this.ctx.currentTime;
    this.motor.osc.frequency.setTargetAtTime(42 + 58 * throttle, t, 0.1);
    this.motor.gain.gain.setTargetAtTime(this.enabled && throttle > 0.03 ? 0.06 + 0.1 * throttle : 0, t, 0.12);
  }

  splash(power: number) {
    this.hiss(0.18 + 0.4 * power, 900 + 500 * power, 0.12 + 0.3 * power);
  }
  cast() {
    this.hiss(0.22, 2600, 0.12);
  }
  pop() {
    this.tone(320, 120, 0.1, 0.18, 'sine');
    this.hiss(0.12, 1200, 0.1);
  }
  dayOver() {
    [659, 523, 392].forEach((f, i) => this.tone(f, f, 0.5, 0.14, 'sine', i * 0.28));
  }
  twitch() {
    this.tone(190, 260, 0.08, 0.1, 'triangle');
  }
  notice() {
    this.tone(520, 660, 0.12, 0.08, 'sine');
  }
  bite() {
    this.tone(880, 880, 0.09, 0.22, 'square');
    this.tone(1320, 1320, 0.16, 0.2, 'square', 0.1);
  }
  hook() {
    this.tone(140, 70, 0.2, 0.4, 'triangle');
  }
  run() {
    for (let i = 0; i < 9; i++) this.tone(1500, 1300, 0.03, 0.06, 'square', i * 0.055);
  }
  snap() {
    this.tone(1400, 180, 0.16, 0.25, 'sawtooth');
  }
  lose() {
    this.tone(330, 220, 0.3, 0.15, 'triangle');
  }
  landed() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.22, 0.16, 'triangle', i * 0.11));
  }
  /** 巻いている間、毎フレーム呼ぶ */
  reel(tension: number) {
    const now = this.ctx?.currentTime ?? 0;
    if (now - this.lastClick < 0.085) return;
    this.lastClick = now;
    this.tone(700 + 700 * tension, 500 + 500 * tension, 0.02, 0.035, 'square');
  }

  private tone(from: number, to: number, len: number, vol: number, type: OscillatorType, delay = 0) {
    if (!this.enabled || !this.ctx || !this.out) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + len);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + len);
    osc.connect(gain).connect(this.out);
    osc.start(t);
    osc.stop(t + len);
  }

  private hiss(len: number, freq: number, vol: number) {
    if (!this.enabled || !this.ctx || !this.out || !this.noise) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(filter).connect(gain).connect(this.out);
    src.start(t);
    src.stop(t + len);
  }
}
