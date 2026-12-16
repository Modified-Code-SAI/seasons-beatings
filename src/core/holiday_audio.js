/**
 * Season's Beatings — Spatial Holiday Combat Audio Studio
 *
 * Wraps `AAAProceduralAudioStudio` with bespoke procedural Smash 64/Ultimate foley,
 * per-fighter signature holiday accents (Santa sleigh bells, Bunny spring boings,
 * Leprechaun gold coin clinks, Cupid harp/bow twangs), metallic Perfect Parry chimes,
 * Star KO crowd gasps/cheers, and an upbeat adaptive Holiday-Rock combat synth loop.
 *
 * Telemetry rule: counts every triggered sound cue in `audioEventsCount` even before
 * browser WebAudio unlock so headless playtests & automated QA verify audio hookup cleanly.
 */

import { AAAProceduralAudioStudio } from './aaa_gameplay_physics_audio.js';

export class HolidayAudioStudio {
  constructor() {
    this.studio = new AAAProceduralAudioStudio();
    this.audioEventsCount = 0;
    this.eventCounts = {};
    this.masterVolume = 0.85;
    this._holidayMusicTimer = null;
    this._holidayStep = 0;
  }

  get unlocked() {
    return this.studio.unlocked;
  }

  unlock() {
    const ok = this.studio.unlock();
    if (ok) {
      // Replace base studio's dark Dorian ambient loop with our upbeat Holiday-Rock combat loop!
      if (this.studio._musicTimer) {
        clearInterval(this.studio._musicTimer);
        this.studio._musicTimer = null;
      }
      this.setMasterVolume(this.masterVolume);
      this._startHolidayRockLoop();
    }
    return ok;
  }

  setMasterVolume(vol01 = 0.85) {
    this.masterVolume = Math.max(0, Math.min(1, Number(vol01) || 0));
    if (this.studio.ctx && this.studio.buses && this.studio.buses.sfx) {
      this.studio.buses.sfx.gain.value = 0.88 * this.masterVolume;
      this.studio.buses.music.gain.value = 0.36 * this.masterVolume;
      this.studio.buses.ambience.gain.value = 0.4 * this.masterVolume;
      this.studio.buses.ui.gain.value = 0.55 * this.masterVolume;
    }
  }

  setMusicIntensity(level01) {
    this.studio.setMusicIntensity(level01);
  }

  updateListener(pos, forward, up) {
    this.studio.updateListener(pos, forward, up);
  }

  _recordCue(tag) {
    this.audioEventsCount += 1;
    this.eventCounts[tag] = (this.eventCounts[tag] || 0) + 1;
  }

  _isReady() {
    return Boolean(this.studio.unlocked && this.studio.ctx && this.studio.buses.sfx);
  }

  _outNode(pos, busName = 'sfx') {
    const bus = this.studio.buses[busName] || this.studio.buses.sfx;
    return this.studio._spatialTarget(pos, bus);
  }

  // -------------------------------------------------------------------------
  // Bespoke Holiday & Smash Foley Synthesizers
  // -------------------------------------------------------------------------

  playSwingWhoosh(pos = null, { radius = 1.9, fighterId = null } = {}) {
    this._recordCue('swing');
    if (!this._isReady()) return;

    const ctx = this.studio.ctx;
    const now = ctx.currentTime;
    const out = this._outNode(pos);

    // Filtered noise swoosh scaled by weapon size
    const src = ctx.createBufferSource();
    src.buffer = this.studio._noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const startFreq = Math.max(320, 920 - radius * 160);
    bp.frequency.setValueAtTime(startFreq, now);
    bp.frequency.exponentialRampToValueAtTime(startFreq * 2.2, now + 0.06);
    bp.frequency.exponentialRampToValueAtTime(240, now + 0.16);
    bp.Q.value = 2.4;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.24, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    src.connect(bp);
    bp.connect(env);
    env.connect(out);
    src.start(now);
    src.stop(now + 0.19);

    // Character signature holiday flourish!
    if (fighterId === 'santa') this._synthSleighBells(out, now, 0.16);
    else if (fighterId === 'cupid') this._synthHarpPluck(out, now, 783.99, 0.12);
  }

