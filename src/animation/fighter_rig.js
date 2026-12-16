/**
 * Season's Beatings — 2.5D Illustrated Cartoon Rigged Fighter & Projectile Engine
 *
 * Renders each holiday hero (St. Nick, Hopper, Finnegan, Eros) as a crisp, high-contrast
 * Hybrid Pixar-Meets-Arcade-Cartoon 2.5D illustrated fighter with:
 *   - 4 expressive hand-painted full-body cartoon poses per fighter (idle, run, attack, hitstun)
 *     aligned strictly by body centroid & grounded foot baseline (`sprites_manifest.json`)
 *   - Custom `Cartoon25DShader` supporting lighting-mood tinting, crisp warm-ivory hit-flash,
 *     Smash charge pulse, invulnerability blink, AND an edge-detected golden silhouette aura
 *     when the fighter's Holiday Ultimate Meter reaches 100%!
 *   - Juicy live 2.5D skeletal/procedural animation across all 15 clips (breathing bounce,
 *     stride rock, jumpsquat compression, double-jump somersault, heavy attack anticipation +
 *     forward lunge, Ultimate hover burst, hitstun shake/tumble, victory hops)
 *   - Height-scaled grounded shadow oval, translucent Smash shield bubble, and crisp
 *     illustrated 2.5D spinning/oriented holiday projectiles
 */

import * as THREE from 'three';
import { FIGHTERS, FIGHTER_IDS } from '../core/contracts.js';

// Fallback manifest metrics in case async JSON fetch hasn't resolved on frame 0
const DEFAULT_FIGHTER_METRICS = {
  santa: {
    idle: { aspect: 1.06, cxRatio: 0.53, footYRatio: 0.98, path: './assets/sprites/fighters/santa/idle.webp' },
    run: { aspect: 0.77, cxRatio: 0.56, footYRatio: 0.98, path: './assets/sprites/fighters/santa/run.webp' },
    attack: { aspect: 1.09, cxRatio: 0.37, footYRatio: 0.98, path: './assets/sprites/fighters/santa/attack.webp' },
    hitstun: { aspect: 1.14, cxRatio: 0.58, footYRatio: 0.98, path: './assets/sprites/fighters/santa/hitstun.webp' },
  },
  bunny: {
    idle: { aspect: 0.68, cxRatio: 0.51, footYRatio: 0.98, path: './assets/sprites/fighters/bunny/idle.webp' },
    run: { aspect: 0.91, cxRatio: 0.46, footYRatio: 0.98, path: './assets/sprites/fighters/bunny/run.webp' },
    attack: { aspect: 1.02, cxRatio: 0.45, footYRatio: 0.98, path: './assets/sprites/fighters/bunny/attack.webp' },
    hitstun: { aspect: 1.00, cxRatio: 0.55, footYRatio: 0.98, path: './assets/sprites/fighters/bunny/hitstun.webp' },
  },
  leprechaun: {
    idle: { aspect: 0.88, cxRatio: 0.51, footYRatio: 0.98, path: './assets/sprites/fighters/leprechaun/idle.webp' },
    run: { aspect: 0.94, cxRatio: 0.49, footYRatio: 0.98, path: './assets/sprites/fighters/leprechaun/run.webp' },
    attack: { aspect: 0.94, cxRatio: 0.46, footYRatio: 0.98, path: './assets/sprites/fighters/leprechaun/attack.webp' },
    hitstun: { aspect: 0.95, cxRatio: 0.48, footYRatio: 0.98, path: './assets/sprites/fighters/leprechaun/hitstun.webp' },
  },
  cupid: {
    idle: { aspect: 0.92, cxRatio: 0.51, footYRatio: 0.98, path: './assets/sprites/fighters/cupid/idle.webp' },
    run: { aspect: 0.88, cxRatio: 0.50, footYRatio: 0.98, path: './assets/sprites/fighters/cupid/run.webp' },
    attack: { aspect: 0.89, cxRatio: 0.45, footYRatio: 0.98, path: './assets/sprites/fighters/cupid/attack.webp' },
    hitstun: { aspect: 0.96, cxRatio: 0.55, footYRatio: 0.98, path: './assets/sprites/fighters/cupid/hitstun.webp' },
  },
};

