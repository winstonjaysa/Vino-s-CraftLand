// Procedural Web Audio API cozy fairytale acoustic foley & felt-piano engine.
// Zero external audio files; unlocks cleanly on first pointer interaction.

const PENTATONIC_HZ = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66,// D6
];

const PIANO_CHORDS = [
  [261.63, 329.63, 392.0, 493.88], // Cmaj7
  [220.0, 261.63, 329.63, 392.0],  // Am7
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [196.0, 246.94, 293.66, 392.0],  // G6
];

export type FoleyType = 'terrain' | 'splash' | 'tree' | 'village' | 'castle' | 'road' | 'rock' | 'erase' | 'ui';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;

  private streakStep = 0;
  private lastPaintMs = 0;
  private musicTimer: number | null = null;
  private chordIndex = 0;
  private waveGain: GainNode | null = null;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);
      this.unlocked = true;

      this.startAmbientOcean();
      this.startGenerativePiano();
    } catch {
      // Ignore if AudioContext is restricted
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.08);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playFoley(type: FoleyType): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Step pitch gently upward along warm C-major pentatonic scale during rapid drag-painting
    const ms = performance.now();
    if (ms - this.lastPaintMs < 420 && type !== 'ui') {
      this.streakStep = (this.streakStep + 1) % PENTATONIC_HZ.length;
    } else {
      this.streakStep = 0;
    }
    this.lastPaintMs = ms;

    const noteHz = PENTATONIC_HZ[this.streakStep];

    if (type === 'splash' || type === 'terrain') {
      // Soft bubbly water-mound plop + low warm marimba pop
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const startFreq = type === 'splash' ? 240 : 190;
      const endFreq = type === 'splash' ? noteHz * 0.85 : noteHz * 0.65;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.09);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);

      if (type === 'splash') {
        this.playFilteredNoise(0.16, 1400, 0.09);
      }
      return;
    }

    if (type === 'tree') {
      // Leafy whisper brush + soft wooden bell chime
      this.playFilteredNoise(0.14, 2400, 0.07);
      this.playMarimbaNote(noteHz * 1.0, 0.16, 0.24);
      return;
    }

    if (type === 'village' || type === 'road') {
      // Warm resonant wooden clay marimba pop
      this.playMarimbaNote(noteHz * (type === 'road' ? 0.75 : 1.0), 0.22, 0.28);
      return;
    }

    if (type === 'castle' || type === 'rock') {
      // Crisp hollow stone click-thud + fifth overtone
      this.playMarimbaNote(noteHz * 0.5, 0.26, 0.22, 'triangle');
      this.playMarimbaNote(noteHz * 0.75, 0.11, 0.16, 'sine');
      return;
    }

    if (type === 'erase') {
      // Gentle downward soft puff
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.12);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.15);
      return;
    }

    if (type === 'ui') {
      this.playMarimbaNote(659.25, 0.09, 0.12);
    }
  }

  private playMarimbaNote(
    freq: number,
    volume: number,
    duration: number,
    wave: OscillatorType = 'sine'
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playFilteredNoise(duration: number, cutoffHz: number, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoffHz;
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + duration * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  // Gentle lapping coastal ocean wash
  private startAmbientOcean(): void {
    if (!this.ctx || !this.masterGain) return;
    const length = this.ctx.sampleRate * 4;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const out = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      out[i] = (last + 0.02 * white) / 1.02;
      last = out[i];
      out[i] *= 2.4;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.06;
    this.waveGain = gain;

    // Subtle slow wave swell LFO
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 0.025;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lfo.start();

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
  }

  // Sparse, delicate felt-piano storybook arpeggio with generous silence
  private startGenerativePiano(): void {
    const scheduleNext = () => {
      if (!this.ctx || !this.masterGain) return;
      if (!this.muted && this.ctx.state === 'running') {
        const chord = PIANO_CHORDS[this.chordIndex % PIANO_CHORDS.length];
        this.chordIndex++;
        const now = this.ctx.currentTime;

        // Play 2 or 3 soft felt-piano notes spaced gently apart
        const count = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < count; i++) {
          const note = chord[Math.floor(Math.random() * chord.length)] * (Math.random() > 0.65 ? 2 : 1);
          const start = now + i * (0.48 + Math.random() * 0.35);
          const osc = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const gain = this.ctx.createGain();

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(note, start);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(920, start);

          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.linearRampToValueAtTime(0.048, start + 0.055);
          gain.gain.exponentialRampToValueAtTime(0.0005, start + 2.8);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(this.masterGain);
          osc.start(start);
          osc.stop(start + 2.9);
        }
      }

      this.musicTimer = window.setTimeout(scheduleNext, 3600 + Math.random() * 2800);
    };

    this.musicTimer = window.setTimeout(scheduleNext, 1800);
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.waveGain) {
      this.waveGain.disconnect();
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
