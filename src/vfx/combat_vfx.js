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

    // 2. Pre-allocated Daytime-Safe Saturated Impact Starburst Pop Pool (NormalBlending core!)
    this.impactPops = [];
    this.popCursor = 0;
    const starShape = this._createStarShape(8, 1.0, 0.36);
    const starGeo = new THREE.ShapeGeometry(starShape);
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
      const mesh = new THREE.Mesh(starGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.impactPops.push({ mesh, age: 0, dur: 0.18, maxScale: 1.4, spin: 4.0, active: false });
    }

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

  _createStarShape(points = 8, outerR = 1.0, innerR = 0.38) {
    const shape = new THREE.Shape();
    const total = points * 2;
    for (let i = 0; i < total; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / total) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    return shape;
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

          // Tapered NormalBlending crescent tilted into the 2.5D XY view plane
          this.pool.spawnSlashCrescent(
            { x: origin.x + facing * 0.45, y: origin.y + 0.1, z: 0.28 },
            {
              yawRad: facing > 0 ? -0.35 : Math.PI + 0.35,
              pitchTiltRad: Math.PI * 0.44,
              radius,
              durationSec: 0.22,
              hex,
            }
          );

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

    // 3. Animate daytime-safe impact starburst pops
    for (let i = 0; i < this.impactPops.length; i++) {
      const p = this.impactPops[i];
      if (!p.active) continue;
      p.age += safeDt;
      const t = Math.min(1.0, p.age / p.dur);
      const easeOut = 1.0 - Math.pow(1.0 - t, 3);
      p.mesh.scale.setScalar(p.maxScale * (0.35 + 0.65 * easeOut));
      p.mesh.rotation.z += p.spin * safeDt;
      p.mesh.material.opacity = (1.0 - t * t) * 0.95;
      if (t >= 1.0) {
        p.active = false;
        p.mesh.visible = false;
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