const DEFAULT_PROJ_METRICS = {
  present_bomb: { path: './assets/sprites/projectiles/present_bomb.webp', aspect: 0.77, baseSize: 0.72 },
  easter_egg: { path: './assets/sprites/projectiles/easter_egg.webp', aspect: 0.77, baseSize: 0.64 },
  gold_coin: { path: './assets/sprites/projectiles/gold_coin.webp', aspect: 0.98, baseSize: 0.58 },
  heart_arrow: { path: './assets/sprites/projectiles/heart_arrow.webp', aspect: 3.71, baseSize: 0.36 },
  pot_anvil: { path: './assets/sprites/projectiles/gold_coin.webp', aspect: 0.98, baseSize: 0.96 },
};

// Visual height multiplier per fighter (slightly taller than physics capsule so ears/hats/wings read heroically!)
const FIGHTER_VISUAL_HEIGHT = {
  santa: 2.38,
  bunny: 2.52,
  leprechaun: 2.18,
  cupid: 2.48,
};

const MOOD_FIGHTER_TINT = {
  aurora_twilight: new THREE.Color('#f4f8ff'),
  golden_hour: new THREE.Color('#fff5e0'),
  high_fantasy_day: new THREE.Color('#ffffff'),
  rose_sunset: new THREE.Color('#fff2f7'),
  storm_noir: new THREE.Color('#dce8ff'),
};

class DampedSpring {
  constructor(initial = 1.0, stiffness = 240, damping = 18) {
    this.value = initial;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }
  update(target, dt) {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    const force = (target - this.value) * this.stiffness;
    this.velocity += (force - this.velocity * this.damping) * safeDt;
    this.value += this.velocity * safeDt;
    return this.value;
  }
  impulse(dv) {
    this.velocity += dv;
  }
}

