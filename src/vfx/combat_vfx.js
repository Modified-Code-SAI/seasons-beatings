/**
 * Season's Beatings — 4-Phase Daytime-Safe Smash Combat VFX Director
 *
 * Wraps `AAAVFXPool` and per-fighter `SlashRibbonTrail` (`NormalBlending` saturated core
 * + subtle additive edge highlight) so bright sunlit stages (Cottontail Orchard, Emerald Cliffs)
 * NEVER wash out to white while dark twilight stages (North Pole) still gleam with crisp HDR punch.
 *
 * 4 Combat VFX Phases:
 *   1. Startup (`move_start`): tight directional charge-up spark flash
 *   2. Active Swing (`move_swing`, EVEN ON WHIFF!): tapered slash crescent + weapon ribbon arc
 *   3. Impact (`hit`, `parry`, `shield_hit`, `projectile_hit`, `hazard_hit`): directional hitsparks,
 *      expanding shockwave ring, and daytime-safe saturated impact starburst pop
 *   4. Aftermath & KO (`tumble` launch smoke puffs, `kill_zoom` flash, multi-ring Star KO fireworks)
 */

import * as THREE from 'three';
import { AAAVFXPool, SlashRibbonTrail } from './aaa_vfx_and_hud_kit.js';
import { FIGHTERS, MAX_PLAYERS } from '../core/contracts.js';

const DEFAULT_SLOT_COLORS = [
  { primary: '#E11D48', secondary: '#7DD3FC' }, // Santa
  { primary: '#F59E0B', secondary: '#38BDF8' }, // Bunny
  { primary: '#10B981', secondary: '#FACC15' }, // Leprechaun
  { primary: '#F472B6', secondary: '#FBBF24' }, // Cupid
];

