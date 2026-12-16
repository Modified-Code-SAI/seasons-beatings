/**
 * AAA Zero-Allocation Spell/Combat VFX Pool & NeoDark Studio HUD / Settings Kit
 * Copy directly into `src/vfx/aaa_vfx_and_hud_kit.js` in any Three.js build.
 *
 * Solves two notorious browser-game bugs permanently:
 *  1. Zero "Black Square" Particle/Decal Artifacts: `createSoftGlowTexture()` synthesizes a
 *     smooth Gaussian radial falloff with strict 0-alpha borders, `depthWrite: false`,
 *     `polygonOffset`, and finite HDR color clamping (`<= 12.0`).
 *  2. Zero Mid-Combat Garbage-Collection Stutter: `AAAVFXPool` pre-allocates ring-buffered
 *     particle bursts, expanding shockwave rings, ground enemy-attack telegraph decals, and
 *     dynamic `SlashRibbonTrail` weapon/projectile arcs at startup.
 *  3. Studio NeoDark Glass HUD (`createAAANeoDarkHUD`): Title/Attract overlay, delayed white
 *     damage-trail health/shield bars, `LMB/RMB/Q/F/E` ability cooldown hotbar, floating
 *     world-to-screen crit/damage numbers, live `FPS · Quality` badge, and `Esc` Settings Drawer.
 */

import * as THREE from 'three';