function createSoftShadowTexture(size = 128) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const h = size * 0.5;
  const g = ctx.createRadialGradient(h, h, 2, h, h, h - 2);
  g.addColorStop(0.0, 'rgba(6, 10, 24, 0.62)');
  g.addColorStop(0.55, 'rgba(8, 14, 30, 0.34)');
  g.addColorStop(1.0, 'rgba(8, 14, 30, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCartoon25DMaterial(initialTex = null) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uMap: { value: initialTex },
      uMoodTint: { value: new THREE.Color('#ffffff') },
      uHitFlash: { value: 0.0 },
      uChargeColor: { value: new THREE.Color('#fbbf24') },
      uChargeAmt: { value: 0.0 },
      uUltReady: { value: 0.0 },
      uInvuln: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uMoodTint;
      uniform float uHitFlash;
      uniform vec3 uChargeColor;
      uniform float uChargeAmt;
      uniform float uUltReady;
      uniform float uInvuln;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        float a = tex.a;

        // Subtle golden silhouette rim glow when Holiday Ultimate is 100% READY or during Ultimate!
        float aura = 0.0;
        if (uUltReady > 0.02 && a < 0.85) {
          float rad = 0.012 + 0.004 * sin(uTime * 10.0);
          float n = 0.0;
          n = max(n, texture2D(uMap, vUv + vec2(rad, 0.0)).a);
          n = max(n, texture2D(uMap, vUv + vec2(-rad, 0.0)).a);
          n = max(n, texture2D(uMap, vUv + vec2(0.0, rad)).a);
          n = max(n, texture2D(uMap, vUv + vec2(0.0, -rad)).a);
          n = max(n, texture2D(uMap, vUv + vec2(rad * 0.72, rad * 0.72)).a);
          n = max(n, texture2D(uMap, vUv + vec2(-rad * 0.72, -rad * 0.72)).a);
          n = max(n, texture2D(uMap, vUv + vec2(-rad * 0.72, rad * 0.72)).a);
          n = max(n, texture2D(uMap, vUv + vec2(rad * 0.72, -rad * 0.72)).a);
          aura = clamp(n - a, 0.0, 1.0) * uUltReady;
        }

        float finalAlpha = max(a, aura * 0.92);
        if (finalAlpha < 0.03) discard;

        // Crisp sRGB-vibrant cartoon shading with gentle mood harmony
        vec3 col = tex.rgb * uMoodTint;
        // Subtle top-down highlight gradient for lush 2.5D volume
        col *= (0.96 + 0.08 * smoothstep(0.08, 0.92, vUv.y));

        // Smash charge tint pulse
        if (uChargeAmt > 0.01) {
          col = mix(col, col * 1.15 + uChargeColor * 0.42, uChargeAmt);
        }

        // Crisp warm comic hit-flash (keeps expression & lineart readable even on bright white/cream fur!)
        if (uHitFlash > 0.01) {
          col = mix(col, vec3(1.0, 0.90, 0.64), clamp(uHitFlash * 0.48, 0.0, 0.52));
        }

        // Invulnerability respawn shimmer
        if (uInvuln > 0.5) {
          col = mix(col, vec3(0.75, 0.90, 1.0), 0.35);
          finalAlpha *= 0.78;
        }

        // Composite golden Ultimate rim outline cleanly behind/around sprite contour
        vec3 ultCol = mix(vec3(1.0, 0.72, 0.12), vec3(1.0, 0.98, 0.65), 0.5 + 0.5 * sin(uTime * 12.0 + vUv.y * 8.0));
        col = mix(ultCol * 1.15, col, smoothstep(0.15, 0.75, a));

        gl_FragColor = vec4(col, finalAlpha);
      }
    `,
  });
}

export class FighterVisualManager {
  constructor(scene, renderer = null) {
    this.scene = scene;
    this.renderer = renderer;
    this.maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4) : 4;

    this.texLoader = new THREE.TextureLoader();
    this.metrics = { fighters: DEFAULT_FIGHTER_METRICS, projectiles: DEFAULT_PROJ_METRICS };
    this.fighterTextures = new Map(); // `${fid}:${pose}` -> THREE.Texture
    this.projTextures = new Map();    // `projType` -> THREE.Texture

    this.root = new THREE.Group();
    this.root.name = 'HolidayFighters25DRoot';
    scene.add(this.root);

    this.projRoot = new THREE.Group();
    this.projRoot.name = 'HolidayProjectiles25DRoot';
    scene.add(this.projRoot);

    this.shadowTex = createSoftShadowTexture(128);
    this.activeFighters = new Map(); // slot -> actor
    this.activeProjectiles = new Map(); // id -> projVisual
    this.clipsPlayed = new Set();
    this.currentMood = 'aurora_twilight';
    this.elapsedSec = 0;
  }

  _loadTex(url) {
    return new Promise((resolve) => {
      this.texLoader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = this.maxAniso;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = true;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        () => resolve(null)
      );
    });
  }

  async preloadAll() {
    try {
      const resp = await fetch('./assets/sprites/sprites_manifest.json');
      if (resp.ok) {
        const data = await resp.json();
        if (data?.fighters) this.metrics.fighters = data.fighters;
        if (data?.projectiles) {
          for (const [k, v] of Object.entries(data.projectiles)) {
            this.metrics.projectiles[k] = {
              ...(DEFAULT_PROJ_METRICS[k] || { baseSize: 0.65 }),
              ...v,
            };
          }
        }
      }
    } catch (_) {}

    const tasks = [];
    for (const fid of FIGHTER_IDS) {
      const fMeta = this.metrics.fighters[fid] || DEFAULT_FIGHTER_METRICS[fid];
      for (const pose of ['idle', 'run', 'attack', 'hitstun']) {
        const url = fMeta?.[pose]?.path || `./assets/sprites/fighters/${fid}/${pose}.webp`;
        tasks.push(
          this._loadTex(url).then((tex) => {
            if (tex) this.fighterTextures.set(`${fid}:${pose}`, tex);
          })
        );
      }
    }
    for (const [ptype, pmeta] of Object.entries(this.metrics.projectiles)) {
      tasks.push(
        this._loadTex(pmeta.path).then((tex) => {
          if (tex) this.projTextures.set(ptype, tex);
        })
      );
    }
    await Promise.all(tasks);

    // Refresh any already-mounted actors immediately after preload resolves
    for (const actor of this.activeFighters.values()) {
      this._applyPose(actor, actor.currentPose || 'idle', true);
    }
  }

  setMood(moodName) {
    this.currentMood = moodName || 'aurora_twilight';
    const tint = MOOD_FIGHTER_TINT[this.currentMood] || MOOD_FIGHTER_TINT.aurora_twilight;
    for (const actor of this.activeFighters.values()) {
      actor.spriteMat.uniforms.uMoodTint.value.copy(tint);
    }
  }

  _disposeActor(actor) {
    if (!actor) return;
    if (actor.root.parent) actor.root.parent.remove(actor.root);
    actor.spriteGeo?.dispose();
    actor.spriteMat?.dispose();
    actor.shadowMesh?.geometry?.dispose();
    actor.shadowMesh?.material?.dispose();
    actor.shieldMesh?.geometry?.dispose();
    actor.shieldMesh?.material?.dispose();
  }

  syncRoster(fighters) {
    if (!Array.isArray(fighters)) return;
    const validSlots = new Set();
    for (const f of fighters) {
      validSlots.add(f.slot);
      const existing = this.activeFighters.get(f.slot);
      if (existing && existing.fighterId === f.fighterId) continue;
      if (existing) this._disposeActor(existing);
      const actor = this._createFighterActor(f.slot, f.fighterId);
      this.activeFighters.set(f.slot, actor);
      this.root.add(actor.root);
    }
    for (const [slot, actor] of this.activeFighters.entries()) {
      if (!validSlots.has(slot)) {
        this._disposeActor(actor);
        this.activeFighters.delete(slot);
      }
    }
  }

  _createFighterActor(slot, fighterId) {
    const def = FIGHTERS[fighterId] || FIGHTERS.santa;
    const root = new THREE.Group();
    root.name = `Fighter25D_${slot}_${fighterId}`;

    // Layer slight Z separation per slot so 4 brawlers overlapping never Z-fight!
    const slotZ = 0.08 + slot * 0.035;

    // Animated pivot group anchored at feet (y = 0)
    const animPivot = new THREE.Group();
    animPivot.position.z = slotZ;
    root.add(animPivot);

    // Illustrated 2.5D sprite quad (origin normalized to bottom-center via geometry offset!)
    const spriteGeo = new THREE.PlaneGeometry(1, 1);
    const initialTex = this.fighterTextures.get(`${fighterId}:idle`) || null;
    const spriteMat = createCartoon25DMaterial(initialTex);
    const moodTint = MOOD_FIGHTER_TINT[this.currentMood] || MOOD_FIGHTER_TINT.aurora_twilight;
    spriteMat.uniforms.uMoodTint.value.copy(moodTint);
    spriteMat.uniforms.uChargeColor.value.set(def.vfxPrimaryHex || '#fbbf24');

    const spriteMesh = new THREE.Mesh(spriteGeo, spriteMat);
    spriteMesh.renderOrder = 20 + slot;
    animPivot.add(spriteMesh);

    // Soft grounded shadow ellipse resting cleanly on stage surface
    const shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.65, 0.42),
      new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    shadowMesh.position.set(0, 0.03, slotZ - 0.05);
    shadowMesh.renderOrder = 10;
    root.add(shadowMesh);

    // Translucent Smash Shield Bubble
    const shieldMesh = new THREE.Mesh(
      new THREE.CircleGeometry(1.22, 32),
      new THREE.MeshBasicMaterial({
        color: def.accentHex || '#38bdf8',
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    shieldMesh.position.set(0, 1.08, slotZ + 0.08);
    shieldMesh.renderOrder = 32;
    shieldMesh.visible = false;
    root.add(shieldMesh);

    const actor = {
      slot,
      fighterId,
      def,
      root,
      animPivot,
      spriteMesh,
      spriteGeo,
      spriteMat,
      shadowMesh,
      shieldMesh,
      currentPose: 'idle',
      facingSign: 1,
      squashSpring: new DampedSpring(1.0, 260, 17),
      leanSpring: new DampedSpring(0.0, 220, 16),
      lungeSpring: new DampedSpring(0.0, 280, 18),
      hitFlashTimer: 0,
      lastGrounded: true,
      spinAngle: 0,
      animTime: slot * 1.15,
    };
    this._applyPose(actor, 'idle', true);
    return actor;
  }

  _applyPose(actor, poseKey, force = false) {
    if (!force && actor.currentPose === poseKey && actor.spriteMat.uniforms.uMap.value) return;
    actor.currentPose = poseKey;
    const tex =
      this.fighterTextures.get(`${actor.fighterId}:${poseKey}`) ||
      this.fighterTextures.get(`${actor.fighterId}:idle`) ||
      null;
    if (tex) {
      actor.spriteMat.uniforms.uMap.value = tex;
    }

    const fMeta = this.metrics.fighters[actor.fighterId] || DEFAULT_FIGHTER_METRICS[actor.fighterId];
    const pMeta = fMeta?.[poseKey] || fMeta?.idle || { aspect: 1.0, cxRatio: 0.5, footYRatio: 0.98 };
    const visH = FIGHTER_VISUAL_HEIGHT[actor.fighterId] || 2.35;
    // Slight dynamic scale lift on dramatic attack/hitstun silhouettes
    const poseScale = poseKey === 'attack' ? 1.04 : poseKey === 'hitstun' ? 0.98 : 1.0;
    const h = visH * poseScale;
    const w = h * (pMeta.aspect || 1.0);

    actor.spriteMesh.scale.set(w, h, 1);
    // Align exact body centroid horizontally & feet at y=0 vertically!
    const offX = (0.5 - (pMeta.cxRatio ?? 0.5)) * w;
    const offY = ((pMeta.footYRatio ?? 0.98) - 0.5) * h - 0.04;
    actor.spriteMesh.position.set(offX, offY, 0);
  }

  _resolvePoseAndClip(simF) {
    if (simF.clip && simF.clip !== 'Idle' && simF.state === 'idle' && simF.percent > 0) {
      // Preserve explicit Look-Dev showcase clip overrides
      const c = simF.clip;
      if (c === 'Attack_Heavy' || c === 'Attack_Jab' || c === 'Special_Cast' || c === 'Ultimate') {
        return { clip: c, pose: 'attack' };
      }
      if (c === 'Special_Dash' || c === 'Run' || c === 'Jump' || c === 'DoubleJump' || c === 'Fall') {
        return { clip: c, pose: 'run' };
      }
      if (c === 'Hitstun') return { clip: c, pose: 'hitstun' };
    }

    if (simF.state === 'victory' || simF.clip === 'Victory') return { clip: 'Victory', pose: 'idle' };
    if (simF.state === 'hitstun' || simF.state === 'grabbed') return { clip: 'Hitstun', pose: 'hitstun' };
    if (simF.state === 'attack') {
      const c = simF.clip || 'Attack_Jab';
      if (c === 'Special_Dash') return { clip: c, pose: 'run' };
      return { clip: c, pose: 'attack' };
    }
    if (simF.state === 'shield' || simF.state === 'air_dodge') return { clip: 'Shield', pose: 'idle' };
    if (simF.state === 'crouch') return { clip: 'Crouch', pose: 'idle' };
    if (simF.state === 'jumpsquat') return { clip: 'Jump', pose: 'run' };
    if (!simF.grounded) {
      if (simF.clip === 'DoubleJump') return { clip: 'DoubleJump', pose: 'run' };
      return { clip: simF.vy > 0.8 ? 'Jump' : 'Fall', pose: 'run' };
    }
    if (Math.abs(simF.vx) > 0.65) {
      return { clip: Math.abs(simF.vx) > 4.2 ? 'Run' : 'Walk', pose: 'run' };
    }
    return { clip: 'Idle', pose: 'idle' };
  }

  triggerHitFlash(slot, durationSec = 0.16) {
    const actor = this.activeFighters.get(slot);
    if (actor) actor.hitFlashTimer = Math.max(actor.hitFlashTimer, durationSec);
  }

  getWeaponTipWorldPos(slot) {
    const actor = this.activeFighters.get(slot);
    if (!actor) return null;
    const p = actor.root.position;
    const f = actor.facingSign || 1;
    return {
      base: { x: p.x + f * 0.35, y: p.y + 1.05, z: 0.25 },
      tip: { x: p.x + f * 1.48, y: p.y + 1.25, z: 0.25 },
    };
  }

  update(dt, simState, alpha = 1.0) {
    if (!simState) return;
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
    this.elapsedSec += safeDt;
    this.syncRoster(simState.fighters);

    for (const simF of simState.fighters) {
      const actor = this.activeFighters.get(simF.slot);
      if (!actor) continue;

      const alive = simF.stocks > 0 && simF.respawnTimer <= 0 && !simF.eliminated;
      actor.root.visible = alive;
      if (!alive) continue;

      actor.animTime += safeDt;
      const interpX = simF.prevX !== undefined ? simF.prevX + (simF.x - simF.prevX) * alpha : simF.x;
      const interpY = simF.prevY !== undefined ? simF.prevY + (simF.y - simF.prevY) * alpha : simF.y;
      actor.root.position.set(interpX, interpY, 0);

      const { clip, pose } = this._resolvePoseAndClip(simF);
      this.clipsPlayed.add(clip);
      this._applyPose(actor, pose);

      const facing = simF.facing >= 0 ? 1 : -1;
      actor.facingSign = facing;

      // Landing / takeoff tactile squash-and-stretch impulse
      if (!actor.lastGrounded && simF.grounded) {
        actor.squashSpring.impulse(-4.4);
      } else if (actor.lastGrounded && !simF.grounded && simF.vy > 3.5) {
        actor.squashSpring.impulse(3.6);
      }
      actor.lastGrounded = simF.grounded;

      // Per-clip juicy arcade 2.5D animation curves (breathing, stride bounce, anticipation, lunge, tumble!)
      let targetSy = 1.0;
      let targetLean = 0.0;
      let targetLunge = 0.0;
      let bobY = 0.0;

      if (clip === 'Idle') {
        const breath = Math.sin(actor.animTime * 4.8);
        targetSy = 1.0 + breath * 0.032;
        targetLean = Math.sin(actor.animTime * 2.4) * 0.028;
      } else if (clip === 'Walk' || clip === 'Run') {
        const freq = clip === 'Run' ? 14.0 : 9.0;
        const stride = Math.abs(Math.sin(actor.animTime * freq));
        bobY = stride * (clip === 'Run' ? 0.14 : 0.07);
        targetSy = 0.96 + stride * 0.08;
        targetLean = -0.10 * (clip === 'Run' ? 1.0 : 0.55);
      } else if (clip === 'Crouch') {
        targetSy = 0.74;
        targetLean = -0.06;
      } else if (clip === 'Jump' || clip === 'Fall') {
        targetSy = simF.vy > 0 ? 1.10 : 0.96;
        targetLean = THREE.MathUtils.clamp(-simF.vx * facing * 0.014, -0.18, 0.14);
      } else if (clip === 'DoubleJump') {
        targetSy = 1.04;
        actor.spinAngle -= safeDt * 14.5;
      } else if (clip === 'Attack_Jab' || clip === 'Attack_Heavy' || clip === 'Special_Cast' || clip === 'Special_Dash' || clip === 'Ultimate') {
        const mf = simF.moveFrame || 0;
        const isUlt = clip === 'Ultimate';
        if (mf < 5) {
          // Snappy anticipation coil back
          targetLunge = -0.18;
          targetLean = 0.14;
          targetSy = 0.92;
        } else {
          // Explosive forward follow-through strike!
          targetLunge = isUlt ? 0.34 : clip === 'Attack_Heavy' ? 0.28 : 0.18;
          targetLean = -0.12;
          targetSy = isUlt ? 1.12 : 1.04;
          if (isUlt) bobY = 0.32 + Math.sin(actor.animTime * 22.0) * 0.08;
        }
      } else if (clip === 'Hitstun') {
        targetSy = 0.92;
        targetLean = 0.22;
        if (simF.tumble) actor.spinAngle += safeDt * 12.0;
      } else if (clip === 'Victory') {
        const hop = Math.abs(Math.sin(actor.animTime * 6.5));
        bobY = hop * 0.28;
        targetSy = 0.95 + hop * 0.12;
      }

      if (clip !== 'DoubleJump' && !(clip === 'Hitstun' && simF.tumble)) {
        actor.spinAngle *= Math.max(0, 1 - safeDt * 18);
      }

      const sy = THREE.MathUtils.clamp(actor.squashSpring.update(targetSy, safeDt), 0.70, 1.28);
      const sx = 1.0 / Math.sqrt(sy);
      const lean = actor.leanSpring.update(targetLean, safeDt);
      const lunge = actor.lungeSpring.update(targetLunge, safeDt);

      actor.animPivot.scale.set(facing * sx, sy, 1.0);
      actor.animPivot.position.x = facing * lunge;
      actor.animPivot.position.y = bobY;
      actor.animPivot.rotation.z = facing * (lean + actor.spinAngle);

      // Ground contact shadow: stays pinned smoothly beneath grounded/low fighters!
      const heightAboveFloor = Math.max(0, interpY);
      const shadowFade = THREE.MathUtils.clamp(1.0 - heightAboveFloor * 0.16, 0.15, 1.0);
      actor.shadowMesh.visible = heightAboveFloor < 6.0 && !simF.hideFeetRing;
      actor.shadowMesh.position.set(0, -interpY + (simF.onPlatformId ? interpY : 0) + 0.03, actor.animPivot.position.z - 0.05);
      // Pin shadow directly to fighter's local floor when on a platform or grounded
      if (simF.grounded) {
        actor.shadowMesh.position.y = 0.02;
        actor.shadowMesh.scale.set(1.05, 1.0, 1.0);
        actor.shadowMesh.material.opacity = 0.68;
      } else {
        actor.shadowMesh.position.y = Math.max(-interpY + 0.02, -4.5);
        actor.shadowMesh.scale.set(0.95 * shadowFade, shadowFade, 1.0);
        actor.shadowMesh.material.opacity = 0.52 * shadowFade;
      }

      // Shield bubble scaling
      const shielding = simF.state === 'shield';
      actor.shieldMesh.visible = shielding;
      if (shielding) {
        const sRatio = Math.max(0.32, (simF.shieldHp || 0) / 100);
        actor.shieldMesh.scale.setScalar(sRatio);
        actor.shieldMesh.material.opacity = 0.20 + 0.24 * sRatio;
      }

      // Shader status uniforms (Hit-Flash, Smash Charge, Golden Ultimate-Ready Rim Aura, Invuln!)
      if (actor.hitFlashTimer > 0) actor.hitFlashTimer = Math.max(0, actor.hitFlashTimer - safeDt);
      const u = actor.spriteMat.uniforms;
      u.uTime.value = this.elapsedSec;
      u.uHitFlash.value = actor.hitFlashTimer > 0 ? Math.min(1.0, actor.hitFlashTimer * 7.5) : 0.0;
      const isCharging = simF.state === 'attack' && (simF.chargeFrames || 0) > 0;
      u.uChargeAmt.value = isCharging ? 0.45 + 0.35 * Math.sin(this.elapsedSec * 24.0) : 0.0;
      const ultReady = (simF.ultimateMeter || 0) >= 100 || clip === 'Ultimate';
      u.uUltReady.value = ultReady ? (clip === 'Ultimate' ? 1.0 : 0.85) : 0.0;
      const isInvulnBlink = (simF.invulnFrames || 0) > 0 && Math.floor((simState.frame || 0) / 3) % 2 === 0;
      u.uInvuln.value = isInvulnBlink ? 1.0 : 0.0;
    }

    this._syncProjectiles(simState.projectiles || [], safeDt);
  }

  _syncProjectiles(projectiles, dt) {
    const aliveIds = new Set();
    for (const p of projectiles) {
      aliveIds.add(p.id);
      let vis = this.activeProjectiles.get(p.id);
      if (!vis) {
        const pMeta = this.metrics.projectiles[p.type] || DEFAULT_PROJ_METRICS.easter_egg;
        const tex = this.projTextures.get(p.type) || this.projTextures.get('easter_egg') || null;
        const baseH = pMeta.baseSize || 0.65;
        const baseW = baseH * (pMeta.aspect || 1.0);
        const geo = new THREE.PlaneGeometry(baseW, baseH);
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          color: p.type === 'pot_anvil' ? '#94a3b8' : '#ffffff',
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 28;
        this.projRoot.add(mesh);
        vis = { mesh, type: p.type, spin: 0 };
        this.activeProjectiles.set(p.id, vis);
      }

      vis.mesh.position.set(p.x, p.y, 0.24);
      if (p.type === 'heart_arrow') {
        const ang = Math.atan2(p.vy || 0, p.vx || 1);
        vis.mesh.rotation.z = ang;
      } else {
        vis.spin += dt * ((p.vx || 1) >= 0 ? -9.5 : 9.5);
        vis.mesh.rotation.z = vis.spin;
      }
    }

    for (const [id, vis] of this.activeProjectiles.entries()) {
      if (!aliveIds.has(id)) {
        this.projRoot.remove(vis.mesh);
        vis.mesh.geometry.dispose();
        vis.mesh.material.dispose();
        this.activeProjectiles.delete(id);
      }
    }
  }

  getClipsPlayed() {
    return Array.from(this.clipsPlayed);
  }
}
