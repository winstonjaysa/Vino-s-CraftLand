// Studio-grade procedural Web Audio ASMR acoustic foley & coastal ambience engine.
// Crafted with physical material transients (kinetic sand, wooden tiles, river pebbles,
// water droplets, leaf rustles), stereo convolution reverb, and zero external audio files.

// Calm, warm woody kalimba/marimba pitches (low-mid register so taps feel earthy, never shrill)
const WOOD_SCALE_HZ = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
];

// Meditative warm open voicings for sparse distant felt-harp / wind-chime tones
const AMBIENT_CHORDS = [
  [196.0, 246.94, 293.66, 392.0], // Gadd9
  [220.0, 261.63, 329.63, 392.0], // Am7
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [196.0, 261.63, 329.63, 440.0], // C6/G
];

export type FoleyType =
  | 'terrain'
  | 'splash'
  | 'tree'
  | 'village'
  | 'castle'
  | 'road'
  | 'rock'
  | 'erase'
  | 'ui';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private wetSend: GainNode | null = null;
  private convolver: ConvolverNode | null = null;

  private pinkNoiseBuf: AudioBuffer | null = null;
  private brownNoiseBuf: AudioBuffer | null = null;

  private muted = false;
  private unlocked = false;

  private streakStep = 0;
  private lastPaintMs = 0;
  private lastFoleyMs = 0;
  private chimeTimer: number | null = null;
  private chordIndex = 0;

  private ambientNodes: AudioNode[] = [];
  private ambientSources: AudioScheduledSourceNode[] = [];

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Gentle master velvet bus: warm low-pass air tame + soft dynamics compressor
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.22;

      const warmthFilter = ctx.createBiquadFilter();
      warmthFilter.type = 'lowpass';
      warmthFilter.frequency.value = 8400;
      warmthFilter.Q.value = 0.5;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.62;

      this.dryBus = ctx.createGain();
      this.dryBus.gain.value = 0.88;

      this.wetSend = ctx.createGain();
      this.wetSend.gain.value = 0.28;

      this.convolver = ctx.createConvolver();
      this.convolver.buffer = this.createStereoReverbIR(ctx, 2.2, 2.8);

      const wetFilter = ctx.createBiquadFilter();
      wetFilter.type = 'lowpass';
      wetFilter.frequency.value = 2800;

      this.dryBus.connect(warmthFilter);
      this.wetSend.connect(this.convolver);
      this.convolver.connect(wetFilter);
      wetFilter.connect(warmthFilter);

      warmthFilter.connect(compressor);
      compressor.connect(master);
      master.connect(ctx.destination);

      this.masterGain = master;
      this.pinkNoiseBuf = this.createPinkNoiseBuffer(ctx, 4.0);
      this.brownNoiseBuf = this.createBrownNoiseBuffer(ctx, 6.0);
      this.unlocked = true;

      this.startAmbientSoundscape();
      this.startSparseFeltChimes();
    } catch {
      // Ignore if AudioContext is restricted
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.62, this.ctx.currentTime, 0.08);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playFoley(type: FoleyType): void {
    if (this.muted || !this.ctx || !this.dryBus || !this.wetSend) return;
    const ms = performance.now();

    // Prevent harsh overlapping buzz during fast drag strokes; keep an organic ASMR cadence
    if (type !== 'ui' && ms - this.lastFoleyMs < 52) return;
    this.lastFoleyMs = ms;

    if (ms - this.lastPaintMs < 460 && type !== 'ui') {
      this.streakStep = (this.streakStep + 1) % WOOD_SCALE_HZ.length;
    } else {
      this.streakStep = 0;
    }
    this.lastPaintMs = ms;

    const now = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 0.44;
    const pitchJitter = 0.96 + Math.random() * 0.08;
    const scaleHz = WOOD_SCALE_HZ[this.streakStep] * pitchJitter;

    switch (type) {
      case 'terrain':
        this.playKineticSandBrush(now, pan);
        break;
      case 'splash':
        this.playWaterDropletSplash(now, pan, pitchJitter);
        break;
      case 'tree':
        this.playLeafyRustleAndTwig(now, pan, scaleHz);
        break;
      case 'village':
        this.playWoodenBlockPlace(now, pan, scaleHz);
        break;
      case 'road':
        this.playCobblePebbleClicks(now, pan);
        break;
      case 'castle':
      case 'rock':
        this.playStoneThock(now, pan, type === 'castle' ? 0.92 : 1.08);
        break;
      case 'erase':
        this.playSoftBrushErase(now, pan);
        break;
      case 'ui':
        this.playSoftWoodenUiTick(now);
        break;
    }
  }

  // ==================== TACTILE ASMR MATERIAL SYNTHESIS ====================

  // 1. Soft kinetic sand / thick gouache brush stroke on mossy earth
  private playKineticSandBrush(now: number, pan: number): void {
    // Soft velvety bristle rustle (dual textured bands)
    this.triggerNoiseBurst(now, 0.13, 'bandpass', 1150 + Math.random() * 350, 1.3, 0.16, pan, 0.15);
    this.triggerNoiseBurst(now + 0.014, 0.11, 'bandpass', 2900 + Math.random() * 600, 1.8, 0.075, pan * 0.8, 0.18);
    // Warm muffled felt set-down thump
    this.triggerDampedBody(now, 108 + Math.random() * 18, 62, 0.065, 0.14, pan, 0.08);
  }

  // 2. Real liquid ASMR: crisp tiny water droplets (Minnaert bubble chirp) + silky shoreline lap
  private playWaterDropletSplash(now: number, pan: number, jitter: number): void {
    // Primary water droplet bubble chirp
    this.triggerWaterDrop(now, 490 * jitter, 1280 * jitter, 0.042, 0.13, pan);
    // Delicate secondary micro-droplet 38ms later
    this.triggerWaterDrop(now + 0.036, 760 * jitter, 1620 * jitter, 0.032, 0.068, -pan * 0.6);
    // Silky filtered shoreline water swish
    this.triggerNoiseSweep(now, 0.24, 1450, 420, 1.4, 0.12, pan, 0.35);
  }

  private triggerWaterDrop(
    start: number,
    fStart: number,
    fEnd: number,
    dur: number,
    vol: number,
    pan: number
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(fStart, start);
    osc.frequency.exponentialRampToValueAtTime(fEnd, start + dur);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.015);

    osc.connect(gain);
    this.routeToSpace(gain, pan, 0.42);
    osc.start(start);
    osc.stop(start + dur + 0.025);
  }

  // 3. Soft cascading leaves rustling + crisp dry bamboo twig placement
  private playLeafyRustleAndTwig(now: number, pan: number, scaleHz: number): void {
    // Two soft overlapping foliage shimmers
    this.triggerNoiseSweep(now, 0.19, 3400, 1850, 1.6, 0.11, pan, 0.25);
    this.triggerNoiseBurst(now + 0.035, 0.14, 'highpass', 3600, 0.9, 0.042, pan * 0.7, 0.28);
    // Delicate hollow bamboo stem click
    this.triggerWoodModal(now, scaleHz * 1.15, 0.095, 0.075, pan);
  }

  // 4. Tactile wooden miniature cottage placement (warm walnut/bamboo block click!)
  private playWoodenBlockPlace(now: number, pan: number, scaleHz: number): void {
    // Crisp woody transient impact (2.5ms)
    this.triggerNoiseBurst(now, 0.022, 'bandpass', 1950 + Math.random() * 450, 2.2, 0.14, pan, 0.12);
    // Warm multi-mode hollow wood resonance
    this.triggerWoodModal(now, scaleHz, 0.16, 0.105, pan);
    // Tiny cushioned base thud
    this.triggerDampedBody(now, 155, 88, 0.055, 0.11, pan, 0.06);
  }

  // 5. Crisp river pebble / cobblestone clicks for roads & bridges
  private playCobblePebbleClicks(now: number, pan: number): void {
    // Two staggered delicate stone-on-gravel micro-clicks
    const base = 1480 + Math.random() * 420;
    this.triggerNoiseBurst(now, 0.024, 'bandpass', base, 4.5, 0.16, pan, 0.22);
    this.triggerNoiseBurst(now + 0.028, 0.020, 'bandpass', base * 1.38, 5.2, 0.11, pan * 0.6, 0.25);
    // Subtle sandy gravel settle underneath
    this.triggerNoiseBurst(now + 0.008, 0.085, 'bandpass', 2400, 1.4, 0.055, pan, 0.16);
    this.triggerDampedBody(now, 210, 115, 0.04, 0.08, pan, 0.10);
  }

  // 6. Heavy matte limestone / ceramic tile "thock" for castles & mossy boulders
  private playStoneThock(now: number, pan: number, pitchScale: number): void {
    // Solid weighty matte body resonance
    this.triggerDampedBody(now, 148 * pitchScale, 72 * pitchScale, 0.095, 0.22, pan, 0.16);
    // Crisp ceramic/stone surface contact click (two modal stone bands)
    this.triggerNoiseBurst(now, 0.028, 'bandpass', 1080 * pitchScale, 3.6, 0.17, pan, 0.24);
    this.triggerNoiseBurst(now + 0.004, 0.022, 'bandpass', 2350 * pitchScale, 4.2, 0.09, pan, 0.26);
    // Very faint stone-dust brush
    this.triggerNoiseBurst(now + 0.012, 0.09, 'bandpass', 1650, 1.5, 0.04, pan, 0.18);
  }

  // 7. Gentle velvety paintbrush whisk / soft paper erase (zero cartoon whistle!)
  private playSoftBrushErase(now: number, pan: number): void {
    this.triggerNoiseSweep(now, 0.15, 2200, 520, 1.3, 0.13, pan, 0.20);
    this.triggerDampedBody(now + 0.01, 145, 78, 0.05, 0.07, pan, 0.10);
  }

  // 8. Whisper-soft matte wooden mechanical switch click for UI buttons
  private playSoftWoodenUiTick(now: number): void {
    this.triggerNoiseBurst(now, 0.015, 'bandpass', 1850, 3.2, 0.085, 0, 0.10);
    this.triggerWoodModal(now, 520 + Math.random() * 40, 0.055, 0.042, 0);
  }

  // ==================== ACOUSTIC BUILDING BLOCKS ====================

  // Physical wood-block modal resonator (fundamental + realistic inharmonic overtone, damped rapidly)
  private triggerWoodModal(
    start: number,
    freq: number,
    volume: number,
    decay: number,
    pan: number
  ): void {
    if (!this.ctx) return;

    const partials: [number, number, number][] = [
      [1.0, volume, decay],
      [2.62, volume * 0.28, decay * 0.42],
    ];

    for (const [mult, amp, dur] of partials) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * mult * 1.025, start);
      osc.frequency.exponentialRampToValueAtTime(freq * mult, start + 0.012);

      filter.type = 'lowpass';
      filter.frequency.value = Math.min(2600, freq * mult * 2.4);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(amp, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(filter);
      filter.connect(gain);
      this.routeToSpace(gain, pan, 0.30);

      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  }

  private triggerDampedBody(
    start: number,
    fStart: number,
    fEnd: number,
    dur: number,
    vol: number,
    pan: number,
    wetAmount: number
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(fStart, start);
    osc.frequency.exponentialRampToValueAtTime(fEnd, start + dur);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(gain);
    this.routeToSpace(gain, pan, wetAmount);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  private triggerNoiseBurst(
    start: number,
    dur: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    vol: number,
    pan: number,
    wetAmount: number
  ): void {
    if (!this.ctx || !this.pinkNoiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuf;
    const offset = Math.random() * Math.max(0.1, this.pinkNoiseBuf.duration - dur - 0.1);

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, start);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + Math.min(0.014, dur * 0.22));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(filter);
    filter.connect(gain);
    this.routeToSpace(gain, pan, wetAmount);
    src.start(start, offset, dur + 0.02);
  }

  private triggerNoiseSweep(
    start: number,
    dur: number,
    fStart: number,
    fEnd: number,
    q: number,
    vol: number,
    pan: number,
    wetAmount: number
  ): void {
    if (!this.ctx || !this.pinkNoiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuf;
    const offset = Math.random() * Math.max(0.1, this.pinkNoiseBuf.duration - dur - 0.1);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(fStart, start);
    filter.frequency.exponentialRampToValueAtTime(fEnd, start + dur);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + dur * 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    src.connect(filter);
    filter.connect(gain);
    this.routeToSpace(gain, pan, wetAmount);
    src.start(start, offset, dur + 0.02);
  }

  private routeToSpace(node: AudioNode, pan: number, wetScale: number): void {
    if (!this.ctx || !this.dryBus || !this.wetSend) return;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      node.connect(panner);
      panner.connect(this.dryBus);
      if (wetScale > 0.01) {
        const send = this.ctx.createGain();
        send.gain.value = wetScale;
        panner.connect(send);
        send.connect(this.wetSend);
      }
    } else {
      node.connect(this.dryBus);
      if (wetScale > 0.01) {
        const send = this.ctx.createGain();
        send.gain.value = wetScale;
        node.connect(send);
        send.connect(this.wetSend);
      }
    }
  }

  // ==================== ASMR AMBIENT SOUNDSCAPE (OCEAN BREATH + MEADOW BREEZE + FELT KALIMBA) ====================

  private startAmbientSoundscape(): void {
    if (!this.ctx || !this.dryBus || !this.brownNoiseBuf || !this.pinkNoiseBuf) return;
    const ctx = this.ctx;

    // Layer 1: Deep silky ocean swells (warm brown noise with slow breathing filter & amplitude)
    const surfSrc = ctx.createBufferSource();
    surfSrc.buffer = this.brownNoiseBuf;
    surfSrc.loop = true;

    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 260;
    surfFilter.Q.value = 0.7;

    const surfGain = ctx.createGain();
    surfGain.gain.value = 0.085;

    const surfLfo = ctx.createOscillator();
    surfLfo.frequency.value = 0.11; // ~9-second calming coastal breath
    const surfFreqMod = ctx.createGain();
    surfFreqMod.gain.value = 140;
    const surfAmpMod = ctx.createGain();
    surfAmpMod.gain.value = 0.032;
    surfLfo.connect(surfFreqMod);
    surfFreqMod.connect(surfFilter.frequency);
    surfLfo.connect(surfAmpMod);
    surfAmpMod.connect(surfGain.gain);

    surfSrc.connect(surfFilter);
    surfFilter.connect(surfGain);
    surfGain.connect(this.dryBus);

    // Layer 2: Soft coastal foam & meadow breeze whisper (ultra-delicate pink noise)
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = this.pinkNoiseBuf;
    breezeSrc.loop = true;

    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.value = 1150;
    breezeFilter.Q.value = 0.8;

    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.016;

    const breezeLfo = ctx.createOscillator();
    breezeLfo.frequency.value = 0.075;
    const breezeAmpMod = ctx.createGain();
    breezeAmpMod.gain.value = 0.009;
    breezeLfo.connect(breezeAmpMod);
    breezeAmpMod.connect(breezeGain.gain);

    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(this.dryBus);

    surfSrc.start();
    surfLfo.start();
    breezeSrc.start();
    breezeLfo.start();

    this.ambientSources.push(surfSrc, surfLfo, breezeSrc, breezeLfo);
    this.ambientNodes.push(surfGain, breezeGain);
  }

  // Ultra-gentle, spacious felt-kalimba / harp harmonics with long quiet pauses (zero harsh beeps!)
  private startSparseFeltChimes(): void {
    const scheduleNext = () => {
      if (!this.ctx || !this.dryBus || !this.wetSend) return;
      if (!this.muted && this.ctx.state === 'running') {
        const chord = AMBIENT_CHORDS[this.chordIndex % AMBIENT_CHORDS.length];
        this.chordIndex++;
        const now = this.ctx.currentTime;

        const count = 2 + (Math.random() > 0.65 ? 1 : 0);
        for (let i = 0; i < count; i++) {
          const baseFreq = chord[Math.floor(Math.random() * chord.length)];
          const start = now + i * (0.72 + Math.random() * 0.55);
          const pan = (Math.random() - 0.5) * 0.55;
          this.playFeltNote(start, baseFreq, 0.028, pan);
        }
      }
      this.chimeTimer = window.setTimeout(scheduleNext, 6500 + Math.random() * 5200);
    };

    this.chimeTimer = window.setTimeout(scheduleNext, 3400);
  }

  private playFeltNote(start: number, freq: number, vol: number, pan: number): void {
    if (!this.ctx) return;

    // Warm dual slightly-detuned pure sines + feather-soft felt hammer puff
    for (const detuneCents of [-3, 3]) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      osc.detune.value = detuneCents;

      filter.type = 'lowpass';
      filter.frequency.value = 680;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(vol * 0.55, start + 0.085);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 3.8);

      osc.connect(filter);
      filter.connect(gain);
      this.routeToSpace(gain, pan, 0.72);
      osc.start(start);
      osc.stop(start + 3.9);
    }

    // Tiny soft felt-hammer touch
    this.triggerNoiseBurst(start, 0.025, 'lowpass', 620, 0.7, vol * 0.45, pan, 0.25);
  }

  // ==================== PROCEDURAL NOISE & STEREO REVERB IR ====================

  // Paul Kellet's high-accuracy stereo pink noise generator (-3dB/octave natural acoustic spectrum)
  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.048;
        b6 = w * 0.115926;
      }
      // Smooth loop crossfade at ends so looping never clicks
      const fade = Math.min(2048, Math.floor(length * 0.05));
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        out[i] = out[i] * t + out[length - fade + i] * (1 - t);
      }
    }
    return buf;
  }

  private createBrownNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.022 * w) / 1.022;
        out[i] = last * 2.1;
      }
      const fade = Math.min(4096, Math.floor(length * 0.06));
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        out[i] = out[i] * t + out[length - fade + i] * (1 - t);
      }
    }
    return buf;
  }

  // Smooth, cozy acoustic wooden-room stereo impulse response
  private createStereoReverbIR(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        const raw = (Math.random() * 2 - 1) * env;
        // One-pole lowpass inside IR for warm cozy acoustic air
        lp = lp * 0.72 + raw * 0.28;
        data[i] = lp * 0.85;
      }
    }
    return ir;
  }

  public dispose(): void {
    if (this.chimeTimer !== null) {
      clearTimeout(this.chimeTimer);
      this.chimeTimer = null;
    }
    for (const s of this.ambientSources) {
      try {
        s.stop();
      } catch {
        // Already stopped
      }
    }
    this.ambientSources = [];
    for (const n of this.ambientNodes) {
      try {
        n.disconnect();
      } catch {
        // Ignore
      }
    }
    this.ambientNodes = [];
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