  playSmashHit(pos = null, { damage = 10, isKillBlow = false, isMeteor = false, fighterId = null } = {}) {
    this._recordCue(isKillBlow ? 'kill_hit' : 'hit');
    if (!this._isReady()) return;

    const ctx = this.studio.ctx;
    const now = ctx.currentTime;
    const out = this._outNode(pos);
    const heavy = damage >= 14 || isKillBlow || isMeteor;
    const intensity = Math.min(1.25, 0.65 + damage * 0.032);

    if (heavy) this.studio._duckBackground(0.32);

    // Layer 1: Sub-bass Smash body thump
    const sub = ctx.createOscillator();
    const subEnv = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(heavy ? 185 : 220, now);
    sub.frequency.exponentialRampToValueAtTime(heavy ? 36 : 58, now + (heavy ? 0.24 : 0.14));
    subEnv.gain.setValueAtTime(0.75 * intensity, now);
    subEnv.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.26 : 0.16));
    sub.connect(subEnv);
    subEnv.connect(out);
    sub.start(now);
    sub.stop(now + 0.28);

    // Layer 2: Punchy transient crack (high-impact slap)
    const crack = ctx.createBufferSource();
    crack.buffer = this.studio._noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(heavy ? 1650 : 2100, now);
    hp.Q.value = 1.4;
    const cEnv = ctx.createGain();
    cEnv.gain.setValueAtTime(0.58 * intensity, now);
    cEnv.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.12 : 0.075));
    crack.connect(hp);
    hp.connect(cEnv);
    cEnv.connect(out);
    crack.start(now);
    crack.stop(now + 0.14);

    // Layer 3: Warhammer crunch / Meteor anvil clang on heavy strikes
    if (heavy) {
      const crunch = ctx.createOscillator();
      const cGain = ctx.createGain();
      crunch.type = 'sawtooth';
      crunch.frequency.setValueAtTime(isMeteor ? 140 : 112, now);
      crunch.frequency.exponentialRampToValueAtTime(44, now + 0.18);
      cGain.gain.setValueAtTime(0.34, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      crunch.connect(cGain);
      cGain.connect(out);
      crunch.start(now);
      crunch.stop(now + 0.22);
    }

    // Layer 4: Signature Holiday Character Accent
    if (fighterId === 'santa') this._synthSleighBells(out, now, 0.22);
    else if (fighterId === 'leprechaun') this._synthCoinClink(out, now, 0.24);
    else if (fighterId === 'cupid') this._synthHarpPluck(out, now, 1046.5, 0.18);
  }

  playParryChime(pos = null) {
    this._recordCue('parry');
    if (!this._isReady()) return;

    const ctx = this.studio.ctx;
    const now = ctx.currentTime;
    const out = this._outNode(pos);
    this.studio._duckBackground(0.28);

    // Unmistakable metallic Perfect Parry bell chord (bright inharmonic partials)
    const freqs = [987.77, 1479.98, 2637.02];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 1.015, now + 0.34);
      env.gain.setValueAtTime(0.34 / (i + 1), now);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(env);
      env.connect(out);
      osc.start(now);
      osc.stop(now + 0.4);
    }
  }

  playShieldHit(pos = null, shieldBreak = false) {
    this._recordCue(shieldBreak ? 'shield_break' : 'shield_hit');
    if (!this._isReady()) return;

    const ctx = this.studio.ctx;
    const now = ctx.currentTime;
    const out = this._outNode(pos);

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(shieldBreak ? 1400 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(shieldBreak ? 120 : 280, now + (shieldBreak ? 0.45 : 0.11));
    env.gain.setValueAtTime(shieldBreak ? 0.55 : 0.3, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + (shieldBreak ? 0.48 : 0.13));
    osc.connect(env);
    env.connect(out);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  playJump(pos = null, { isDouble = false, fighterId = null } = {}) {
    this._recordCue(isDouble ? 'double_jump' : 'jump');
    if (!this._isReady()) return;

    const ctx = this.studio.ctx;
    const now = ctx.currentTime;
    const out = this._outNode(pos);

    if (fighterId === 'bunny') {
      this._synthSpringBoing(out, now, isDouble ? 1.25 : 1.0);
      return;
    }
    if (fighterId === 'cupid' && isDouble) {
      this._synthHarpPluck(out, now, 659.25, 0.22);
      this._synthHarpPluck(out, now + 0.04, 880.0, 0.18);
      return;
    }

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    const base = isDouble ? 330 : 220;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 2.1, now + 0.12);
    env.gain.setValueAtTime(0.22, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(env);
    env.connect(out);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playPlatformBounce(pos = null) {
    this._recordCue('platform_bounce');
    if (!this._isReady()) return;
    this._synthSpringBoing(this._outNode(pos), this.studio.ctx.currentTime, 1.35);
  }

  playProjectileSpawn(pos = null, projectileType = 'easter_egg') {
    this._recordCue('projectile_spawn');
    if (!this._isReady()) return;
    const ctx = this.studio.ctx;
    const now = ctx.currentTime;
    const out = this._outNode(pos);

    if (projectileType === 'gold_coin' || projectileType === 'pot_anvil') {
      this._synthCoinClink(out, now, 0.34);
    } else if (projectileType === 'heart_arrow') {
      // Bowstring twang + harp shimmer
      this._synthHarpPluck(out, now, 440, 0.3);
      this._synthHarpPluck(out, now + 0.025, 880, 0.22);
    } else if (projectileType === 'present_bomb') {
      this._synthSleighBells(out, now, 0.28);
      this.studio.playImpact('energy_cast', pos, 0.55);
    } else {
      this._synthSpringBoing(out, now, 1.15);
    }
  }

  playProjectileHit(pos = null, { projectileType = 'easter_egg', explosion = false } = {}) {
    this._recordCue('projectile_hit');
    if (!this._isReady()) return;

    if (explosion || projectileType === 'present_bomb') {
      this.studio.playImpact('explosion', pos, 0.95);
      return;
    }
    const now = this.studio.ctx.currentTime;
    const out = this._outNode(pos);
    if (projectileType === 'gold_coin' || projectileType === 'pot_anvil') {
      this._synthCoinClink(out, now, 0.42);
    } else if (projectileType === 'heart_arrow') {
      this._synthHarpPluck(out, now, 1174.66, 0.32);
    } else {
      this.studio.playImpact('melee_hit', pos, 0.65);
    }
  }

  playKillZoom(pos = null) {
    this._recordCue('kill_zoom');
    if (!this._isReady()) return;

    const ctx = this.studio.ctx;
    const now = ctx.currentTime;
    const out = this._outNode(pos);
    this.studio._duckBackground(0.55);

    // Smash Ultimate dramatic lightning-bolt crack + cinematic bass drop!
    const drop = ctx.createOscillator();
    const dEnv = ctx.createGain();
    drop.type = 'sawtooth';
    drop.frequency.setValueAtTime(160, now);
    drop.frequency.exponentialRampToValueAtTime(32, now + 0.42);
    dEnv.gain.setValueAtTime(0.62, now);
    dEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    drop.connect(dEnv);
    dEnv.connect(out);
    drop.start(now);
    drop.stop(now + 0.48);

    const crack = ctx.createOscillator();
    const cEnv = ctx.createGain();
    crack.type = 'square';
    crack.frequency.setValueAtTime(2200, now);
    crack.frequency.exponentialRampToValueAtTime(520, now + 0.16);
    cEnv.gain.setValueAtTime(0.28, now);
    cEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    crack.connect(cEnv);
    cEnv.connect(out);
    crack.start(now);
    crack.stop(now + 0.2);
  }

  playStarKO(pos = null) {
    this._recordCue('ko');
    if (!this._isReady()) return;

    const ctx = this.studio.ctx;
    const now = ctx.currentTime;
    const out = this._outNode(pos);

    // 1. Blast-zone thunderous explosion
    this.studio.playImpact('explosion', pos, 1.15);

    // 2. Crowd gasp & holiday cheer bandpass swell!
    const crowd = ctx.createBufferSource();
    crowd.buffer = this.studio._noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(700, now + 0.08);
    bp.frequency.exponentialRampToValueAtTime(1450, now + 0.42);
    bp.frequency.exponentialRampToValueAtTime(950, now + 0.85);
    bp.Q.value = 1.9;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, now + 0.06);
    env.gain.linearRampToValueAtTime(0.28, now + 0.25);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.92);

    crowd.connect(bp);
    bp.connect(env);
    env.connect(this.studio.buses.sfx);
    crowd.start(now + 0.06);
    crowd.stop(now + 0.95);
  }

  playVictoryFanfare() {
    this._recordCue('victory');
    if (!this._isReady()) return;

    const ctx = this.studio.ctx;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.11;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.32, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(env);
      env.connect(this.studio.buses.ui);
      osc.start(t);
      osc.stop(t + 0.45);
    });
    this._synthSleighBells(this.studio.buses.ui, now + 0.22, 0.3);
  }

  // -------------------------------------------------------------------------
  // Signature Micro-Synths (Sleigh Bells, Spring Boing, Gold Coin, Harp)
  // -------------------------------------------------------------------------

  _synthSleighBells(out, now, gainPeak = 0.2) {
    const ctx = this.studio.ctx;
    const bellFreqs = [3520, 4186, 5274];
    for (let i = 0; i < bellFreqs.length; i++) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(bellFreqs[i] * (0.97 + Math.random() * 0.06), now + i * 0.015);
      env.gain.setValueAtTime(gainPeak / (i + 1.2), now + i * 0.015);
      env.gain.exponentialRampToValueAtTime(0.0008, now + 0.18 + i * 0.02);
      osc.connect(env);
      env.connect(out);
      osc.start(now + i * 0.015);
      osc.stop(now + 0.22 + i * 0.02);
    }
  }

  _synthSpringBoing(out, now, pitchScale = 1.0) {
    const ctx = this.studio.ctx;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const env = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175 * pitchScale, now);
    osc.frequency.exponentialRampToValueAtTime(490 * pitchScale, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(340 * pitchScale, now + 0.24);

    lfo.frequency.value = 32;
    lfoGain.gain.value = 38 * pitchScale;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    env.gain.setValueAtTime(0.32, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(env);
    env.connect(out);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.28);
    lfo.stop(now + 0.28);
  }

  _synthCoinClink(out, now, gainPeak = 0.3) {
    const ctx = this.studio.ctx;
    const notes = [1975.53, 2637.02]; // B6 -> E7 sparkling coin clink!
    notes.forEach((freq, i) => {
      const t = now + i * 0.045;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(gainPeak, t);
      env.gain.exponentialRampToValueAtTime(0.0008, t + 0.22);
      osc.connect(env);
      env.connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  _synthHarpPluck(out, now, freq = 659.25, gainPeak = 0.22) {
    const ctx = this.studio.ctx;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    env.gain.setValueAtTime(gainPeak, now);
    env.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
    osc.connect(env);
    env.connect(out);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  // -------------------------------------------------------------------------
  // Upbeat Adaptive Holiday-Rock Combat Synth Loop (138 BPM)
  // -------------------------------------------------------------------------

  _startHolidayRockLoop() {
    if (this._holidayMusicTimer || !this.studio.ctx) return;
    // Festive C-major / Mixolydian holiday-rock progression
    const bassLine = [130.81, 130.81, 164.81, 196.0, 174.61, 174.61, 196.0, 146.83];
    const leadLine = [523.25, 659.25, 783.99, 659.25, 698.46, 880.0, 783.99, 659.25];

    this._holidayMusicTimer = setInterval(() => {
      const ctx = this.studio.ctx;
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const step = this._holidayStep++ % 8;
      const intensity = this.studio.musicIntensity;
      const musicBus = this.studio.buses.music;

      // Driving Holiday-Rock Bass Pulse
      const bass = ctx.createOscillator();
      const bEnv = ctx.createGain();
      bass.type = 'sawtooth';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 280 + intensity * 620;
      bass.frequency.value = bassLine[step];
      bEnv.gain.setValueAtTime(0.14 + intensity * 0.08, now);
      bEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      bass.connect(lp);
      lp.connect(bEnv);
      bEnv.connect(musicBus);
      bass.start(now);
      bass.stop(now + 0.21);

      // Festive 8th-Note Sleigh-Bell Accent on offbeats!
      if (step % 2 === 1 && intensity >= 0.25) {
        this._synthSleighBells(musicBus, now, 0.055 * (0.5 + intensity));
      }

      // Climax Heroic Holiday Brass/Lead Riff
      if (intensity >= 0.45) {
        const lead = ctx.createOscillator();
        const lEnv = ctx.createGain();
        lead.type = 'triangle';
        lead.frequency.value = leadLine[step];
        lEnv.gain.setValueAtTime(0.09 * intensity, now);
        lEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        lead.connect(lEnv);
        lEnv.connect(musicBus);
        lead.start(now);
        lead.stop(now + 0.2);
      }
    }, 217); // 138 BPM 8th notes
  }

  // -------------------------------------------------------------------------
  // Simulation Event Dispatcher & Telemetry
  // -------------------------------------------------------------------------

  processEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return;

    for (let i = 0; i < events.length; i++) {
      const evt = events[i];
      const pos = evt.pos || null;

      switch (evt.type) {
        case 'move_start':
          this._recordCue('move_start');
          if (this._isReady() && evt.fighterId === 'santa') {
            this._synthSleighBells(this._outNode(pos), this.studio.ctx.currentTime, 0.12);
          }
          break;
        case 'move_swing':
          this.playSwingWhoosh(pos, { radius: evt.slashRadius || 1.9, fighterId: evt.fighterId });
          break;
        case 'hit':
          this.playSmashHit(pos, {
            damage: evt.damage || 10,
            isKillBlow: Boolean(evt.isKillBlow),
            isMeteor: Boolean(evt.isMeteor),
            fighterId: evt.attackerFighterId,
          });
          break;
        case 'parry':
          this.playParryChime(pos);
          break;
        case 'shield_hit':
          this.playShieldHit(pos, Boolean(evt.shieldBreak));
          break;
        case 'jump':
          this.playJump(pos, { isDouble: false, fighterId: evt.fighterId });
          break;
        case 'double_jump':
          this.playJump(pos, { isDouble: true, fighterId: evt.fighterId });
          break;
        case 'land':
          this._recordCue('land');
          this.studio.playFootstep('stone', pos, 0.65);
          break;
        case 'ledge_grab':
          this._recordCue('ledge_grab');
          this.studio.playFootstep('metal', pos, 0.72);
          break;
        case 'platform_bounce':
          this.playPlatformBounce(pos);
          break;
        case 'projectile_spawn':
          this.playProjectileSpawn(pos, evt.projectileType);
          break;
        case 'projectile_hit':
          this.playProjectileHit(pos, {
            projectileType: evt.projectileType,
            explosion: Boolean(evt.explosion),
          });
          break;
        case 'hazard_hit':
          this.playSmashHit(pos, { damage: 15, isKillBlow: false, fighterId: 'santa' });
          break;
        case 'ultimate_start':
          this.playUltimateFanfare(pos, evt.fighterId);
          break;
        case 'kill_zoom':
          this.playKillZoom(pos);
          break;
        case 'ko':
          this.playStarKO(pos);
          break;
        case 'victory':
          this.playVictoryFanfare();
          break;
        default:
          break;
      }
    }
  }

  playUltimateFanfare(pos = null, fighterId = 'santa') {
    this._recordCue('ultimate_start');
    if (!this._isReady()) return;
    const ctx = this.studio.ctx;
    const now = ctx.currentTime;
    const out = this._outNode(pos);
    this.studio._duckBackground(0.45);
    // Heroic rising holiday power triad + sub punch
    const notes = fighterId === 'cupid' ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 493.88, 587.33, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      gain.gain.setValueAtTime(0.001, now + i * 0.045);
      gain.gain.linearRampToValueAtTime(0.26, now + i * 0.045 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.42);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.45);
    });
    if (fighterId === 'santa') this._synthSleighBells(out, now, 0.34);
    else if (fighterId === 'cupid') this._synthHarpPluck(out, now, 1046.5, 0.28);
  }

  getTelemetry() {
    return {
      audioEventsCount: this.audioEventsCount,
      unlocked: this.studio.unlocked,
    };
  }

  dispose() {
    if (this._holidayMusicTimer) {
      clearInterval(this._holidayMusicTimer);
      this._holidayMusicTimer = null;
    }
    if (this.studio._musicTimer) {
      clearInterval(this.studio._musicTimer);
      this.studio._musicTimer = null;
    }
  }
}
