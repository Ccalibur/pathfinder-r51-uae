/**
 * AAA Arcade-Sim 400–590 HP 4.0L V6 Sound Engine (VQ40DE Tuned / Twin-Screw Supercharged)
 * Synthesizes:
 *  - Throaty 4.0L V6 harmonic stack (0.5x sub rumble, 1x fundamental, 1.5x signature V6 fifth,
 *    2x intake roar, 3x upper exhaust bark) fed through a warm throttle-reactive saturation drive
 *  - Twin-Screw Supercharger whine (unlocked when Engine Stage 3 is equipped — RPM & throttle tracked!)
 *  - Nitrous N2O afterburner jet whoosh + combustion pitch surge
 *  - Crisp upshift exhaust pop / crackle & downshift rev-match bark
 *  - Layered drift tire howl + smoky burnout asphalt scrub
 *  - Intense high-speed aerodynamic wind rush (180+ km/h)
 *  - Punchy sub-bass + metallic crunch crash thuds & barrier wall-scrape grind
 *  - Dual-tone Nissan SUV horn ('H'), race countdown beeps, UAE speed-radar beep, and checkpoint chime
 */

function makeWarmDriveCurve(amount = 16) {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
  }
  return curve;
}

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.initialized = false;
    this.muted = false;
    this.volume = 0.72;
    this.superchargerEnabled = false;

    this.noiseBuf = null;

    this.oscSub = null;
    this.oscFundamental = null;
    this.oscFifth = null;
    this.oscIntake = null;
    this.oscBark = null;
    this.gIntake = null;
    this.gBark = null;
    this.engineFilter = null;
    this.enginePresence = null;
    this.engineGain = null;

    // Stage 3 Twin-Screw Supercharger Whine
    this.scOscMain = null;
    this.scOscHarm = null;
    this.scFilter = null;
    this.scGain = null;

    // Nitrous N2O Afterburner Whoosh
    this.nitroFilter = null;
    this.nitroGain = null;
    this.nitroHissFilter = null;
    this.nitroHissGain = null;

    this.windGain = null;
    this.windFilter = null;
    this.windHighGain = null;
    this.windHighFilter = null;

    this.screechGain = null;
    this.screechFilter = null;
    this.scrubGain = null;
    this.scrubFilter = null;

    this.scrapeGain = null;
    this.scrapeFilter = null;

    this.hornGain = null;
    this.hornActive = false;
    this._prevGear = 1;
    this._lastImpactTime = 0;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    // 1. Punchy 400–590 HP 4.0L Tuned V6 Synthesizer Chain
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;
    this.engineFilter.Q.value = 2.6;

    const bassShelf = this.ctx.createBiquadFilter();
    bassShelf.type = 'lowshelf';
    bassShelf.frequency.value = 145;
    bassShelf.gain.value = 7.5; // Deep muscular 4.0L V6 exhaust rumble

    this.enginePresence = this.ctx.createBiquadFilter();
    this.enginePresence.type = 'peaking';
    this.enginePresence.frequency.value = 680;
    this.enginePresence.Q.value = 1.4;
    this.enginePresence.gain.value = 3.5; // Throaty Black Box midrange snarl

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = makeWarmDriveCurve(5.5);
    shaper.oversample = '2x';

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.oscSub = this.ctx.createOscillator();
    this.oscSub.type = 'triangle';
    this.oscSub.frequency.value = 34;

    this.oscFundamental = this.ctx.createOscillator();
    this.oscFundamental.type = 'sawtooth';
    this.oscFundamental.frequency.value = 68;

    this.oscFifth = this.ctx.createOscillator();
    this.oscFifth.type = 'sawtooth';
    this.oscFifth.frequency.value = 102; // iconic VQ40DE V6 1.5x fifth growl

    this.oscIntake = this.ctx.createOscillator();
    this.oscIntake.type = 'square';
    this.oscIntake.frequency.value = 136;

    this.oscBark = this.ctx.createOscillator();
    this.oscBark.type = 'sawtooth';
    this.oscBark.frequency.value = 204; // upper 3x throttle-bark harmonic

    const gSub = this.ctx.createGain();
    gSub.gain.value = 0.62;
    const gFund = this.ctx.createGain();
    gFund.gain.value = 0.36;
    const gFifth = this.ctx.createGain();
    gFifth.gain.value = 0.28;
    this.gIntake = this.ctx.createGain();
    this.gIntake.gain.value = 0.11;
    this.gBark = this.ctx.createGain();
    this.gBark.gain.value = 0.05;

    this.oscSub.connect(gSub).connect(this.engineFilter);
    this.oscFundamental.connect(gFund).connect(this.engineFilter);
    this.oscFifth.connect(gFifth).connect(this.engineFilter);
    this.oscIntake.connect(this.gIntake).connect(this.engineFilter);
    this.oscBark.connect(this.gBark).connect(this.engineFilter);

    this.engineFilter
      .connect(shaper)
      .connect(bassShelf)
      .connect(this.enginePresence)
      .connect(this.engineGain)
      .connect(this.masterGain);

    this.oscSub.start();
    this.oscFundamental.start();
    this.oscFifth.start();
    this.oscIntake.start();
    this.oscBark.start();

    // 1b. Twin-Screw Supercharger Whine (Stage 3 Pro Engine — iconic high-pitched blower scream!)
    this.scOscMain = this.ctx.createOscillator();
    this.scOscMain.type = 'sine';
    this.scOscMain.frequency.value = 650;

    this.scOscHarm = this.ctx.createOscillator();
    this.scOscHarm.type = 'triangle';
    this.scOscHarm.frequency.value = 1300;

    const scHarmGain = this.ctx.createGain();
    scHarmGain.gain.value = 0.28;

    this.scFilter = this.ctx.createBiquadFilter();
    this.scFilter.type = 'bandpass';
    this.scFilter.frequency.value = 1800;
    this.scFilter.Q.value = 2.4;

    this.scGain = this.ctx.createGain();
    this.scGain.gain.value = 0.0;

    this.scOscMain.connect(this.scFilter);
    this.scOscHarm.connect(scHarmGain).connect(this.scFilter);
    this.scFilter.connect(this.scGain).connect(this.masterGain);
    this.scOscMain.start();
    this.scOscHarm.start();

    // 2. Shared Noise Buffer for Wind, N2O Afterburner, Tire Howl, Wall Scrape & Exhaust Pops
    const bufLen = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

    // 2a. Highway Aerodynamic Wind Rush (low rush + 180+ km/h high whistle layer)
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.noiseBuf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 380;
    this.windFilter.Q.value = 0.75;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.masterGain);
    windSrc.start();

    const windHighSrc = this.ctx.createBufferSource();
    windHighSrc.buffer = this.noiseBuf;
    windHighSrc.loop = true;
    this.windHighFilter = this.ctx.createBiquadFilter();
    this.windHighFilter.type = 'bandpass';
    this.windHighFilter.frequency.value = 1350;
    this.windHighFilter.Q.value = 1.6;
    this.windHighGain = this.ctx.createGain();
    this.windHighGain.gain.value = 0;
    windHighSrc.connect(this.windHighFilter).connect(this.windHighGain).connect(this.masterGain);
    windHighSrc.start();

    // 2b. Nitrous N2O Dual-Layer Afterburner Whoosh (deep jet roar + pressurized N2O hiss)
    const nitroSrc = this.ctx.createBufferSource();
    nitroSrc.buffer = this.noiseBuf;
    nitroSrc.loop = true;
    this.nitroFilter = this.ctx.createBiquadFilter();
    this.nitroFilter.type = 'bandpass';
    this.nitroFilter.frequency.value = 560;
    this.nitroFilter.Q.value = 1.3;
    this.nitroGain = this.ctx.createGain();
    this.nitroGain.gain.value = 0;
    nitroSrc.connect(this.nitroFilter).connect(this.nitroGain).connect(this.masterGain);
    nitroSrc.start();

    const nitroHissSrc = this.ctx.createBufferSource();
    nitroHissSrc.buffer = this.noiseBuf;
    nitroHissSrc.loop = true;
    this.nitroHissFilter = this.ctx.createBiquadFilter();
    this.nitroHissFilter.type = 'highpass';
    this.nitroHissFilter.frequency.value = 2400;
    this.nitroHissGain = this.ctx.createGain();
    this.nitroHissGain.gain.value = 0;
    nitroHissSrc.connect(this.nitroHissFilter).connect(this.nitroHissGain).connect(this.masterGain);
    nitroHissSrc.start();

    // 2c. Dual-Layer Drift Tire Howl + Burnout Asphalt Scrub
    const screechSrc = this.ctx.createBufferSource();
    screechSrc.buffer = this.noiseBuf;
    screechSrc.loop = true;
    this.screechFilter = this.ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 1180;
    this.screechFilter.Q.value = 8.4;
    this.screechGain = this.ctx.createGain();
    this.screechGain.gain.value = 0;
    screechSrc.connect(this.screechFilter).connect(this.screechGain).connect(this.masterGain);
    screechSrc.start();

    const scrubSrc = this.ctx.createBufferSource();
    scrubSrc.buffer = this.noiseBuf;
    scrubSrc.loop = true;
    this.scrubFilter = this.ctx.createBiquadFilter();
    this.scrubFilter.type = 'bandpass';
    this.scrubFilter.frequency.value = 540;
    this.scrubFilter.Q.value = 2.6;
    this.scrubGain = this.ctx.createGain();
    this.scrubGain.gain.value = 0;
    scrubSrc.connect(this.scrubFilter).connect(this.scrubGain).connect(this.masterGain);
    scrubSrc.start();

    // 2d. Barrier Wall-Scrape Glide Grind
    const scrapeSrc = this.ctx.createBufferSource();
    scrapeSrc.buffer = this.noiseBuf;
    scrapeSrc.loop = true;
    this.scrapeFilter = this.ctx.createBiquadFilter();
    this.scrapeFilter.type = 'bandpass';
    this.scrapeFilter.frequency.value = 920;
    this.scrapeFilter.Q.value = 2.0;
    this.scrapeGain = this.ctx.createGain();
    this.scrapeGain.gain.value = 0;
    scrapeSrc.connect(this.scrapeFilter).connect(this.scrapeGain).connect(this.masterGain);
    scrapeSrc.start();

    // 3. Dual-Tone Nissan SUV Horn (400 Hz + 500 Hz)
    this.hornGain = this.ctx.createGain();
    this.hornGain.gain.value = 0;
    const hornFilter = this.ctx.createBiquadFilter();
    hornFilter.type = 'lowpass';
    hornFilter.frequency.value = 1800;

    const hornOscA = this.ctx.createOscillator();
    hornOscA.type = 'sawtooth';
    hornOscA.frequency.value = 400;
    const hornOscB = this.ctx.createOscillator();
    hornOscB.type = 'sawtooth';
    hornOscB.frequency.value = 500;

    hornOscA.connect(hornFilter);
    hornOscB.connect(hornFilter);
    hornFilter.connect(this.hornGain).connect(this.masterGain);
    hornOscA.start();
    hornOscB.start();

    this.initialized = true;
  }

  setVolume(val01) {
    this.volume = Math.max(0, Math.min(1, val01));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  setSupercharger(enabled) {
    this.superchargerEnabled = !!enabled;
  }

  setHorn(active) {
    if (!this.initialized || !this.ctx) return;
    if (active === this.hornActive) return;
    this.hornActive = active;
    this.hornGain.gain.setTargetAtTime(active ? 0.14 : 0.0, this.ctx.currentTime, 0.02);
  }

  playShiftPop(type = 'upshift', throttle = 1.0, rpm = 5500) {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const now = this.ctx.currentTime;

    if (type === 'upshift' && throttle > 0.35) {
      const thump = this.ctx.createOscillator();
      const thumpGain = this.ctx.createGain();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(145, now);
      thump.frequency.exponentialRampToValueAtTime(46, now + 0.085);
      const intensity = Math.min(1, 0.45 + throttle * 0.55);
      thumpGain.gain.setValueAtTime(0.16 * intensity, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      thump.connect(thumpGain).connect(this.masterGain);
      thump.start(now);
      thump.stop(now + 0.11);

      if (this.noiseBuf) {
        const popSrc = this.ctx.createBufferSource();
        popSrc.buffer = this.noiseBuf;
        const popFilter = this.ctx.createBiquadFilter();
        popFilter.type = 'bandpass';
        popFilter.frequency.setValueAtTime(520 + (rpm / 6600) * 320, now);
        popFilter.Q.value = 1.6;
        const popGain = this.ctx.createGain();
        popGain.gain.setValueAtTime(0.14 * intensity, now);
        popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        popSrc.connect(popFilter).connect(popGain).connect(this.masterGain);
        popSrc.start(now, Math.random() * 0.8, 0.09);
      }
    } else if (type === 'downshift' && rpm > 2400) {
      const blip = this.ctx.createOscillator();
      const blipGain = this.ctx.createGain();
      blip.type = 'sawtooth';
      const f0 = Math.max(65, (rpm / 60) * 1.48);
      blip.frequency.setValueAtTime(f0 * 0.85, now);
      blip.frequency.exponentialRampToValueAtTime(f0 * 1.15, now + 0.07);
      blipGain.gain.setValueAtTime(0.055, now);
      blipGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      blip.connect(blipGain).connect(this.engineFilter);
      blip.start(now);
      blip.stop(now + 0.12);
    }
  }

  update(params) {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const rpm = params.rpm || 750;
    const throttle = params.throttle || 0;
    const speedKmh = params.speedKmh || 0;
    const lateralSlip = params.lateralSlip || 0;
    const wheelSpin = params.wheelSpin || 0;
    const driftIntensity = params.driftIntensity || 0;
    const wallScrapeIntensity = params.wallScrapeIntensity || 0;
    const gear = params.gear !== undefined ? params.gear : null;
    const shiftEvent = params.shiftEvent || null;
    const nitroOn = !!(params.nitroActive || params.nitrousActive);
    const hasSC =
      params.hasSupercharger !== undefined
        ? !!params.hasSupercharger
        : params.supercharger !== undefined
        ? !!params.supercharger
        : params.engineStage !== undefined
        ? params.engineStage >= 3
        : this.superchargerEnabled;
    const driving = !!params.driving;

    if (!driving) {
      this.engineGain.gain.setTargetAtTime(0.032, now, 0.12);
      this.scGain.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.06);
      this.nitroHissGain.gain.setTargetAtTime(0, now, 0.06);
      this.windGain.gain.setTargetAtTime(0, now, 0.1);
      this.windHighGain.gain.setTargetAtTime(0, now, 0.1);
      this.screechGain.gain.setTargetAtTime(0, now, 0.08);
      this.scrubGain.gain.setTargetAtTime(0, now, 0.08);
      this.scrapeGain.gain.setTargetAtTime(0, now, 0.06);
      this.oscSub.frequency.setTargetAtTime(32, now, 0.1);
      this.oscFundamental.frequency.setTargetAtTime(64, now, 0.1);
      this.oscFifth.frequency.setTargetAtTime(96, now, 0.1);
      this.oscIntake.frequency.setTargetAtTime(128, now, 0.1);
      this.oscBark.frequency.setTargetAtTime(192, now, 0.1);
      return;
    }

    if (shiftEvent) {
      this.playShiftPop(shiftEvent, throttle, rpm);
    } else if (gear !== null && gear > 0 && this._prevGear > 0 && gear !== this._prevGear) {
      this.playShiftPop(gear > this._prevGear ? 'upshift' : 'downshift', throttle, rpm);
    }
    if (gear !== null) this._prevGear = gear;

    // Punchy 400–590 HP 4.0L V6 pitch scaling (plus N2O pitch surge!)
    const rpmNorm = Math.min(1, rpm / 6800);
    const limiterFlutter = rpm > 6540 ? (Math.sin(now * 95) > 0 ? 1.0 : 0.72) : 1.0;
    const baseHz = Math.max(30, (rpm / 60) * (nitroOn ? 1.58 : 1.50));

    this.oscSub.frequency.setTargetAtTime(baseHz * 0.5, now, 0.022);
    this.oscFundamental.frequency.setTargetAtTime(baseHz, now, 0.022);
    this.oscFifth.frequency.setTargetAtTime(baseHz * 1.5, now, 0.022);
    this.oscIntake.frequency.setTargetAtTime(baseHz * 2.0, now, 0.022);
    this.oscBark.frequency.setTargetAtTime(baseHz * 3.0, now, 0.022);

    this.gIntake.gain.setTargetAtTime(0.08 + throttle * 0.11 + (nitroOn ? 0.05 : 0), now, 0.03);
    this.gBark.gain.setTargetAtTime(0.025 + throttle * rpmNorm * 0.13 + (nitroOn ? 0.04 : 0), now, 0.03);

    const cutoff = 185 + rpmNorm * 1260 + throttle * 980 + (nitroOn ? 560 : 0);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.028);
    this.enginePresence.frequency.setTargetAtTime(520 + rpmNorm * 580, now, 0.04);
    this.enginePresence.gain.setTargetAtTime(2.0 + throttle * 4.5 + (nitroOn ? 2.5 : 0), now, 0.04);

    const engVol = (0.085 + throttle * 0.135 + rpmNorm * 0.085 + (nitroOn ? 0.045 : 0)) * limiterFlutter;
    this.engineGain.gain.setTargetAtTime(engVol, now, 0.035);

    // Stage 3 Twin-Screw Supercharger Whine (classic rising blower scream under boost!)
    if (hasSC) {
      const scFreq = 460 + rpmNorm * 2350;
      const boostLoad = Math.max(0.08, throttle * 0.92 + (nitroOn ? 0.25 : 0));
      const scVol = Math.min(0.085, (0.006 + rpmNorm * 0.068) * boostLoad);
      this.scOscMain.frequency.setTargetAtTime(scFreq, now, 0.025);
      this.scOscHarm.frequency.setTargetAtTime(scFreq * 1.98, now, 0.025);
      this.scFilter.frequency.setTargetAtTime(scFreq * 1.15, now, 0.03);
      this.scGain.gain.setTargetAtTime(scVol, now, 0.035);
    } else {
      this.scGain.gain.setTargetAtTime(0, now, 0.06);
    }

    // Nitrous N2O Afterburner Whoosh
    this.nitroGain.gain.setTargetAtTime(nitroOn ? 0.17 : 0.0, now, 0.04);
    this.nitroFilter.frequency.setTargetAtTime(nitroOn ? 520 + rpmNorm * 480 : 360, now, 0.05);
    this.nitroHissGain.gain.setTargetAtTime(nitroOn ? 0.065 : 0.0, now, 0.04);

    // Intense Black Box Highway Wind Rush (noticeable > 70 km/h, dramatic surge at 180+ km/h!)
    const windBase = Math.max(0, (speedKmh - 45) / 165);
    const windHigh = Math.max(0, (speedKmh - 145) / 85);
    this.windGain.gain.setTargetAtTime(Math.min(0.18, windBase * windBase * 0.15), now, 0.07);
    this.windFilter.frequency.setTargetAtTime(260 + windBase * 780, now, 0.07);
    this.windHighGain.gain.setTargetAtTime(Math.min(0.11, windHigh * windHigh * 0.095), now, 0.07);
    this.windHighFilter.frequency.setTargetAtTime(1150 + windHigh * 950, now, 0.07);

    // Richer Drift Tire Howl + Smoky Burnout Rubber Scrub
    const tireSlip = Math.max(lateralSlip, wheelSpin, driftIntensity * 0.92);
    const screechAmt = Math.max(0, (tireSlip - 0.17) * 1.48);
    const speedPitch = Math.min(1, speedKmh / 140);
    this.screechGain.gain.setTargetAtTime(Math.min(0.15, screechAmt * 0.125), now, 0.035);
    this.screechFilter.frequency.setTargetAtTime(980 + screechAmt * 380 + speedPitch * 260, now, 0.045);

    const scrubAmt = Math.max(wheelSpin * 1.1, driftIntensity * 0.95, Math.max(0, tireSlip - 0.25));
    this.scrubGain.gain.setTargetAtTime(Math.min(0.11, scrubAmt * 0.09), now, 0.04);
    this.scrubFilter.frequency.setTargetAtTime(440 + scrubAmt * 290, now, 0.05);

    // Barrier Wall-Scrape Glide Audio
    this.scrapeGain.gain.setTargetAtTime(Math.min(0.12, wallScrapeIntensity * 0.11), now, 0.03);
    this.scrapeFilter.frequency.setTargetAtTime(750 + wallScrapeIntensity * 620, now, 0.04);
  }

  playImpact(strength) {
    if (!this.initialized || !this.ctx || this.muted || strength < 2.0) return;
    const now = this.ctx.currentTime;
    if (now - this._lastImpactTime < 0.08) return;
    this._lastImpactTime = now;

    const norm = Math.min(1, strength / 18);

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135 + norm * 30, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.24);
    g.gain.setValueAtTime(0.12 + norm * 0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);

    if (this.noiseBuf) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuf;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(860 + norm * 540, now);
      nFilter.frequency.exponentialRampToValueAtTime(260, now + 0.17);
      nFilter.Q.value = 1.4;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.09 + norm * 0.19, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      nSrc.connect(nFilter).connect(nGain).connect(this.masterGain);
      nSrc.start(now, Math.random() * 0.6, 0.20);
    }
  }

  playCheckpoint(isFinish = false) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isFinish ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 880.0];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t0 = now + i * 0.09;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      osc.connect(g).connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    });
  }

  playRadarBeep() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, now);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playCountdownBeep(isGo = false) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 480, now);
    const dur = isGo ? 0.36 : 0.16;
    g.gain.setValueAtTime(isGo ? 0.19 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }
}
