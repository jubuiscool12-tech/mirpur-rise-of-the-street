// Lightweight procedural Web Audio synthesizer for GTA-style Dhaka street SFX.
// Zero external audio assets; unlocks automatically on first user interaction.

class GameSoundFx {
  private ctx: AudioContext | null = null;
  private muted = false;
  private unlocked = false;

  // Continuous engine loop
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;

  // Continuous tire drift noise
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  // Conditional emergency siren (police wail/yelp & ambulance hi-lo)
  private sirenOsc: OscillatorNode | null = null;
  private sirenSubOsc: OscillatorNode | null = null;
  private sirenFilter: BiquadFilterNode | null = null;
  private sirenGain: GainNode | null = null;

  private lastFootstepTime = 0;
  private lastBumpTime = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    if (this.driftGain && this.ctx) {
      this.driftGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    if (this.sirenGain && this.ctx) {
      this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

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
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.unlocked = true;

      // Setup continuous subtle car/CNG engine hum
      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 58;
      osc1.connect(engineFilter);
      osc1.start();

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 116;
      const subMix = ctx.createGain();
      subMix.gain.value = 0.35;
      osc2.connect(subMix);
      subMix.connect(engineFilter);
      osc2.start();

      this.engineOsc = osc1;
      this.engineSubOsc = osc2;
      this.engineGain = engineGain;

      // Setup continuous filtered noise for tire drift screech
      const bufLen = ctx.sampleRate * 1.2;
      const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const driftFilter = ctx.createBiquadFilter();
      driftFilter.type = 'bandpass';
      driftFilter.frequency.value = 1150;
      driftFilter.Q.value = 4.5;

      const driftGain = ctx.createGain();
      driftGain.gain.value = 0;

      noiseSrc.connect(driftFilter);
      driftFilter.connect(driftGain);
      driftGain.connect(ctx.destination);
      noiseSrc.start();

      this.driftFilter = driftFilter;
      this.driftGain = driftGain;

      // Setup continuous emergency siren synth (muted until active condition!)
      const sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;
      const sirenFilter = ctx.createBiquadFilter();
      sirenFilter.type = 'bandpass';
      sirenFilter.frequency.value = 1050;
      sirenFilter.Q.value = 1.1;
      sirenFilter.connect(sirenGain);
      sirenGain.connect(ctx.destination);

      const sOsc1 = ctx.createOscillator();
      sOsc1.type = 'sawtooth';
      sOsc1.frequency.value = 720;
      sOsc1.connect(sirenFilter);
      sOsc1.start();

      const sOsc2 = ctx.createOscillator();
      sOsc2.type = 'triangle';
      sOsc2.frequency.value = 360;
      const sSubMix = ctx.createGain();
      sSubMix.gain.value = 0.28;
      sOsc2.connect(sSubMix);
      sSubMix.connect(sirenFilter);
      sOsc2.start();

      this.sirenOsc = sOsc1;
      this.sirenSubOsc = sOsc2;
      this.sirenFilter = sirenFilter;
      this.sirenGain = sirenGain;
    } catch {
      // Ignore if audio is blocked
    }
  }

