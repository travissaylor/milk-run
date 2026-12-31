/** All sound is made here, from tones and noise. Nothing plays until the first touch, which is when browsers allow it. */
const midi = (n: number): number => 440 * 2 ** ((n - 69) / 12);
/** Music for each season: the key, its scale, chords as steps of that scale, and how fast it goes. */
const SEASONS = [
  { key: 67, scale: [0, 2, 4, 5, 7, 9, 11], bpm: 92, plans: [[0, 5, 3, 4], [0, 2, 3, 4], [3, 0, 1, 4]] },
  { key: 62, scale: [0, 2, 4, 5, 7, 9, 10], bpm: 98, plans: [[0, 3, 0, 4], [0, 6, 3, 0], [3, 0, 4, 0]] },
  { key: 64, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 84, plans: [[0, 3, 6, 2], [0, 6, 3, 4], [0, 2, 3, 0]] },
  { key: 65, scale: [0, 2, 4, 6, 7, 9, 11], bpm: 76, plans: [[0, 1, 0, 4], [0, 5, 1, 4], [3, 4, 0, 5]] },
];
/** How a bar may be broken up, in eighths. */
const RHYTHMS = [[2, 2, 4], [3, 1, 2, 2], [2, 1, 1, 4], [4, 2, 2], [3, 3, 2], [1, 1, 2, 4], [6, 2], [2, 4, 2]];
interface Song { season: number; plan: number[]; motif: { r: number[]; c: number[] }[]; bars: number; night: boolean }

export class Sound {
  private ctx: AudioContext | null = null; private fxOut!: GainNode; private songOut!: GainNode; private room!: GainNode; private noise!: AudioBuffer; private fxLevel = 0.8; private songLevel = 0.6; private last = new Map<string, number>(); private quiet = false; private touched = false;
  private bar = 0; private barAt = 0; private song: Song | null = null; private rest = 2; private note = 4; private season = 0; private night = false; private coin = 0; private coinAt = 0; private birdAt = 0;