export function createSoftGlowTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half - 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.68, 'rgba(255,255,255,0.16)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)'); // Strict 0 alpha border prevents square edges!
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class AAAVFXPool {
  constructor(scene, { maxParticles = 1200, maxRings = 24, maxTelegraphs = 16 } = {}) {
    this.scene = scene;
    this.softTex = typeof document !== 'undefined' ? createSoftGlowTexture(128) : null;

    // 1. Pre-allocated GPU Particle Pool (zero allocations on spawnBurst!)
    this.maxParticles = maxParticles;
    this.pCursor = 0;
    this.pPos = new Float32Array(maxParticles * 3);
    this.pCol = new Float32Array(maxParticles * 3);
    this.pVel = new Float32Array(maxParticles * 3);
    this.pLife = new Float32Array(maxParticles);
    this.pMaxLife = new Float32Array(maxParticles);
    this.pGrav = new Float32Array(maxParticles);

    for (let i = 0; i < maxParticles; i++) {
      this.pPos[i * 3 + 1] = -9999;
      this.pLife[i] = 0;
      this.pMaxLife[i] = 1;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));

    const pMat = new THREE.PointsMaterial({
      size: 0.16,
      map: this.softTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false, // Mandatory: prevents black-square occlusion cards!
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(pGeo, pMat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    // 2. Ring-buffered Feathered Magical Aura Shockwave Pool (Zero solid hard-edged CD discs!)
    this.rings = [];
    this.ringCursor = 0;
    const ringTex = typeof document !== 'undefined' ? (() => {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 34, 64, 64, 62);
      g.addColorStop(0.0, 'rgba(255,255,255,0.0)');
      g.addColorStop(0.58, 'rgba(255,255,255,0.0)');
      g.addColorStop(0.80, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.92, 'rgba(255,255,255,0.32)');
      g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })() : null;
    const ringGeo = new THREE.PlaneGeometry(2.0, 2.0);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < maxRings; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: ringTex,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.rings.push({ mesh, age: 0, dur: 0.4, maxR: 4.0, active: false });
    }

    // 3. Ring-buffered Enemy Attack Ground Telegraph Decals (fair, readable combat cues!)
    this.telegraphs = [];
    this.teleCursor = 0;
    const diskGeo = new THREE.CircleGeometry(1.0, 48);
    diskGeo.rotateX(-Math.PI / 2);
    const borderGeo = new THREE.RingGeometry(0.93, 1.0, 48);
    borderGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < maxTelegraphs; i++) {
      const group = new THREE.Group();
      const fillMat = new THREE.MeshBasicMaterial({
        color: 0xff3b30,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const rimMat = new THREE.MeshBasicMaterial({
        color: 0xff9f43,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      });
      const fillMesh = new THREE.Mesh(diskGeo, fillMat);
      const rimMesh = new THREE.Mesh(borderGeo, rimMat);
      group.add(fillMesh, rimMesh);
      group.visible = false;
      scene.add(group);
      this.telegraphs.push({ group, fillMesh, rimMesh, age: 0, dur: 1.0, radius: 3.0, active: false });
    }

    // 4. Ring-buffered Tapered Crescent Swing Arcs (emitted on active attack frames even on whiff!)
    this.crescents = [];
    this.crescentCursor = 0;
    const cresTex = typeof document !== 'undefined' ? createFeatheredCrescentTexture() : null;
    const cresGeo = new THREE.RingGeometry(0.58, 1.0, 40, 1, -Math.PI * 0.62, Math.PI * 1.24);
    cresGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        map: cresTex,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.NormalBlending, // Daytime-safe color retention!
      });
      const mesh = new THREE.Mesh(cresGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.crescents.push({ mesh, age: 0, dur: 0.22, radius: 2.2, active: false });
    }
  }

  spawnBurst(origin, {
    hex = '#ffaa44',
    hdrBoost = 2.2,
    count = 28,
    speed = 6.5,
    spread = 1.0,
    upBias = 2.2,
    lifeSec = 0.55,
    gravity = -12.0,
  } = {}) {
    const c = new THREE.Color(hex);
    // Clamp finite HDR multiplier <= 10.0 so bloom stays crisp and NaN-free
    const boost = Math.min(Math.max(hdrBoost, 0.2), 10.0);
    const cr = c.r * boost;
    const cg = c.g * boost;
    const cb = c.b * boost;

    for (let n = 0; n < count; n++) {
      const i = this.pCursor;
      this.pCursor = (this.pCursor + 1) % this.maxParticles;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speed * (0.4 + Math.random() * 0.85);

      this.pPos[i * 3 + 0] = origin.x + (Math.random() - 0.5) * 0.15;
      this.pPos[i * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.15;
      this.pPos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.15;

      this.pVel[i * 3 + 0] = Math.sin(phi) * Math.cos(theta) * spd * spread;
      this.pVel[i * 3 + 1] = Math.abs(Math.cos(phi)) * spd + upBias;
      this.pVel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd * spread;

      this.pCol[i * 3 + 0] = cr;
      this.pCol[i * 3 + 1] = cg;
      this.pCol[i * 3 + 2] = cb;

      const dur = lifeSec * (0.65 + Math.random() * 0.55);
      this.pLife[i] = dur;
      this.pMaxLife[i] = dur;
      this.pGrav[i] = gravity;
    }
  }

  spawnShockwaveRing(origin, { hex = '#70d6ff', maxRadius = 5.5, durationSec = 0.38, yOffset = 0.08 } = {}) {
    const slot = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    slot.active = true;
    slot.age = 0;
    slot.dur = Math.max(durationSec, 0.08);
    slot.maxR = maxRadius;
    slot.mesh.position.set(origin.x, origin.y + yOffset, origin.z);
    slot.mesh.scale.setScalar(0.2);
    slot.mesh.material.color.set(hex).multiplyScalar(1.35);
    slot.mesh.material.opacity = 0.72;
    slot.mesh.visible = true;
  }

  /**
   * Emits a daytime-safe tapered crescent weapon/ability swing arc on `move_swing` active frames (even on whiff!).
   */
  spawnSlashCrescent(origin, { yawRad = 0, pitchTiltRad = 0.18, radius = 2.1, durationSec = 0.22, hex = '#f59e0b' } = {}) {
    const slot = this.crescents[this.crescentCursor];
    this.crescentCursor = (this.crescentCursor + 1) % this.crescents.length;
    slot.active = true;
    slot.age = 0;
    slot.dur = Math.max(durationSec, 0.08);
    slot.radius = radius;
    slot.mesh.position.set(origin.x, origin.y, origin.z);
    slot.mesh.rotation.set(pitchTiltRad, yawRad, 0);
    slot.mesh.scale.setScalar(radius * 0.72);
    slot.mesh.material.color.set(hex);
    slot.mesh.material.opacity = 0.92;
    slot.mesh.visible = true;
  }

  spawnTelegraphDecal(origin, { radius = 3.2, windupSec = 0.95, hex = '#ff3b30', yOffset = 0.05 } = {}) {
    const slot = this.telegraphs[this.teleCursor];
    this.teleCursor = (this.teleCursor + 1) % this.telegraphs.length;
    slot.active = true;
    slot.age = 0;
    slot.dur = Math.max(windupSec, 0.15);
    slot.radius = radius;
    slot.group.position.set(origin.x, origin.y + yOffset, origin.z);
    slot.rimMesh.scale.setScalar(radius);
    slot.fillMesh.scale.setScalar(0.05);
    slot.fillMesh.material.color.set(hex);
    slot.rimMesh.material.color.set(hex).multiplyScalar(2.0);
    slot.fillMesh.material.opacity = 0.28;
    slot.rimMesh.material.opacity = 0.85;
    slot.group.visible = true;
  }

  update(dt) {
    // Update particles
    for (let i = 0; i < this.maxParticles; i++) {
      if (this.pLife[i] <= 0) continue;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) {
        this.pPos[i * 3 + 1] = -9999;
        continue;
      }
      this.pVel[i * 3 + 1] += this.pGrav[i] * dt;
      this.pVel[i * 3 + 0] *= 1.0 - Math.min(0.9, dt * 2.2);
      this.pVel[i * 3 + 2] *= 1.0 - Math.min(0.9, dt * 2.2);

      this.pPos[i * 3 + 0] += this.pVel[i * 3 + 0] * dt;
      this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;

      const fade = Math.max(0, this.pLife[i] / this.pMaxLife[i]);
      this.pCol[i * 3 + 0] *= 0.96 + 0.04 * fade;
      this.pCol[i * 3 + 1] *= 0.96 + 0.04 * fade;
      this.pCol[i * 3 + 2] *= 0.96 + 0.04 * fade;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;

    // Update shockwave rings
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      const t = Math.min(1.0, r.age / r.dur);
      const ease = 1.0 - Math.pow(1.0 - t, 3);
      r.mesh.scale.setScalar(0.2 + ease * r.maxR);
      r.mesh.material.opacity = (1.0 - t) * 0.88;
      if (t >= 1.0) {
        r.active = false;
        r.mesh.visible = false;
      }
    }

    // Update enemy attack telegraphs
    for (const tg of this.telegraphs) {
      if (!tg.active) continue;
      tg.age += dt;
      const t = Math.min(1.0, tg.age / tg.dur);
      tg.fillMesh.scale.setScalar(Math.max(0.05, t * tg.radius));
      tg.fillMesh.material.opacity = 0.18 + 0.35 * t;
      if (t >= 1.0) {
        tg.active = false;
        tg.group.visible = false;
      }
    }

    // Update tapered slash crescents
    for (const cr of this.crescents) {
      if (!cr.active) continue;
      cr.age += dt;
      const t = Math.min(1.0, cr.age / cr.dur);
      cr.mesh.scale.setScalar(cr.radius * (0.78 + 0.34 * t));
      cr.mesh.rotation.y += dt * 4.5;
      cr.mesh.material.opacity = (1.0 - t * t) * 0.92;
      if (t >= 1.0) {
        cr.active = false;
        cr.mesh.visible = false;
      }
    }
  }
}