  public updateContinuous(
    inVehicle: boolean,
    vehicleType:
      | 'land_cruiser'
      | 'army_land_cruiser'
      | 'coupe'
      | 'cng'
      | 'cab'
      | 'racer'
      | 'hatch'
      | 'hiace'
      | 'townace'
      | 'ambulance'
      | 'patrol'
      | 'police'
      | 'bd_police'
      | 'vip_patrol'
      | 'vip_lc'
      | 'maybach'
      | 'harrier'
      | 'rav4'
      | 'allion'
      | 'bus',
    speed: number,
    boosting: boolean,
    drifting: boolean,
    onFootMoving: boolean,
    sprinting: boolean,
    grounded: boolean
  ): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') {
      return;
    }
    const now = ctx.currentTime;

    // Engine hum
    if (this.engineOsc && this.engineSubOsc && this.engineGain) {
      if (inVehicle) {
        const isCng = vehicleType === 'cng';
        const isBus = vehicleType === 'bus';
        const isBigSuv =
          vehicleType === 'land_cruiser' ||
          vehicleType === 'army_land_cruiser' ||
          vehicleType === 'vip_lc' ||
          vehicleType === 'patrol' ||
          vehicleType === 'police' ||
          vehicleType === 'bd_police' ||
          vehicleType === 'vip_patrol' ||
          vehicleType === 'harrier' ||
          vehicleType === 'rav4';
        const isVan =
          vehicleType === 'hiace' ||
          vehicleType === 'townace' ||
          vehicleType === 'ambulance';
        const baseFreq = isCng
          ? 82
          : isBus
            ? 38
            : vehicleType === 'racer'
              ? 68
              : vehicleType === 'maybach'
                ? 42
                : isBigSuv
                  ? 44
                  : isVan
                    ? 50
                    : 54;
        const speedNorm = Math.min(1, speed / 34);
        const freq =
          baseFreq + speedNorm * (isCng ? 145 : isBus ? 108 : isBigSuv ? 128 : 135) + (boosting ? 24 : 0);
        const vol = 0.032 + speedNorm * 0.042 + (boosting ? 0.015 : 0);
        this.engineOsc.frequency.setTargetAtTime(freq, now, 0.06);
        this.engineSubOsc.frequency.setTargetAtTime(
          freq * (isCng ? 1.5 : 2),
          now,
          0.06
        );
        this.engineGain.gain.setTargetAtTime(vol, now, 0.08);
      } else {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }

    // Drift tire hiss
    if (this.driftGain && this.driftFilter) {
      if (inVehicle && drifting && speed > 10) {
        this.driftFilter.frequency.setTargetAtTime(
          980 + Math.min(600, speed * 12),
          now,
          0.05
        );
        this.driftGain.gain.setTargetAtTime(0.055, now, 0.04);
      } else {
        this.driftGain.gain.setTargetAtTime(0, now, 0.06);
      }
    }

    // Subtle crisp footsteps when walking/sprinting on foot
    if (!inVehicle && onFootMoving && grounded) {
      const interval = sprinting ? 0.25 : 0.39;
      if (now - this.lastFootstepTime >= interval) {
        this.lastFootstepTime = now;
        this.playFootstep(sprinting);
      }
    }
  }

  public updateSiren(
    mode: 'none' | 'police' | 'ambulance',
    volume: number,
    elapsedSec: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.sirenOsc || !this.sirenSubOsc || !this.sirenGain || !this.sirenFilter) {
      return;
    }
    const now = ctx.currentTime;
    if (this.muted || ctx.state !== 'running' || mode === 'none' || volume <= 0.005) {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const clampedVol = Math.min(0.085, Math.max(0, volume * 0.075));
    if (mode === 'police') {
      // Alternate classic Police Wail (slow sweep) and Yelp (fast urgent sweep)
      const cycle = elapsedSec % 7.0;
      const isYelp = cycle > 4.2;
      const rate = isYelp ? 2.8 : 0.55;
      const wave = 0.5 - 0.5 * Math.cos(elapsedSec * Math.PI * 2 * rate);
      const freq = 610 + wave * (isYelp ? 690 : 730);
      this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.025);
      this.sirenSubOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.025);
      this.sirenFilter.frequency.setTargetAtTime(freq * 1.35, now, 0.03);
      this.sirenGain.gain.setTargetAtTime(clampedVol, now, 0.045);
    } else {
      // Ambulance Hi-Lo urgent dual-tone (Dhaka/European style)
      const hi = Math.floor(elapsedSec * 2.15) % 2 === 0;
      const freq = hi ? 935 : 675;
      this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.018);
      this.sirenSubOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.018);
      this.sirenFilter.frequency.setTargetAtTime(freq * 1.25, now, 0.02);
      this.sirenGain.gain.setTargetAtTime(clampedVol * 0.92, now, 0.04);
    }
  }

  private playFootstep(sprinting: boolean): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(sprinting ? 115 : 92, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.055);
    gain.gain.setValueAtTime(sprinting ? 0.04 : 0.024, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playHorn(isCng = false): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    this.unlock();
    const now = ctx.currentTime;
    const f1 = isCng ? 540 : 410;
    const f2 = isCng ? 680 : 515;

    // Classic Dhaka double-beep!
    const offsets = [0, 0.16];
    for (const off of offsets) {
      for (const f of [f1, f2]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isCng ? 'square' : 'sawtooth';
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = isCng ? 1800 : 1200;
        osc.frequency.setValueAtTime(f, now + off);
        gain.gain.setValueAtTime(0.001, now + off);
        gain.gain.linearRampToValueAtTime(isCng ? 0.04 : 0.045, now + off + 0.015);
        gain.gain.setValueAtTime(isCng ? 0.04 : 0.045, now + off + 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + off + 0.12);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + off);
        osc.stop(now + off + 0.13);
      }
    }
  }

  public playCashPickup(streak = 1): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const pitchBoost = Math.min(1.4, 1 + (streak - 1) * 0.05);
    const notes = [880 * pitchBoost, 1318 * pitchBoost];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playCheckpoint(streak = 1): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const mult = Math.min(1.25, 1 + (streak - 1) * 0.04);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((baseFreq, i) => {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq * mult, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.13, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playJump(): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playLand(): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playCarDoor(): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.085);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playBump(intensity = 0.7): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    if (now - this.lastBumpTime < 0.18) return;
    this.lastBumpTime = now;
    const vol = Math.min(0.14, 0.05 + intensity * 0.09);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 280;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playCrash(intensity = 0.85): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    if (now - this.lastBumpTime < 0.14) return;
    this.lastBumpTime = now;
    const k = Math.max(0.25, Math.min(1.2, intensity));

    // Low chassis thud
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(135 * k, now);
    thud.frequency.exponentialRampToValueAtTime(28, now + 0.24);
    thudGain.gain.setValueAtTime(0.18 * k, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.28);

    // Metallic crunch noise burst
    const len = Math.floor(ctx.sampleRate * 0.28);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.08));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, now);
    bp.frequency.exponentialRampToValueAtTime(320, now + 0.25);
    bp.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.17 * k, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
  }

  public dispose(): void {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.sirenOsc?.stop();
      this.sirenSubOsc?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}

export const soundFx = new GameSoundFx();