export class CombatVFXDirector {
  constructor(scene, { maxParticles = 1400, maxRings = 30, maxTelegraphs = 12 } = {}) {
    this.scene = scene;
    this.pool = new AAAVFXPool(scene, { maxParticles, maxRings, maxTelegraphs });

    // Telemetry counters (required for automated visual & combat QA gates)
    this.whiffVfxCount = 0;
    this.hitImpactCount = 0;

    // 1. Per-slot daytime-safe SlashRibbonTrail + active swing arc state
    this.ribbons = [];
    this.swingStates = [];
    for (let slot = 0; slot < MAX_PLAYERS; slot++) {
      const col = DEFAULT_SLOT_COLORS[slot % DEFAULT_SLOT_COLORS.length];
      const ribbon = new SlashRibbonTrail(scene, {
        segments: 16,
        hex: col.primary,
        edgeHex: col.secondary,
      });
      this.ribbons.push(ribbon);
      this.swingStates.push({
        active: false,
        age: 0,
        dur: 0.2,
        origin: { x: 0, y: 1, z: 0 },
        facing: 1,
        radius: 1.9,
        startAngle: -1.1,
        endAngle: 1.35,
      });
    }

    // 2. Pre-allocated Luminous Multi-Ray Radial Impact Flare Pool (Replaces flat paper star polygon!)
    this.impactPops = [];
    this.popCursor = 0;
    const flareTex = typeof document !== 'undefined' ? this._createImpactFlareTexture(256) : null;
    const flareGeo = new THREE.PlaneGeometry(2.3, 2.3);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        map: flareTex,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(flareGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.impactPops.push({ mesh, age: 0, dur: 0.18, maxScale: 1.4, spin: 4.0, active: false });
    }

    // 2B. Pre-allocated 2.5D Vertical XY Sweeping Plasma/Frost Slash Arc Pool (Matches Plate 1 LEFT!)
    this.slashArcs = [];
    this.slashArcCursor = 0;
    const arcTex = typeof document !== 'undefined' ? this._createPlasmaSlashTexture(256) : null;
    const arcGeo = new THREE.PlaneGeometry(2.6, 2.6);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe11d48,
        map: arcTex,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
      const mesh = new THREE.Mesh(arcGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      // Secondary luminous rim glow layer
      const glowMat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        map: arcTex,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const glowMesh = new THREE.Mesh(arcGeo, glowMat);
      glowMesh.position.z = 0.03;
      mesh.add(glowMesh);
      this.slashArcs.push({ mesh, glowMesh, age: 0, dur: 0.22, radius: 1.8, facing: 1, active: false });
    }

    // 2C. Signature Elemental Rainbow-Clover Swirl Ribbon (Finnegan & Plate 5 Roster VFX!)
    const rainbowTex = typeof document !== 'undefined' ? this._createRainbowSwirlTexture(256) : null;
    this.rainbowArcMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 1.65),
      new THREE.MeshBasicMaterial({
        map: rainbowTex,
        transparent: true,
        opacity: 0.80,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.rainbowArcMesh.visible = false;
    scene.add(this.rainbowArcMesh);

    // 3. Pre-allocated Launch Smoke Puff Pool (NormalBlending soft discs for hitstun/tumble trails!)
    this.smokePuffs = [];
    this.smokeCursor = 0;
    const smokeGeo = new THREE.CircleGeometry(0.42, 16);
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        map: this.pool.softTex,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
      const mesh = new THREE.Mesh(smokeGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.smokePuffs.push({ mesh, vx: 0, vy: 0, age: 0, dur: 0.45, baseScale: 0.6, active: false });
    }

    this._tumbleSmokeTimers = new Float32Array(MAX_PLAYERS);
  }

  _createImpactFlareTexture(size = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const c = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    // Soft outer halo glow
    const halo = ctx.createRadialGradient(c, c, 2, c, c, c * 0.92);
    halo.addColorStop(0.0, 'rgba(255,255,245,1.0)');
    halo.addColorStop(0.18, 'rgba(255,230,150,0.92)');
    halo.addColorStop(0.45, 'rgba(255,165,45,0.36)');
    halo.addColorStop(1.0, 'rgba(255,120,20,0.0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);

    // 12 sleek feathered needle rays
    ctx.save();
    ctx.translate(c, c);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const len = i % 2 === 0 ? c * 0.94 : c * 0.58;
      const wid = i % 2 === 0 ? size * 0.045 : size * 0.025;
      ctx.save();
      ctx.rotate(ang);
      const rg = ctx.createLinearGradient(0, 0, len, 0);
      rg.addColorStop(0.0, 'rgba(255,255,255,0.95)');
      rg.addColorStop(0.55, 'rgba(255,220,120,0.55)');
      rg.addColorStop(1.0, 'rgba(255,180,60,0.0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(0, -wid);
      ctx.lineTo(len, 0);
      ctx.lineTo(0, wid);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Subtle crisp shock ring
    ctx.strokeStyle = 'rgba(255,245,200,0.52)';
    ctx.lineWidth = size * 0.024;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.56, 0, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createPlasmaSlashTexture(size = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const c = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    // Painted curved Nintendo Smash-style tapered crescent swoosh (rich saturated outer edge + glowing inner plasma!)
    const steps = 44;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const a0 = -Math.PI * 0.64 + t0 * Math.PI * 1.28;
      const a1 = -Math.PI * 0.64 + t1 * Math.PI * 1.28;
      const env = Math.sin(t0 * Math.PI) * (0.42 + 0.68 * t0);
      const rOuter = c * 0.92;
      const rInner = rOuter - c * 0.36 * env;
      const alpha = Math.pow(Math.sin(t0 * Math.PI), 0.65) * (0.35 + 0.65 * t0);

      const grad = ctx.createRadialGradient(c, c, Math.max(2, rInner), c, c, rOuter);
      grad.addColorStop(0.0, `rgba(255,255,255,0.0)`);
      grad.addColorStop(0.32, `rgba(255,255,255,${(alpha * 0.92).toFixed(3)})`);
      grad.addColorStop(0.78, `rgba(255,255,255,${Math.min(1, alpha * 1.1).toFixed(3)})`);
      grad.addColorStop(1.0, `rgba(255,255,255,0.0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(c, c, rOuter, a0, a1 + 0.025, false);
      ctx.arc(c, c, Math.max(2, rInner), a1 + 0.025, a0, true);
      ctx.closePath();
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createRainbowSwirlTexture(size = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    const colors = [
      'rgba(16, 185, 129, 0.88)',
      'rgba(52, 211, 153, 0.82)',
      'rgba(250, 204, 21, 0.88)',
      'rgba(56, 189, 248, 0.72)',
    ];
    for (let b = 0; b < colors.length; b++) {
      ctx.save();
      ctx.strokeStyle = colors[b];
      ctx.lineWidth = size * (0.036 - b * 0.005);
      ctx.lineCap = 'round';
      ctx.shadowColor = colors[b];
      ctx.shadowBlur = 10;
      ctx.beginPath();
      const yOff = b * 6 - 8;
      ctx.moveTo(size * 0.14, size * 0.78 + yOff);
      ctx.bezierCurveTo(size * 0.34, size * 0.92 + yOff, size * 0.70, size * 0.68 + yOff, size * 0.84, size * 0.24 + yOff);
      ctx.stroke();
      ctx.restore();
    }
    // Tiny floating golden clovers / sparkles along curve
    for (let s = 0; s < 14; s++) {
      const u = s / 13;
      const sx = size * (0.18 + u * 0.66) + Math.sin(s * 3.1) * 14;
      const sy = size * (0.80 - u * 0.56) + Math.cos(s * 2.4) * 16;
      const r = 3.5 + (s % 3) * 2.0;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 2.2);
      g.addColorStop(0.0, 'rgba(255,250,210,1.0)');
      g.addColorStop(0.5, s % 2 === 0 ? 'rgba(250,204,21,0.85)' : 'rgba(52,211,153,0.85)');
      g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  spawnRosterSignatureVfx({ bunnyPos, lepPos, cupidBowPos }) {
    // 1. Finnegan's crisp emerald-gold rainbow swirl & golden coin sparkles (keeps striped socks clear!)
    if (lepPos && this.rainbowArcMesh) {
      this.rainbowArcMesh.position.set(lepPos.x + 0.18, lepPos.y + 0.72, 0.24);
      this.rainbowArcMesh.visible = true;
      this.pool.spawnBurst({ x: lepPos.x + 0.30, y: lepPos.y + 0.70, z: 0.24 }, { hex: '#FACC15', hdrBoost: 1.65, count: 20, speed: 2.6, spread: 0.85, upBias: 1.3, lifeSec: 0.55, gravity: -2.5 });
      this.pool.spawnBurst({ x: lepPos.x - 0.34, y: lepPos.y + 0.50, z: 0.22 }, { hex: '#10B981', hdrBoost: 1.55, count: 16, speed: 2.2, spread: 0.78, upBias: 1.1, lifeSec: 0.55, gravity: -2.0 });
    }
    // 2. Hopper's crisp pastel spring confetti & cyan wind sparkle beneath leaping boots!
    if (bunnyPos) {
      for (const [hex, cnt] of [['#38BDF8', 18], ['#F59E0B', 14], ['#F472B6', 12], ['#34D399', 12]]) {
        this.pool.spawnBurst({ x: bunnyPos.x, y: bunnyPos.y + 0.14, z: 0.20 }, { hex, hdrBoost: 1.55, count: cnt, speed: 3.0, spread: 0.95, upBias: 1.1, lifeSec: 0.52, gravity: -3.5 });
      }
    }
    // 3. Cupid's crisp rose-pink celestial arrow-tip sparkle & floating rose petals!
    if (cupidBowPos) {
      this._spawnImpactStar(cupidBowPos, { hex: '#FB7185', maxScale: 0.24, durationSec: 0.45, spin: 0.4 });
      this.pool.spawnBurst(cupidBowPos, { hex: '#FB7185', hdrBoost: 1.55, count: 16, speed: 2.0, spread: 0.65, upBias: 0.5, lifeSec: 0.52, gravity: -2.0 });
      this.pool.spawnBurst({ x: cupidBowPos.x - 0.16, y: cupidBowPos.y + 0.18, z: 0.18 }, { hex: '#F43F5E', hdrBoost: 1.4, count: 12, speed: 1.8, spread: 0.78, upBias: 0.7, lifeSec: 0.52, gravity: -1.8 });
    }
  }

  _spawnSlashArc(origin, { facing = 1, radius = 1.9, durationSec = 0.22, hex = '#E11D48', secondaryHex = '#7DD3FC', rollBias = 0.0 } = {}) {
    const slot = this.slashArcs[this.slashArcCursor];
    this.slashArcCursor = (this.slashArcCursor + 1) % this.slashArcs.length;
    slot.active = true;
    slot.age = 0;
    slot.dur = Math.max(0.10, durationSec);
    slot.radius = radius;
    slot.facing = facing;
    slot.mesh.position.set(origin.x + facing * 0.42, origin.y + 0.10, (origin.z || 0) + 0.34);
    slot.mesh.scale.set(facing * radius * 0.86, radius * 0.86, 1.0);
    slot.mesh.rotation.set(0, 0, rollBias);
    slot.mesh.material.color.set(hex);
    slot.mesh.material.opacity = 0.96;
    slot.glowMesh.material.color.set(secondaryHex);
    slot.glowMesh.scale.setScalar(1.06);
    slot.glowMesh.material.opacity = 0.42;
    slot.mesh.visible = true;
  }

  setFighterPalette(slot, primaryHex, secondaryHex = '#FFFFFF') {
    const ribbon = this.ribbons[slot];
    if (!ribbon) return;
    if (primaryHex) ribbon.mesh.material.color.set(primaryHex);
    if (secondaryHex) ribbon.edgeMesh.material.color.set(secondaryHex).multiplyScalar(1.4);
  }

  syncFighterPalettesFromState(simState) {
    if (!simState || !Array.isArray(simState.fighters)) return;
    for (const f of simState.fighters) {
      const def = FIGHTERS[f.fighterId];
      if (def) {
        this.setFighterPalette(f.slot, def.vfxPrimaryHex, def.vfxSecondaryHex);
      }
    }
  }

  clearAll() {
    for (let i = 0; i < this.pool.maxParticles; i++) {
      this.pool.pLife[i] = 0;
      this.pool.pPos[i * 3 + 1] = -9999;
    }
    this.pool.points.geometry.attributes.position.needsUpdate = true;
    for (const r of this.pool.rings) { r.active = false; r.mesh.visible = false; }
    for (const tg of this.pool.telegraphs) { tg.active = false; tg.group.visible = false; }
    for (const cr of this.pool.crescents) { cr.active = false; cr.mesh.visible = false; }
    for (const sw of this.swingStates) { sw.active = false; }
    for (const rb of this.ribbons) { rb.mesh.visible = false; rb.edgeMesh.visible = false; }
    for (const p of this.impactPops) { p.active = false; p.mesh.visible = false; }
    for (const sa of this.slashArcs) { sa.active = false; sa.mesh.visible = false; }
    if (this.rainbowArcMesh) this.rainbowArcMesh.visible = false;
    for (const sm of this.smokePuffs) { sm.active = false; sm.mesh.visible = false; }
  }

  _spawnImpactStar(pos, { hex = '#F59E0B', maxScale = 0.88, durationSec = 0.16, spin = 5.0 } = {}) {
    const slot = this.impactPops[this.popCursor];
    this.popCursor = (this.popCursor + 1) % this.impactPops.length;
    slot.active = true;
    slot.age = 0;
    slot.dur = Math.max(0.08, durationSec);
    slot.maxScale = Math.min(maxScale, 1.15);
    slot.spin = spin;
    slot.mesh.position.set(pos.x, pos.y, (pos.z || 0) + 0.32);
    slot.mesh.rotation.set(0, 0, Math.random() * Math.PI * 2);
    slot.mesh.scale.setScalar(slot.maxScale * 0.35);
    slot.mesh.material.color.set(hex);
    slot.mesh.material.opacity = 0.84;
    slot.mesh.visible = true;
  }

  _spawnSmokePuff(pos, { vx = 0, vy = 0.7, scale = 0.85, hex = '#E2E8F0', durationSec = 0.45 } = {}) {
    const slot = this.smokePuffs[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokePuffs.length;
    slot.active = true;
    slot.age = 0;
    slot.dur = durationSec;
    slot.baseScale = scale;
    slot.vx = vx;
    slot.vy = vy;
    slot.mesh.position.set(pos.x, pos.y, (pos.z || 0) - 0.18);
    slot.mesh.scale.setScalar(scale * 0.5);
    slot.mesh.material.color.set(hex);
    slot.mesh.material.opacity = 0.62;
    slot.mesh.visible = true;
  }

  /**
   * Consumes simulation combat events emitted by `stepSimulation()` and dispatches
   * all 4 daytime-safe VFX phases.
   */
  processEvents(events, simState = null) {
    if (!Array.isArray(events) || events.length === 0) return;

    for (let i = 0; i < events.length; i++) {
      const evt = events[i];
      const pos = evt.pos || { x: 0, y: 1, z: 0 };
      const hex = evt.vfxHex || '#F59E0B';

      switch (evt.type) {
        // Phase 1: Startup charge flash
        case 'move_start': {
          this.pool.spawnBurst(pos, {
            hex,
            hdrBoost: 1.75,
            count: 9,
            speed: 3.1,
            spread: 0.7,
            upBias: 0.9,
            lifeSec: 0.22,
            gravity: -4.0,
          });
          break;
        }

        // Phase 2: Active weapon/ability swing (EVEN ON WHIFF!)
        case 'move_swing': {
          this.whiffVfxCount += 1;
          const facing = evt.facing || 1;
          const radius = evt.slashRadius || 1.95;
          const origin = evt.originPos || pos;

          // Crisp painted 2.5D XY fighting-plane plasma/frost crescent arc (Matches Plate 1 LEFT!)
          this._spawnSlashArc(origin, {
            facing,
            radius,
            durationSec: 0.22,
            hex,
            secondaryHex: evt.secondaryHex || '#7DD3FC',
            rollBias: evt.meteor ? -0.45 : 0.12,
          });

          // Activate weapon SlashRibbonTrail arc sweep for this fighter slot
          if (evt.slot !== undefined && this.swingStates[evt.slot]) {
            const ribbon = this.ribbons[evt.slot];
            ribbon.mesh.material.color.set(hex);
            if (evt.secondaryHex) {
              ribbon.edgeMesh.material.color.set(evt.secondaryHex).multiplyScalar(1.4);
            }
            const sw = this.swingStates[evt.slot];
            sw.active = true;
            sw.age = 0;
            sw.dur = 0.19;
            sw.origin = { x: origin.x, y: origin.y, z: 0.26 };
            sw.facing = facing;
            sw.radius = radius * 0.85;
            sw.startAngle = evt.meteor ? 0.35 : -1.05;
            sw.endAngle = evt.meteor ? -2.05 : 1.38;
          }

          // Optional grounded shockwave for slams / down-smashes / reflectors
          if (evt.shockwave) {
            this.pool.spawnShockwaveRing(
              { x: origin.x, y: Math.max(0.05, origin.y - 0.65), z: 0 },
              { hex, maxRadius: radius * 1.45, durationSec: 0.32 }
            );
          }

          // Crisp whiff air-spark streak
          this.pool.spawnBurst(pos, {
            hex,
            hdrBoost: 1.6,
            count: 8,
            speed: 4.5,
            spread: 0.85,
            upBias: 0.6,
            lifeSec: 0.2,
            gravity: -6.0,
          });
          break;
        }

        // Phase 3: Direct Hit Impact (scaled by damage, knockback & Kill-Zoom!)
        case 'hit': {
          this.hitImpactCount += 1;
          const dmg = evt.damage || 10;
          const heavy = dmg >= 14 || Boolean(evt.isKillBlow) || Boolean(evt.isMeteor);
          const count = heavy ? 46 : 26;
          const speed = heavy ? 10.5 : 6.8;

          this.pool.spawnBurst(pos, {
            hex,
            hdrBoost: heavy ? 3.2 : 2.1,
            count,
            speed,
            spread: 1.15,
            upBias: 1.8,
            lifeSec: heavy ? 0.56 : 0.38,
            gravity: -11.0,
          });

          // Expanding shockwave ring tilted cleanly toward 2.5D view
          this.pool.spawnShockwaveRing(pos, {
            hex,
            maxRadius: heavy ? 4.4 : 2.5,
            durationSec: heavy ? 0.36 : 0.24,
            yOffset: 0.02,
          });

          // Saturated daytime-safe starburst impact pop (sized cleanly so fighter silhouettes stay crisp!)
          this._spawnImpactStar(pos, {
            hex: evt.isKillBlow ? '#E11D48' : hex,
            maxScale: heavy ? 1.05 : 0.72,
            durationSec: heavy ? 0.2 : 0.14,
            spin: heavy ? 7.5 : 4.5,
          });

          if (evt.isKillBlow) {
            this._spawnImpactStar(pos, {
              hex: '#FACC15',
              maxScale: 1.45,
              durationSec: 0.22,
              spin: -9.0,
            });
          }
          break;
        }

        // Phase 3B: 5-Frame Perfect Parry / Projectile Reflect!
        case 'parry': {
          this.hitImpactCount += 1;
          this.pool.spawnBurst(pos, {
            hex: '#FBBF24',
            hdrBoost: 3.4,
            count: 38,
            speed: 8.6,
            spread: 1.1,
            upBias: 1.5,
            lifeSec: 0.44,
            gravity: -8.0,
          });
          this.pool.spawnShockwaveRing(pos, { hex: '#FBBF24', maxRadius: 3.8, durationSec: 0.3 });
          this.pool.spawnShockwaveRing(pos, { hex: '#7DD3FC', maxRadius: 2.6, durationSec: 0.22 });
          this._spawnImpactStar(pos, { hex: '#FBBF24', maxScale: 1.85, durationSec: 0.22, spin: 8.0 });
          break;
        }

        // Phase 3C: Shield Block / Shatter
        case 'shield_hit': {
          this.hitImpactCount += 1;
          const brk = Boolean(evt.shieldBreak);
          this.pool.spawnBurst(pos, {
            hex: brk ? '#38BDF8' : '#7DD3FC',
            hdrBoost: brk ? 3.2 : 2.0,
            count: brk ? 44 : 18,
            speed: brk ? 9.5 : 5.4,
            spread: 1.0,
            upBias: 1.4,
            lifeSec: brk ? 0.6 : 0.28,
            gravity: -10.0,
          });
          this.pool.spawnShockwaveRing(pos, {
            hex: '#7DD3FC',
            maxRadius: brk ? 4.2 : 2.1,
            durationSec: brk ? 0.38 : 0.22,
          });
          break;
        }

        // Phase 3D: Projectile Impact / Present Bomb Explosion / Egg Confetti
        case 'projectile_hit': {
          this.hitImpactCount += 1;
          const isBomb = Boolean(evt.explosion);
          const pType = evt.projectileType;
          this.pool.spawnBurst(pos, {
            hex,
            hdrBoost: isBomb ? 3.5 : 2.3,
            count: isBomb ? 52 : 26,
            speed: isBomb ? 10.8 : 6.4,
            spread: 1.2,
            upBias: 2.2,
            lifeSec: isBomb ? 0.62 : 0.4,
            gravity: -11.5,
          });
          if (pType === 'easter_egg') {
            // Secondary festive pastel confetti burst!
            this.pool.spawnBurst(pos, {
              hex: '#F472B6',
              hdrBoost: 2.0,
              count: 16,
              speed: 5.5,
              upBias: 2.8,
              lifeSec: 0.5,
              gravity: -9.0,
            });
          }
          if (isBomb) {
            this.pool.spawnShockwaveRing(pos, { hex: '#F59E0B', maxRadius: 4.8, durationSec: 0.38 });
            this._spawnImpactStar(pos, { hex: '#E11D48', maxScale: 2.2, durationSec: 0.24 });
          } else {
            this._spawnImpactStar(pos, { hex, maxScale: 1.2, durationSec: 0.16 });
          }
          break;
        }

        case 'hazard_hit': {
          this.hitImpactCount += 1;
          this.pool.spawnBurst(pos, {
            hex,
            hdrBoost: 2.8,
            count: 34,
            speed: 8.5,
            upBias: 2.0,
            lifeSec: 0.48,
            gravity: -10.0,
          });
          this.pool.spawnShockwaveRing(pos, { hex, maxRadius: 3.8, durationSec: 0.32 });
          this._spawnImpactStar(pos, { hex, maxScale: 1.75, durationSec: 0.2 });
          break;
        }

        // Phase 4: Locomotion, Projectile Spawn, Kill-Zoom & Star KO Fireworks!
        case 'jump':
        case 'land': {
          this.pool.spawnBurst(pos, {
            hex: '#E2E8F0',
            hdrBoost: 1.2,
            count: 8,
            speed: 2.8,
            spread: 1.2,
            upBias: 0.8,
            lifeSec: 0.24,
            gravity: -6.0,
          });
          this._spawnSmokePuff(pos, { vx: -0.6, vy: 0.5, scale: 0.55, durationSec: 0.28 });
          this._spawnSmokePuff(pos, { vx: 0.6, vy: 0.5, scale: 0.55, durationSec: 0.28 });
          break;
        }

        case 'double_jump': {
          this.pool.spawnShockwaveRing(pos, { hex, maxRadius: 1.9, durationSec: 0.24 });
          this.pool.spawnBurst(pos, {
            hex,
            hdrBoost: 2.0,
            count: 14,
            speed: 4.2,
            spread: 1.1,
            upBias: 0.4,
            lifeSec: 0.32,
            gravity: -5.0,
          });
          break;
        }

        case 'platform_bounce': {
          this.pool.spawnShockwaveRing(pos, { hex: '#34D399', maxRadius: 2.6, durationSec: 0.28 });
          this.pool.spawnBurst(pos, {
            hex: '#FACC15',
            hdrBoost: 2.2,
            count: 18,
            speed: 5.5,
            upBias: 3.6,
            lifeSec: 0.42,
            gravity: -9.5,
          });
          break;
        }

        case 'ledge_grab': {
          this.pool.spawnBurst(pos, {
            hex: '#7DD3FC',
            hdrBoost: 2.2,
            count: 12,
            speed: 3.6,
            upBias: 1.2,
            lifeSec: 0.25,
            gravity: -6.0,
          });
          break;
        }

        case 'projectile_spawn': {
          this.pool.spawnBurst(pos, {
            hex,
            hdrBoost: 2.1,
            count: 12,
            speed: 4.0,
            upBias: 1.0,
            lifeSec: 0.24,
            gravity: -5.0,
          });
          break;
        }

        case 'kill_zoom': {
          this.pool.spawnShockwaveRing(pos, { hex: '#E11D48', maxRadius: 6.2, durationSec: 0.44 });
          this.pool.spawnShockwaveRing(pos, { hex: '#FACC15', maxRadius: 4.2, durationSec: 0.32 });
          this._spawnImpactStar(pos, { hex: '#E11D48', maxScale: 2.8, durationSec: 0.3, spin: 10.0 });
          break;
        }

        // Massive Holiday Ultimate Unleash Burst!
        case 'ultimate_start': {
          this.hitImpactCount += 1;
          this.pool.spawnBurst(pos, {
            hex: '#FACC15',
            hdrBoost: 3.4,
            count: 54,
            speed: 11.5,
            spread: 1.25,
            upBias: 1.8,
            lifeSec: 0.68,
            gravity: -6.0,
          });
          this.pool.spawnBurst(pos, {
            hex,
            hdrBoost: 2.8,
            count: 38,
            speed: 9.2,
            spread: 1.15,
            upBias: 1.4,
            lifeSec: 0.58,
            gravity: -5.0,
          });
          this.pool.spawnShockwaveRing(pos, { hex: '#FACC15', maxRadius: 6.2, durationSec: 0.44 });
          this.pool.spawnShockwaveRing(pos, { hex, maxRadius: 4.4, durationSec: 0.34 });
          this._spawnImpactStar(pos, { hex: '#FACC15', maxScale: 2.4, durationSec: 0.30, spin: 8.5 });
          break;
        }

        // Massive Multi-Ring Star KO Blast-Zone Fireworks!
        case 'ko': {
          const clampedPos = {
            x: Math.max(-13.5, Math.min(13.5, pos.x)),
            y: Math.max(-6.5, Math.min(11.5, pos.y)),
            z: 0,
          };
          this.pool.spawnBurst(clampedPos, {
            hex,
            hdrBoost: 4.0,
            count: 72,
            speed: 14.0,
            spread: 1.35,
            upBias: 2.4,
            lifeSec: 0.88,
            gravity: -7.0,
          });
          this.pool.spawnBurst(clampedPos, {
            hex: '#FACC15',
            hdrBoost: 3.6,
            count: 42,
            speed: 11.2,
            spread: 1.2,
            upBias: 3.0,
            lifeSec: 0.78,
            gravity: -8.0,
          });
          this.pool.spawnShockwaveRing(clampedPos, { hex, maxRadius: 8.5, durationSec: 0.56 });
          this.pool.spawnShockwaveRing(clampedPos, { hex: '#FFFFFF', maxRadius: 5.8, durationSec: 0.4 });
          this._spawnImpactStar(clampedPos, { hex: '#FACC15', maxScale: 3.6, durationSec: 0.36, spin: 6.0 });
          break;
        }

        default:
          break;
      }
    }
    void simState;
  }

  /**
   * Per-frame visual update for particles, slash crescents, weapon ribbon sweeps,
   * daytime-safe starburst pops, and high-velocity hitstun tumble smoke trails.
   */
  update(dt, simState = null) {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this.pool.update(safeDt);

    // 1. Update active per-fighter weapon SlashRibbonTrail sweeps
    for (let slot = 0; slot < this.swingStates.length; slot++) {
      const sw = this.swingStates[slot];
      const ribbon = this.ribbons[slot];
      if (!sw.active) {
        ribbon.pushSample(sw.origin, sw.origin, false);
        continue;
      }

      sw.age += safeDt;
      const t = Math.min(1.0, sw.age / sw.dur);

      // Anchor to live fighter coordinates if simulation state is provided
      if (simState && Array.isArray(simState.fighters)) {
        const f = simState.fighters.find((item) => item.slot === slot);
        if (f) {
          sw.origin.x = f.x;
          sw.origin.y = f.y + 0.95;
        }
      }

      const angle = sw.startAngle + (sw.endAngle - sw.startAngle) * t;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const basePos = {
        x: sw.origin.x + sw.facing * cosA * (sw.radius * 0.32),
        y: sw.origin.y + sinA * (sw.radius * 0.32),
        z: 0.24,
      };
      const tipPos = {
        x: sw.origin.x + sw.facing * cosA * sw.radius,
        y: sw.origin.y + sinA * sw.radius,
        z: 0.32,
      };
      ribbon.pushSample(basePos, tipPos, true);

      if (t >= 1.0) {
        sw.active = false;
      }
    }

    // 2. Emit Launch Smoke Puffs behind fighters tumbling at high velocity in hitstun!
    if (simState && Array.isArray(simState.fighters)) {
      for (let i = 0; i < simState.fighters.length; i++) {
        const f = simState.fighters[i];
        const slotIdx = f.slot % MAX_PLAYERS;
        if (!f.eliminated && f.state === 'hitstun' && f.tumble) {
          this._tumbleSmokeTimers[slotIdx] -= safeDt;
          if (this._tumbleSmokeTimers[slotIdx] <= 0) {
            this._tumbleSmokeTimers[slotIdx] = 0.042;
            this._spawnSmokePuff(
              { x: f.x, y: f.y + 0.85, z: -0.1 },
              {
                vx: -f.kbVx * 0.08,
                vy: 0.8,
                scale: 0.95,
                hex: '#F1F5F9',
                durationSec: 0.42,
              }
            );
          }
        } else {
          this._tumbleSmokeTimers[slotIdx] = 0;
        }
      }
    }

    // 3. Animate luminous multi-ray impact flares
    for (let i = 0; i < this.impactPops.length; i++) {
      const p = this.impactPops[i];
      if (!p.active) continue;
      p.age += safeDt;
      const t = Math.min(1.0, p.age / p.dur);
      const easeOut = 1.0 - Math.pow(1.0 - t, 3);
      p.mesh.scale.setScalar(p.maxScale * (0.42 + 0.72 * easeOut));
      p.mesh.rotation.z += p.spin * safeDt * 0.45;
      p.mesh.material.opacity = (1.0 - t * t) * 0.92;
      if (t >= 1.0) {
        p.active = false;
        p.mesh.visible = false;
      }
    }

    // 3B. Animate 2.5D plasma/frost slash crescent arcs
    for (let i = 0; i < this.slashArcs.length; i++) {
      const sa = this.slashArcs[i];
      if (!sa.active) continue;
      sa.age += safeDt;
      const t = Math.min(1.0, sa.age / sa.dur);
      const grow = 0.82 + 0.30 * (1.0 - Math.pow(1.0 - t, 2));
      sa.mesh.scale.set(sa.facing * sa.radius * grow, sa.radius * grow, 1.0);
      sa.mesh.rotation.z += sa.facing * -1.4 * safeDt;
      const fade = 1.0 - t * t;
      sa.mesh.material.opacity = fade * 0.86;
      sa.glowMesh.material.opacity = fade * 0.68;
      if (t >= 1.0) {
        sa.active = false;
        sa.mesh.visible = false;
      }
    }

    // 4. Animate launch smoke puffs
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const sm = this.smokePuffs[i];
      if (!sm.active) continue;
      sm.age += safeDt;
      const t = Math.min(1.0, sm.age / sm.dur);
      sm.mesh.position.x += sm.vx * safeDt;
      sm.mesh.position.y += sm.vy * safeDt;
      sm.mesh.scale.setScalar(sm.baseScale * (0.55 + t * 1.15));
      sm.mesh.material.opacity = (1.0 - t) * 0.58;
      if (t >= 1.0) {
        sm.active = false;
        sm.mesh.visible = false;
      }
    }
  }

  getTelemetry() {
    return {
      whiffVfxCount: this.whiffVfxCount,
      hitImpactCount: this.hitImpactCount,
    };
  }
}