  /** Builds everything while the game loads. Doing it in the first touch would hold that touch up. */
  build(): void {
    if (typeof AudioContext === 'undefined' || this.ctx) return; const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    // Play alongside the player's own music and respect the silent switch.
    if (session) try { session.type = 'ambient'; } catch { /* older systems */ }
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' })), squash = ctx.createDynamicsCompressor(); squash.threshold.value = -18; squash.ratio.value = 6; squash.attack.value = 0.004; squash.release.value = 0.16; squash.connect(ctx.destination);
    this.fxOut = ctx.createGain(); this.songOut = ctx.createGain(); this.fxOut.connect(squash); this.songOut.connect(squash);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // A small wooden room, so nothing sounds as if it were made of wires.
    const n = Math.round(ctx.sampleRate * 1.3), air = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const a = air.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += ((Math.random() * 2 - 1) - lp) * (0.5 - 0.42 * t); a[i] = lp * (1 - t) ** 3.2; } }
    const verb = ctx.createConvolver(); verb.buffer = air; this.room = ctx.createGain(); this.room.gain.value = 0.32; this.room.connect(verb); verb.connect(squash); this.songOut.connect(this.room); const send = ctx.createGain(); send.gain.value = 0.45; this.fxOut.connect(send); send.connect(this.room);
    this.levels(this.fxLevel, this.songLevel); this.barAt = ctx.currentTime + 0.2; void ctx.suspend().catch(() => undefined);
  }
  /** Call from any touch or key. Starts the audio, or wakes it when the system has put it to sleep. */
  wake(): void { this.build(); if (!this.ctx) return; this.touched = true; if (this.ctx.state !== 'running' && !this.quiet) void this.ctx.resume().catch(() => undefined); }
  get state(): string { return this.ctx?.state ?? 'none'; }
  sleep(on: boolean): void { this.quiet = on; if (!this.ctx) return; if (on) void this.ctx.suspend().catch(() => undefined); else if (this.touched) void this.ctx.resume().catch(() => undefined); }
  levels(fx: number, song: number): void { this.fxLevel = fx; this.songLevel = song; if (!this.ctx) return; this.fxOut.gain.setTargetAtTime(fx * fx * 0.95, this.ctx.currentTime, 0.03); this.songOut.gain.setTargetAtTime(song * song * 0.62, this.ctx.currentTime, 0.05); }
  /** Limits how often a sound may repeat, so a busy railway stays crisp. */
  private gate(id: string, gap: number): boolean { if (!this.ctx || this.ctx.state !== 'running' || this.fxLevel <= 0) return false; const now = this.ctx.currentTime; if (now - (this.last.get(id) ?? -9) < gap) return false; this.last.set(id, now); return true; }
  private tone(f0: number, f1: number, t: number, vol: number, type: OscillatorType = 'sine', delay = 0, out: AudioNode = this.fxOut, attack = 0.004): void {
    const ctx = this.ctx!, at = ctx.currentTime + Math.max(0, delay), o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, at); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + t);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(t, attack + 0.01)); o.connect(g).connect(out); o.start(at); o.stop(at + t + 0.05);
  }
  private hiss(f0: number, q: number, t: number, vol: number, type: BiquadFilterType = 'bandpass', delay = 0, f1 = f0, out: AudioNode = this.fxOut, attack = 0.002): void {
    const ctx = this.ctx!, at = ctx.currentTime + Math.max(0, delay), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(f1, at + t);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + t); s.connect(f).connect(g).connect(out); s.start(at, Math.random() * 0.5); s.stop(at + t + 0.05);
  }
  private bell(f: number, vol: number, t = 0.9, delay = 0, out: AudioNode = this.fxOut): void { this.tone(f, f, t, vol, 'sine', delay, out, 0.003); this.tone(f * 2.76, f * 2.74, t * 0.45, vol * 0.3, 'sine', delay, out, 0.002); this.tone(f * 5.4, f * 5.3, t * 0.16, vol * 0.12, 'sine', delay, out, 0.002); }
  private run(notes: number[], step: number, vol: number, t = 0.5): void { notes.forEach((n, i) => this.bell(midi(n), vol, t, i * step)); }

  /** A steam whistle. Every engine has her own three notes. */
  toot(engine: string, vol = 1): void {
    if (!this.gate('toot', 0.35)) return; const base: Record<string, number> = { dot: 79, badger: 70, bee: 84, plum: 74, ox: 62, swift: 77, kettle: 67, lark: 72, twins: 65, glow: 88, comet: 69, mossy: 66 }, b = base[engine] ?? 74, two = engine === 'twins' ? 2 : 1;
    for (let k = 0; k < two; k++) for (const [at, len] of [[0, 0.16], [0.22, 0.5]]) for (const [i, up] of [0, 4, 7].entries()) { const f = midi(b + up + k * 2); this.tone(f * 0.985, f, len, 0.075 * vol, 'triangle', at + k * 0.75, this.fxOut, 0.03); this.tone(f * 1.004, f * 1.006, len, 0.03 * vol, 'sine', at + k * 0.75, this.fxOut, 0.04); if (!i) this.hiss(f * 2, 3, len, 0.05 * vol, 'bandpass', at + k * 0.75, f * 2, this.fxOut, 0.02); }
  }
  /** Money coming in climbs a scale, so a busy minute plays a small tune. */
  sale(big: number, vol = 1): void {
    if (!this.gate('sale', 0.11)) return; const now = this.ctx!.currentTime; this.coin = now - this.coinAt < 1.6 ? this.coin + 1 : Math.floor(Math.random() * 3); this.coinAt = now; const penta = [0, 2, 4, 7, 9], n = 79 + penta[this.coin % 5] + 12 * Math.min(1, Math.floor(this.coin / 5) % 2), v = (0.07 + Math.min(0.07, big / 2500)) * vol;
    this.bell(midi(n), v, 0.35); this.bell(midi(n + 7), v * 0.7, 0.45, 0.055); if (big > 200) this.bell(midi(n + 12), v * 0.6, 0.6, 0.11);
  }
  play(id: string, vol = 1): void {
    if (this.ctx?.state !== 'running') return; const G = (gap: number) => this.gate(id, gap);
    switch (id) {
      case 'click': if (G(0.04)) { this.tone(620, 430, 0.045, 0.14, 'triangle'); this.hiss(2600, 1, 0.02, 0.05); } break;
      case 'open': if (G(0.08)) { this.hiss(1500, 0.7, 0.13, 0.075, 'bandpass', 0, 3600, this.fxOut, 0.03); this.tone(420, 560, 0.08, 0.07, 'triangle', 0.03); } break;
      case 'close': if (G(0.08)) this.hiss(3000, 0.7, 0.11, 0.06, 'bandpass', 0, 1200, this.fxOut, 0.02); break;
      case 'no': if (G(0.15)) { this.tone(233, 208, 0.13, 0.17, 'triangle'); this.tone(196, 175, 0.18, 0.15, 'triangle', 0.1); } break;
      case 'tick': if (G(0.035)) { this.tone(900 + Math.random() * 160, 700, 0.03, 0.07 * vol, 'triangle'); } break;
      case 'snap': if (G(0.08)) { this.tone(520, 780, 0.07, 0.16, 'triangle'); this.hiss(3200, 2, 0.03, 0.08); } break;
      // Hammers on rails, then a last clank as it all settles.
      case 'build': if (G(0.2)) { for (let i = 0; i < 5; i++) { const f = 1500 + Math.random() * 500; this.tone(f, f * 0.98, 0.09, 0.05, 'triangle', i * 0.075); this.hiss(900, 1.5, 0.05, 0.16, 'bandpass', i * 0.075); this.tone(170, 80, 0.07, 0.24, 'sine', i * 0.075); } this.bell(1180, 0.08, 0.5, 0.42); this.bell(1770, 0.06, 0.6, 0.47); } break;
      case 'lift': if (G(0.15)) { this.hiss(800, 1, 0.16, 0.16, 'bandpass', 0, 1800); this.tone(210, 420, 0.14, 0.17, 'triangle'); } break;
      case 'undo': if (G(0.1)) { this.tone(620, 310, 0.14, 0.15, 'triangle'); this.tone(470, 235, 0.16, 0.11, 'triangle', 0.09); } break;
      case 'buy': if (G(0.12)) { this.hiss(5200, 1.5, 0.06, 0.09); this.run([72, 79, 84], 0.07, 0.1, 0.4); } break;
      case 'sell': if (G(0.12)) this.run([84, 79], 0.08, 0.09, 0.3); break;
      case 'arrive': if (G(0.7)) { this.hiss(2400, 5, 0.32, 0.022 * vol, 'bandpass', 0, 1700, this.fxOut, 0.08); this.hiss(700, 0.6, 0.5, 0.05 * vol, 'lowpass', 0.18, 300, this.fxOut, 0.03); } break;
      case 'depart': if (G(0.9)) for (let i = 0; i < 5; i++) this.hiss(520 + (i % 2) * 120, 0.8, 0.13, 0.085 * vol * (1 - i * 0.12), 'bandpass', i * (0.27 - i * 0.022), 260, this.fxOut, 0.012); break;
      case 'grow': if (G(0.5)) { for (let i = 0; i < 6; i++) { this.tone(230 + (i % 3) * 40, 120, 0.06, 0.15, 'triangle', i * 0.1); this.hiss(1300, 2, 0.035, 0.1, 'bandpass', i * 0.1); } this.run([67, 71, 74, 79, 83], 0.1, 0.12, 0.8); } break;
      case 'milestone': if (G(1)) { const chord = [[55, 62, 67, 71], [60, 64, 67, 72], [62, 66, 69, 74], [67, 71, 74, 79]]; chord.forEach((c, i) => { for (const n of c) { this.tone(midi(n), midi(n), i === 3 ? 1.9 : 0.42, 0.075, 'sawtooth', i * 0.34, this.fxOut, 0.03); this.tone(midi(n), midi(n), i === 3 ? 2.1 : 0.45, 0.1, 'triangle', i * 0.34, this.fxOut, 0.02); } }); for (let i = 0; i < 12; i++) this.bell(midi([79, 83, 86, 91][i % 4] + (i > 7 ? 12 : 0)), 0.07, 1.2, 1.1 + i * 0.13); } break;
      case 'letter': if (G(0.4)) { this.hiss(4200, 0.8, 0.09, 0.09, 'bandpass', 0, 2500); this.hiss(3600, 0.8, 0.07, 0.07, 'bandpass', 0.12, 5200); this.bell(midi(83), 0.08, 0.6, 0.2); } break;
      case 'job': if (G(0.3)) this.run([74, 78, 81, 86], 0.085, 0.11, 0.6); break;
      case 'offer': if (G(0.5)) this.run([81, 76], 0.13, 0.075, 0.5); break;
      case 'feat': if (G(0.4)) this.run([76, 81, 85, 88, 93], 0.075, 0.1, 0.9); break;
      case 'task': if (G(0.3)) this.run([72, 76, 79, 84], 0.09, 0.12, 0.7); break;
      case 'bell': if (G(0.6)) { this.bell(midi(74), 0.14, 1.4); this.bell(midi(74), 0.11, 1.4, 0.45); } break;
      case 'page': if (G(0.07)) this.hiss(2400, 0.7, 0.12, 0.08, 'bandpass', 0, 4200, this.fxOut, 0.02); break;
      case 'cloth': if (G(1)) { this.hiss(420, 0.5, 1.3, 0.24, 'bandpass', 0, 2200, this.fxOut, 0.25); this.hiss(900, 0.6, 0.8, 0.15, 'bandpass', 0.5, 300, this.fxOut, 0.2); } break;
      case 'moo': if (G(0.7)) { for (const [m, v] of [[1, 0.16], [2.01, 0.09], [3.02, 0.05]]) { this.tone(128 * m, 168 * m, 0.3, v, 'sawtooth', 0, this.room, 0.08); this.tone(168 * m, 108 * m, 0.75, v, 'sawtooth', 0.26, this.room, 0.05); } } break;
      case 'honk': if (G(0.3)) for (const at of [0, 0.2]) { this.tone(390, 330, 0.13, 0.11, 'sawtooth', at, this.fxOut, 0.01); this.tone(785, 650, 0.12, 0.07, 'square', at, this.fxOut, 0.01); } break;
      case 'hello': if (G(0.2)) this.tone(520 + Math.random() * 180, 760 + Math.random() * 120, 0.13, 0.12, 'triangle', 0, this.fxOut, 0.02); break;
    }
  }

  // ---- Music ----

  scene(season: number, night: boolean): void { this.season = season; this.night = night; }
  private compose(): Song { const s = SEASONS[this.season], motif = () => ({ r: RHYTHMS[Math.floor(Math.random() * RHYTHMS.length)], c: Array.from({ length: 5 }, () => Math.floor(Math.random() * 5) - 2) }); return { season: this.season, plan: s.plans[Math.floor(Math.random() * s.plans.length)], motif: [motif(), motif(), motif()], bars: 24, night: this.night }; }
  /** Call often. Writes the next bar shortly before it is due. Every tune is new, and there is quiet between them. */
  tick(): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return; const now = ctx.currentTime; this.birds(now);
    if (this.barAt < now - 0.3) this.barAt = now + 0.06; if (this.barAt > now + 0.4) return; const at = this.barAt - now;
    if (this.rest > 0) { this.rest--; this.barAt += 2.4; return; }
    if (!this.song) { this.song = this.compose(); this.bar = 0; this.note = 4; }
    const s = this.song, S = SEASONS[s.season], e = 30 / (S.bpm * (s.night ? 0.78 : 1)); this.barAt += e * 8; if (this.songLevel > 0) this.playBar(s, S, e, at);
    if (++this.bar >= s.bars) { this.song = null; this.rest = 4 + Math.floor(Math.random() * 5); }
  }
  private playBar(s: Song, S: (typeof SEASONS)[number], e: number, at: number): void {
    const out = this.songOut, b = this.bar, root = s.plan[b % 4], deg = (d: number, oct = 0): number => { const i = ((d % 7) + 7) % 7; return midi(S.key + S.scale[i] + 12 * (Math.floor(d / 7) + oct)); }, intro = b < 2, last = b >= s.bars - 2;
    // Bass: plucked, on one and on the and of three.
    const pluck = (f: number, t: number, v: number, w: number) => { this.tone(f, f, t, v, 'triangle', at + w, out, 0.006); this.tone(f * 2, f * 2, t * 0.4, v * 0.25, 'sine', at + w, out, 0.004); };
    pluck(deg(root, -2), e * 3.4, 0.34, 0); if (!s.night && !last) { pluck(deg(root + 4, -2), e * 2, 0.22, e * 4); if (b % 2) pluck(deg(root + 2, -2), e * 1.2, 0.16, e * 6.5); }
    // A soft reed holds the chord.
    for (const d of [0, 2, 4]) { const f = deg(root + d, -1); this.tone(f, f, e * 8.6, 0.055, 'triangle', at, out, e * 1.6); this.tone(f * 1.004, f * 1.004, e * 8.6, 0.028, 'sine', at, out, e * 2); }
    if (!s.night && !intro) [2, 3, 5, 6].forEach((i, k) => { const f = deg(root + [4, 2, 4, 7][k], 0); this.tone(f, f, e * 1.3, 0.045, 'triangle', at + i * e + (i % 2 ? e * 0.12 : 0), out, 0.006); });
    if (!s.night && !intro && !last) for (const i of [1, 3, 5, 7]) this.hiss(5200, 1.2, 0.045, i % 4 === 3 ? 0.034 : 0.02, 'bandpass', at + i * e, 4200, out);
    if (intro || (b % 8 > 5 && b % 16 < 8)) return;
    // The tune. A small idea comes back three times, changed a little to fit the chord below it.
    const m = s.motif[[0, 1, 0, 2][(b >> 1) % 4 === 3 ? 3 : b % 4]], long = last || b % 4 === 3; let w = 0; const r = long ? [Math.min(4, m.r[0]), 8 - Math.min(4, m.r[0])] : m.r;
    r.forEach((len, i) => {
      const strong = w % 4 === 0; let n = this.note + (m.c[i % m.c.length] || (i ? 1 : 0)); n = Math.max(1, Math.min(10, n)); if (strong || long) { let best = n, bd = 9; for (let q = n - 2; q <= n + 2; q++) { const o = (((q - root) % 7) + 7) % 7; if ((o === 0 || o === 2 || o === 4) && Math.abs(q - n) < bd) { bd = Math.abs(q - n); best = q; } } n = best; } if (last && i === r.length - 1) n = n > 5 ? 7 : 0; this.note = n;
      const f = deg(n, s.night ? 1 : 0), t = at + w * e + (w % 2 ? e * 0.12 : 0); if (s.night || s.season === 3) this.bell(f, 0.16, Math.max(0.9, len * e * 1.7), t, out); else { this.tone(f, f, len * e * 1.05 + 0.12, 0.15, 'triangle', t, out, 0.018); this.tone(f * 2, f * 2, len * e * 0.7, 0.03, 'sine', t, out, 0.02); this.tone(f * 1.005, f * 1.005, len * e + 0.1, 0.06, 'sine', t, out, 0.03); } w += len;
    });
  }
  /** Small sounds from the land itself: birds by day, crickets on summer nights, wind in winter. */
  private birds(now: number): void {
    if (now < this.birdAt || this.fxLevel <= 0) return; this.birdAt = now + 4 + Math.random() * 11; const v = 0.02 + Math.random() * 0.018;
    if (this.season === 3) { this.hiss(320, 2, 3.4, 0.03, 'bandpass', 0, 520, this.fxOut, 1.2); return; }
    if (this.night) { if (this.season !== 2) for (let i = 0; i < 9; i++) this.tone(4300, 4250, 0.035, v * 0.4, 'sine', i * 0.075 + Math.floor(i / 3) * 0.12); else { this.tone(420, 380, 0.32, v * 1.3, 'sine', 0, this.fxOut, 0.06); this.tone(430, 370, 0.6, v * 1.3, 'sine', 0.55, this.fxOut, 0.06); } return; }
    const f = 2300 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 5); for (let i = 0; i < n; i++) this.tone(f * (1 + (i % 2) * 0.16), f * (1.12 - (i % 3) * 0.1), 0.07 + Math.random() * 0.05, v, 'sine', i * 0.125, this.fxOut, 0.012);
  }
}