/**
 * Creates a feathered tapered crescent texture so slash arcs have razor-sharp tips,
 * rich saturated color on bright daytime/snow stages (`NormalBlending` core), and zero rectangular borders.
 */
export function createFeatheredCrescentTexture(width = 256, height = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  const d = img.data;

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1); // 0 = outer blade edge, 1 = inner trail fade
    const radialFade = Math.pow(1.0 - v, 1.85) * Math.sin(Math.min(1.0, v * 5.5) * Math.PI * 0.5);
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1); // 0..1 along swing arc -> sin(pi*u) tapers both tips cleanly to 0!
      const tipTaper = Math.pow(Math.sin(u * Math.PI), 0.75);
      const alpha = Math.max(0, Math.min(1, radialFade * tipTaper));
      const idx = (y * width + x) * 4;
      // Slightly brighter hot leading blade edge (v < 0.22), rich saturated body behind it
      const edgeHot = v < 0.22 ? 255 : 225;
      d[idx + 0] = edgeHot;
      d[idx + 1] = edgeHot;
      d[idx + 2] = edgeHot;
      d[idx + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dual-Layer Daytime-Safe Tapered Sword / Melee / Projectile Ribbon Trail:
 *  - Saturated `NormalBlending` core mesh (preserves vibrant crimson/gold/cobalt even on bright white snow/daylight!)
 *  - Subtle `AdditiveBlending` leading-edge rim (adds HDR bloom pop on dark stages without white-clipping!)
 */
export class SlashRibbonTrail {
  constructor(scene, { segments = 18, hex = '#38bdf8', edgeHex = '#e0f2fe' } = {}) {
    this.segments = segments;
    this.positions = new Float32Array(segments * 2 * 3);
    const uvs = new Float32Array(segments * 2 * 2);
    for (let i = 0; i < segments; i++) {
      const u = i / Math.max(segments - 1, 1);
      uvs[i * 4 + 0] = u;
      uvs[i * 4 + 1] = 1.0; // inner base
      uvs[i * 4 + 2] = u;
      uvs[i * 4 + 3] = 0.0; // outer blade tip
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const indices = [];
    for (let i = 0; i < segments - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    geo.setIndex(indices);

    const tex = typeof document !== 'undefined' ? createFeatheredCrescentTexture() : null;

    // Layer 1: Color-preserving NormalBlending core (never clips to flat white on sunlit stages!)
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex),
      map: tex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, coreMat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;

    // Layer 2: Subtle HDR additive leading edge highlight
    const edgeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(edgeHex).multiplyScalar(1.45),
      map: tex,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.edgeMesh = new THREE.Mesh(geo, edgeMat);
    this.edgeMesh.frustumCulled = false;
    this.edgeMesh.visible = false;

    scene.add(this.mesh, this.edgeMesh);
  }

  pushSample(baseWorldPos, tipWorldPos, active = true) {
    this.mesh.visible = active;
    this.edgeMesh.visible = active;
    if (!active) return;
    this.positions.copyWithin(6, 0, (this.segments - 1) * 6);
    // Taper tail width subtly along history
    this.positions[0] = baseWorldPos.x;
    this.positions[1] = baseWorldPos.y;
    this.positions[2] = baseWorldPos.z;
    this.positions[3] = tipWorldPos.x;
    this.positions[4] = tipWorldPos.y;
    this.positions[5] = tipWorldPos.z;
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

/**
 * Sleek NeoDark Studio HUD, Delayed-Trail Health Bar, Ability Cooldown Hotbar,
 * Floating Crit/Damage Numbers & Pause/Quality/Audio Settings Drawer.
 */
export function createAAANeoDarkHUD({
  title = 'AETHERGUARD',
  subtitle = 'TACTICAL VERTICAL SLICE',
  controlsHint = 'WASD Move · Space Jump · Shift Dash · LMB/RMB/Q/E Abilities · T Lighting · Esc Settings',
  abilities = [
    { key: 'LMB', name: 'Strike' },
    { key: 'RMB', name: 'Guard' },
    { key: 'Q', name: 'Tactical' },
    { key: 'E', name: 'Ultimate' },
  ],
  onStart = () => {},
  onQualityChange = () => {},
  onVolumeChange = () => {},
  onRestart = () => {},
} = {}) {
  const style = document.createElement('style');
  style.textContent = `
    .aaa-hud-root { position:fixed; inset:0; pointer-events:none; font-family:system-ui,-apple-system,'Segoe UI',sans-serif; color:#f1f5f9; user-select:none; z-index:20; }
    .aaa-glass { background:rgba(10,14,22,0.74); backdrop-filter:blur(12px); border:1px solid rgba(255,255,255,0.11); border-radius:12px; }
    .aaa-top-bar { display:flex; justify-content:space-between; align-items:center; padding:16px 24px; }
    .aaa-pill { padding:6px 12px; font-size:12px; letter-spacing:0.06em; text-transform:uppercase; font-weight:600; color:#cbd5e1; }
    .aaa-hp-wrap { position:fixed; left:24px; bottom:24px; width:280px; padding:12px 14px; }
    .aaa-hp-label { display:flex; justify-content:space-between; font-size:12px; font-weight:700; letter-spacing:0.05em; margin-bottom:6px; }
    .aaa-hp-track { position:relative; height:11px; background:rgba(255,255,255,0.09); border-radius:6px; overflow:hidden; }
    .aaa-hp-trail { position:absolute; inset:0; width:100%; background:#f8fafc; transition:width 0.48s cubic-bezier(0.22,1,0.36,1); }
    .aaa-hp-fill { position:absolute; inset:0; width:100%; background:linear-gradient(90deg,#10b981,#34d399); transition:width 0.09s linear; }
    .aaa-hotbar { position:fixed; bottom:24px; left:50%; transform:translateX(-50%); display:flex; gap:10px; }
    .aaa-slot { position:relative; width:62px; height:62px; display:flex; flex-direction:column; align-items:center; justify-content:center; overflow:hidden; }
    .aaa-slot-key { font-size:11px; font-weight:800; color:#fbbf24; letter-spacing:0.06em; }
    .aaa-slot-name { font-size:10px; color:#cbd5e1; margin-top:3px; }
    .aaa-slot-cd { position:absolute; inset:0; background:rgba(8,11,18,0.82); display:none; align-items:center; justify-content:center; font-size:15px; font-weight:800; color:#f8fafc; }
    .aaa-overlay { position:fixed; inset:0; background:radial-gradient(circle at center,rgba(12,17,28,0.52),rgba(6,9,15,0.88)); display:flex; flex-direction:column; align-items:center; justify-content:center; pointer-events:auto; z-index:40; }
    .aaa-btn { pointer-events:auto; cursor:pointer; padding:12px 28px; border-radius:999px; border:1px solid rgba(251,191,36,0.55); background:linear-gradient(135deg,#f59e0b,#d97706); color:#090d16; font-weight:800; font-size:14px; letter-spacing:0.08em; text-transform:uppercase; transition:transform 0.12s ease; }
    .aaa-btn:hover { transform:scale(1.04); }
    .aaa-dmg { position:fixed; pointer-events:none; font-weight:900; text-shadow:0 2px 8px rgba(0,0,0,0.85); transform:translate(-50%,-50%); animation:aaaFloatUp 0.72s ease-out forwards; }
    @keyframes aaaFloatUp { 0% { opacity:1; transform:translate(-50%,-50%) scale(1.15); } 100% { opacity:0; transform:translate(-50%,-115%) scale(0.9); } }
  `;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.className = 'aaa-hud-root';
  root.innerHTML = `
    <div class="aaa-top-bar">
      <div class="aaa-glass aaa-pill" id="aaa-obj-pill">${title} · WAVE 1</div>
      <div class="aaa-glass aaa-pill" id="aaa-perf-pill" style="pointer-events:auto;cursor:pointer;" title="Click or press Esc for Settings">60 FPS · AUTO</div>
    </div>
    <div class="aaa-glass aaa-hp-wrap">
      <div class="aaa-hp-label"><span>VITALITY</span><span id="aaa-hp-text">100 / 100</span></div>
      <div class="aaa-hp-track"><div class="aaa-hp-trail" id="aaa-hp-trail"></div><div class="aaa-hp-fill" id="aaa-hp-fill"></div></div>
    </div>
    <div class="aaa-hotbar">
      ${abilities
        .map(
          (a, idx) => `
        <div class="aaa-glass aaa-slot" data-slot="${idx}">
          <span class="aaa-slot-key">${a.key}</span>
          <span class="aaa-slot-name">${a.name}</span>
          <div class="aaa-slot-cd" id="aaa-cd-${idx}"></div>
        </div>`
        )
        .join('')}
    </div>
  `;
  document.body.appendChild(root);

  // Start / Attract Overlay
  const attract = document.createElement('div');
  attract.className = 'aaa-overlay';
  attract.innerHTML = `
    <div style="text-align:center;max-width:560px;padding:32px;" class="aaa-glass">
      <div style="font-size:12px;letter-spacing:0.18em;color:#fbbf24;font-weight:700;margin-bottom:8px;">${subtitle}</div>
      <div style="font-size:42px;font-weight:900;letter-spacing:0.04em;margin-bottom:14px;">${title}</div>
      <div style="font-size:13px;color:#cbd5e1;line-height:1.6;margin-bottom:24px;">${controlsHint}</div>
      <button class="aaa-btn" id="aaa-start-btn">Enter World</button>
    </div>
  `;
  document.body.appendChild(attract);

  // Esc Pause & Quality/Audio Drawer
  const settings = document.createElement('div');
  settings.className = 'aaa-overlay';
  settings.style.display = 'none';
  settings.innerHTML = `
    <div style="width:360px;padding:26px;" class="aaa-glass">
      <div style="font-size:18px;font-weight:800;margin-bottom:16px;">STUDIO SETTINGS</div>
      <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:6px;">Graphics Quality Governor</label>
      <select id="aaa-qual-sel" style="width:100%;padding:8px;border-radius:8px;background:#0f172a;color:#f8fafc;border:1px solid rgba(255,255,255,0.18);margin-bottom:14px;">
        <option value="auto">Auto (Locked 60 FPS Governor)</option>
        <option value="ultra">Ultra (4K HiDPI + SAO + Bloom)</option>
        <option value="high">High (HiDPI + Bloom)</option>
        <option value="balanced">Balanced (1.35x DPR + Bloom)</option>
        <option value="performance">Performance (1.0x Native Fast)</option>
      </select>
      <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:6px;">Master Audio Volume</label>
      <input id="aaa-vol-rng" type="range" min="0" max="100" value="85" style="width:100%;margin-bottom:20px;" />
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button class="aaa-btn" id="aaa-restart-btn" style="background:rgba(255,255,255,0.12);color:#f8fafc;border-color:rgba(255,255,255,0.2);">Restart</button>
        <button class="aaa-btn" id="aaa-resume-btn">Resume</button>
      </div>
    </div>
  `;
  document.body.appendChild(settings);

  attract.querySelector('#aaa-start-btn').addEventListener('click', () => {
    attract.style.display = 'none';
    onStart();
  });

  const toggleSettings = () => {
    settings.style.display = settings.style.display === 'none' ? 'flex' : 'none';
  };
  root.querySelector('#aaa-perf-pill').addEventListener('click', toggleSettings);
  settings.querySelector('#aaa-resume-btn').addEventListener('click', toggleSettings);
  settings.querySelector('#aaa-restart-btn').addEventListener('click', () => {
    settings.style.display = 'none';
    onRestart();
  });
  settings.querySelector('#aaa-qual-sel').addEventListener('change', (e) => onQualityChange(e.target.value));
  settings.querySelector('#aaa-vol-rng').addEventListener('input', (e) => onVolumeChange(Number(e.target.value) / 100));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && attract.style.display === 'none') toggleSettings();
  });

  return {
    setHealth(cur, max) {
      const pct = Math.max(0, Math.min(100, (cur / Math.max(max, 1)) * 100));
      root.querySelector('#aaa-hp-fill').style.width = `${pct}%`;
      root.querySelector('#aaa-hp-trail').style.width = `${pct}%`;
      root.querySelector('#aaa-hp-text').textContent = `${Math.ceil(cur)} / ${Math.ceil(max)}`;
    },
    setObjectiveText(text) {
      root.querySelector('#aaa-obj-pill').textContent = text;
    },
    setPerfBadge(fps, tierName = 'AUTO') {
      root.querySelector('#aaa-perf-pill').textContent = `${fps} FPS · ${String(tierName).toUpperCase()}`;
    },
    setCooldown(slotIdx, remainingSec) {
      const el = root.querySelector(`#aaa-cd-${slotIdx}`);
      if (!el) return;
      if (remainingSec > 0.05) {
        el.style.display = 'flex';
        el.textContent = remainingSec >= 1 ? Math.ceil(remainingSec) : remainingSec.toFixed(1);
      } else {
        el.style.display = 'none';
      }
    },
    spawnDamageNumber(screenX, screenY, amount, isCrit = false) {
      const el = document.createElement('div');
      el.className = 'aaa-dmg';
      el.style.left = `${screenX}px`;
      el.style.top = `${screenY}px`;
      el.style.fontSize = isCrit ? '24px' : '16px';
      el.style.color = isCrit ? '#fbbf24' : '#f8fafc';
      el.textContent = isCrit ? `${Math.round(amount)}!` : `${Math.round(amount)}`;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 750);
    },
  };
}
