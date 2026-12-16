/**
 * Season's Beatings — AAA Scene Director, Holiday Lighting Moods & Dynamic 2.5D Fighter Camera
 *
 * Wraps `createAAARenderPipeline` (WebGL2 ACESFilmic + PMREM IBL + PCFSoft shadows + SAO +
 * pre-bloom NaNSanitizerShader + selective UnrealBloomPass + AdaptiveQualityGovernor) and adds:
 *  - 5 rich Holiday Lighting Mood Presets (`aurora_twilight`, `golden_hour`, `high_fantasy_day`,
 *    `rose_sunset`, `storm_noir`) with instant `setMood(name)` and `cycleMood()` (`T` key)
 *  - Dedicated 3-point Fighter Kicker / Rim / Front Key lighting aimed at the `Z = 0` fighting plane
 *  - Spring-damped dynamic multi-fighter 2.5D camera (40 deg FOV, dead-zone, 11.2m-22.8m Z clamp)
 *  - Dramatic Smash-style Kill-Zoom punch + crimson vignette flash + trauma-squared screen shake
 *  - Full support for all 5 canonical Stage 2 <-> Stage 5 `LOOKDEV_CAMERA_PRESETS` plus `'gameplay'`
 */

import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createAAARenderPipeline, MOOD_PRESETS } from './aaa_render_kernel.js';
import { LOOKDEV_CAMERA_PRESETS, STAGES } from '../core/contracts.js';

// ---------------------------------------------------------------------------
// 5 Canonical Holiday Lighting Mood Presets
// ---------------------------------------------------------------------------
export const HOLIDAY_MOOD_PRESETS = {
  aurora_twilight: {
    // North Pole Rooftop Workshop default — luminous polar sapphire twilight, warm workshop key, icy rim
    skyZenith: '#0d1a3a',
    skyHorizon: '#355686',
    groundBounce: '#2a3958',
    sunColor: '#e4f0ff',
    sunIntensity: 3.35,
    sunElevationDeg: 38,
    sunAzimuthDeg: 132,
    fogColor: '#213659',
    fogDensity: 0.0048,
    exposure: 1.12,
    envIntensity: 1.16,
    bloomStrength: 0.36,
    vignetteBase: 0.24,
    fighterKeyColor: '#ffe0b3',
    fighterKeyIntensity: 2.2,
    fighterRimColor: '#7dd3fc',
    fighterRimIntensity: 2.8,
    fighterFillColor: '#c4b5fd',
    fighterFillIntensity: 0.95,
  },
  golden_hour: {
    // Emerald Pot-o'-Gold Cliffs default — sunlit warm golden canyon sunset + emerald bounce
    skyZenith: '#26538f',
    skyHorizon: '#f5a536',
    groundBounce: '#425e3b',
    sunColor: '#ffda99',
    sunIntensity: 4.35,
    sunElevationDeg: 23,
    sunAzimuthDeg: 118,
    fogColor: '#e4a64d',
    fogDensity: 0.0044,
    exposure: 1.04,
    envIntensity: 1.08,
    bloomStrength: 0.30,
    vignetteBase: 0.22,
    fighterKeyColor: '#fff2d6',
    fighterKeyIntensity: 1.85,
    fighterRimColor: '#7dd3fc',
    fighterRimIntensity: 2.5,
    fighterFillColor: '#6ee7b7',
    fighterFillIntensity: 0.72,
  },
  high_fantasy_day: {
    // Cottontail Floating Orchard default — bright crisp spring azure daylight
    skyZenith: '#185cc4',
    skyHorizon: '#a8dffc',
    groundBounce: '#426b44',
    sunColor: '#fff7e6',
    sunIntensity: 4.15,
    sunElevationDeg: 48,
    sunAzimuthDeg: 130,
    fogColor: '#9bcbee',
    fogDensity: 0.0034,
    exposure: 1.0,
    envIntensity: 1.06,
    bloomStrength: 0.26,
    vignetteBase: 0.20,
    fighterKeyColor: '#fff9ed',
    fighterKeyIntensity: 1.65,
    fighterRimColor: '#93c5fd',
    fighterRimIntensity: 2.4,
    fighterFillColor: '#86efac',
    fighterFillIntensity: 0.68,
  },
  rose_sunset: {
    // Valentine Cloud Sanctuary default — luminous rose-gold & magenta golden-hour sky
    skyZenith: '#3f225e',
    skyHorizon: '#ff9eb9',
    groundBounce: '#70385b',
    sunColor: '#ffd6bc',
    sunIntensity: 3.9,
    sunElevationDeg: 22,
    sunAzimuthDeg: 124,
    fogColor: '#dc8da9',
    fogDensity: 0.0044,
    exposure: 1.06,
    envIntensity: 1.12,
    bloomStrength: 0.34,
    vignetteBase: 0.22,
    fighterKeyColor: '#ffe9db',
    fighterKeyIntensity: 1.85,
    fighterRimColor: '#e9d5ff',
    fighterRimIntensity: 2.65,
    fighterFillColor: '#fda4af',
    fighterFillIntensity: 0.85,
  },
  storm_noir: {
    // Dramatic competitive night arena — crisp electric rim separation over indigo storm sky
    skyZenith: '#0a1226',
    skyHorizon: '#2a415e',
    groundBounce: '#1a2a3f',
    sunColor: '#abd2ff',
    sunIntensity: 2.95,
    sunElevationDeg: 35,
    sunAzimuthDeg: 205,
    fogColor: '#1a2a40',
    fogDensity: 0.0062,
    exposure: 1.15,
    envIntensity: 1.10,
    bloomStrength: 0.38,
    vignetteBase: 0.28,
    fighterKeyColor: '#ffe0b5',
    fighterKeyIntensity: 2.25,
    fighterRimColor: '#38bdf8',
    fighterRimIntensity: 3.15,
    fighterFillColor: '#818cf8',
    fighterFillIntensity: 0.95,
  },
};

export const MOOD_ORDER = [
  'aurora_twilight',
  'golden_hour',
  'high_fantasy_day',
  'rose_sunset',
  'storm_noir',
];

// Register our 5 Holiday presets into the AAA kernel's MOOD_PRESETS table so
// createAAARenderPipeline and pipeline.applyMood() rebuild the HDR sky dome + PMREM IBL natively.
for (const [moodKey, preset] of Object.entries(HOLIDAY_MOOD_PRESETS)) {
  MOOD_PRESETS[moodKey] = {
    skyZenith: preset.skyZenith,
    skyHorizon: preset.skyHorizon,
    groundBounce: preset.groundBounce,
    sunColor: preset.sunColor,
    sunIntensity: preset.sunIntensity,
    sunElevationDeg: preset.sunElevationDeg,
    sunAzimuthDeg: preset.sunAzimuthDeg,
    fogColor: preset.fogColor,
    fogDensity: preset.fogDensity,
    exposure: preset.exposure,
  };
}

// ---------------------------------------------------------------------------
// NaN-Safe Crimson Kill-Zoom Vignette Finish Pass (Zero-Cost Passthrough at Rest)
// ---------------------------------------------------------------------------
const KillZoomVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uKillFlash: { value: 0.0 },
    uCrimson: { value: new THREE.Color('#e11d48') },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uKillFlash;
    uniform vec3 uCrimson;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float k = clamp(uKillFlash, 0.0, 1.0);
      if (k <= 0.0005) {
        gl_FragColor = base;
        return;
      }

      vec2 d = (vUv - 0.5) * vec2(1.15, 1.0);
      float dist = length(d);
      float edgeMask = smoothstep(0.28, 0.78, dist);
      float coreBoost = 1.0 + k * 0.12 * (1.0 - edgeMask);

      vec3 col = base.rgb * coreBoost;
      // Dramatic Smash-style crimson vignette border + slight dark contrast edge
      col = mix(col, col * vec3(0.45, 0.14, 0.22) + uCrimson * 0.42, edgeMask * k * 0.78);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), base.a);
    }
  `,
};

// ---------------------------------------------------------------------------
// Unconditionally Stable Analytical Critically-Damped Spring Helper
// ---------------------------------------------------------------------------
function makeSpring(initial, omega) {
  return { value: initial, velocity: 0.0, omega };
}

function stepSpring(spring, target, dt) {
  const w = spring.omega;
  const x = spring.value - target;
  const exp = Math.exp(-w * dt);
  const nextX = (x + (spring.velocity + w * x) * dt) * exp;
  spring.velocity = (spring.velocity - w * (spring.velocity + w * x) * dt) * exp;
  spring.value = target + nextX;
  return spring.value;
}

function snapSpring(spring, value) {
  spring.value = value;
  spring.velocity = 0.0;
}

// Smooth multi-harmonic Perlin-style 1D shake wave (deterministic, zero allocation)
function smoothNoise1D(t, seedOffset) {
  const a = t * 1.0 + seedOffset;
  return (
    Math.sin(a * 1.73) * 0.52 +
    Math.sin(a * 3.19 + 1.4) * 0.31 +
    Math.cos(a * 5.87 + 2.7) * 0.17
  );
}

// ---------------------------------------------------------------------------
// Main Scene Director Factory
// ---------------------------------------------------------------------------
export function createSceneDirector(containerOrOptions = document.body) {
  const isOpts =
    containerOrOptions &&
    typeof containerOrOptions === 'object' &&
    !(containerOrOptions instanceof HTMLElement);
  const container = isOpts
    ? containerOrOptions.container || document.body
    : containerOrOptions || document.body;
  const initialMood =
    (isOpts && containerOrOptions.mood && HOLIDAY_MOOD_PRESETS[containerOrOptions.mood]
      ? containerOrOptions.mood
      : 'aurora_twilight');

  // 1. Initialize AAA Render Pipeline with tight 15m arena shadow frustum for crisp character shadows
  // (Baked _ao PBR stacks + Pixar contact shadows eliminate SAOPass quad-outline artifacts on VFX planes!)
  const pipeline = createAAARenderPipeline({
    container,
    mood: initialMood,
    shadowAreaRadius: 15,
    enableSAO: false,
  });

  const { renderer, scene, camera, composer, sunLight, bloomPass, finishPass } = pipeline;

  // Configure 2.5D Platform Fighter Camera (40 deg FOV)
  camera.fov = 40;
  camera.near = 0.2;
  camera.far = 520;
  camera.position.set(0, 3.1, 16.2);
  camera.lookAt(0, 2.1, 0);
  camera.updateProjectionMatrix();

  // Tighten sun shadow calibration for crisp feet-to-deck grounding with zero shadow acne
  sunLight.target.position.set(0, 1.4, 0);
  scene.add(sunLight.target);
  sunLight.shadow.bias = -0.00025;
  sunLight.shadow.normalBias = 0.018;
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 220;
  sunLight.shadow.camera.updateProjectionMatrix();

  // 2. Dedicated 3-Point Fighter Hero Lighting Rig aimed cleanly at the Z = 0 combat plane
  const fighterTarget = new THREE.Object3D();
  fighterTarget.position.set(0, 1.4, 0);
  scene.add(fighterTarget);

  const fighterKeyLight = new THREE.DirectionalLight('#ffe0b3', 2.2);
  fighterKeyLight.position.set(5.5, 7.5, 14.0);
  fighterKeyLight.target = fighterTarget;
  fighterKeyLight.castShadow = false;
  scene.add(fighterKeyLight);

  // Back-top Kicker / Rim Light carves luminous silhouettes against both twilight & bright daytime skies
  const fighterRimLight = new THREE.DirectionalLight('#7dd3fc', 2.8);
  fighterRimLight.position.set(-8.5, 9.5, -13.5);
  fighterRimLight.target = fighterTarget;
  fighterRimLight.castShadow = false;
  scene.add(fighterRimLight);

  // Opposite-side soft fill preserves colorful saturation in shaded character folds
  const fighterFillLight = new THREE.DirectionalLight('#c4b5fd', 0.95);
  fighterFillLight.position.set(-9.5, 3.2, 8.5);
  fighterFillLight.target = fighterTarget;
  fighterFillLight.castShadow = false;
  scene.add(fighterFillLight);

  // 3. Append NaN-Safe Crimson Kill-Zoom Vignette Pass to EffectComposer
  const killVignettePass = new ShaderPass(KillZoomVignetteShader);
  composer.addPass(killVignettePass);

  // 4. Mood State & Controller
  let currentMood = initialMood;
  let baseVignette = HOLIDAY_MOOD_PRESETS[initialMood].vignetteBase;

  function setMood(moodName) {
    const resolved = HOLIDAY_MOOD_PRESETS[moodName] ? moodName : 'aurora_twilight';
    const preset = HOLIDAY_MOOD_PRESETS[resolved];
    currentMood = resolved;

    pipeline.applyMood(resolved);
    scene.environmentIntensity = preset.envIntensity;

    // Re-center sun light orbit around arena center (0, 1.4, 0) for consistent shadow coverage
    sunLight.position.y += 1.4;
    sunLight.target.position.set(0, 1.4, 0);
    sunLight.target.updateMatrixWorld();

    // Update dedicated Fighter Key / Rim / Fill Rig
    fighterKeyLight.color.set(preset.fighterKeyColor);
    fighterKeyLight.intensity = preset.fighterKeyIntensity;
    fighterRimLight.color.set(preset.fighterRimColor);
    fighterRimLight.intensity = preset.fighterRimIntensity;
    fighterFillLight.color.set(preset.fighterFillColor);
    fighterFillLight.intensity = preset.fighterFillIntensity;

    // Keep selective HDR bloom crisp (threshold locked at 1.15)
    bloomPass.threshold = 1.15;
    bloomPass.strength = preset.bloomStrength;
    baseVignette = preset.vignetteBase;
    finishPass.uniforms.uVignette.value = baseVignette;

    return currentMood;
  }

  function cycleMood() {
    const idx = MOOD_ORDER.indexOf(currentMood);
    const nextMood = MOOD_ORDER[(idx + 1) % MOOD_ORDER.length];
    return setMood(nextMood);
  }

  function getCurrentMood() {
    return currentMood;
  }

  // Apply initial holiday mood rig right away
  setMood(initialMood);

  // 5. Dynamic Multi-Fighter 2.5D Platform-Fighter Camera State (Heroic Arcade Cartoon Scale ~24%-28% screen height!)
  const CAM_MIN_Z = 10.6;
  const CAM_MAX_Z = 19.5;
  const CAM_DEFAULT_FOV = 37.5;
  const DEADZONE_X = 0.85;
  const DEADZONE_Y = 0.50;

  const springX = makeSpring(0.0, 7.6);
  const springY = makeSpring(1.90, 7.2);
  const springZ = makeSpring(12.2, 5.8);
  const springFov = makeSpring(CAM_DEFAULT_FOV, 9.0);

  let deadCenterX = 0.0;
  let deadCenterY = 2.1;
  let lookDevPreset = null;
  let lookDevPos = new THREE.Vector3(0, 3.1, 16.2);
  let lookDevLook = new THREE.Vector3(0, 2.1, 0);

  // Screen Shake (Trauma-Squared Perlin-style)
  let trauma = 0.0;
  let shakeClock = 0.0;

  // Kill-Zoom Punch State
  const killZoom = {
    active: false,
    elapsed: 0.0,
    duration: 0.55,
    focus: new THREE.Vector3(0, 1.8, 0),
  };

  function addTrauma(amount = 0.3) {
    if (!Number.isFinite(amount)) return;
    trauma = Math.min(1.0, Math.max(0.0, trauma + amount));
  }

  function triggerKillZoom(worldPos, durationSec = 0.55) {
    if (worldPos && typeof worldPos === 'object') {
      const fx = Number.isFinite(worldPos.x) ? worldPos.x : 0;
      const fy = Number.isFinite(worldPos.y) ? worldPos.y : 1.5;
      const fz = Number.isFinite(worldPos.z) ? worldPos.z : 0;
      killZoom.focus.set(
        THREE.MathUtils.clamp(fx, -10.5, 10.5),
        THREE.MathUtils.clamp(fy, -1.5, 8.5),
        THREE.MathUtils.clamp(fz, -2.0, 2.0)
      );
    } else {
      killZoom.focus.set(springX.value, springY.value, 0);
    }
    killZoom.duration = Math.max(0.22, Number.isFinite(durationSec) ? durationSec : 0.55);
    killZoom.elapsed = 0.0;
    killZoom.active = true;
    addTrauma(0.55);
  }

  function setLookDevCamera(presetId, focusPos = null) {
    if (!presetId || presetId === 'gameplay') {
      lookDevPreset = null;
      return { preset: 'gameplay', stageId: null };
    }

    const preset = LOOKDEV_CAMERA_PRESETS[presetId];
    if (!preset) {
      return null;
    }

    lookDevPreset = presetId;
    killZoom.active = false;
    killVignettePass.uniforms.uKillFlash.value = 0.0;
    finishPass.uniforms.uVignette.value = baseVignette;
    trauma = 0.0;

    let offX = 0;
    let offY = 0;
    let offZ = 0;
    if (
      focusPos &&
      typeof focusPos === 'object' &&
      (presetId === 'character_hero' || presetId === 'character_action_roster')
    ) {
      offX = Number.isFinite(focusPos.x) ? focusPos.x : 0;
      offY = Number.isFinite(focusPos.y) ? focusPos.y : 0;
      offZ = Number.isFinite(focusPos.z) ? focusPos.z : 0;
    }

    lookDevPos.set(preset.pos.x + offX, preset.pos.y + offY, preset.pos.z + offZ);
    lookDevLook.set(preset.look.x + offX, preset.look.y + offY, preset.look.z + offZ);

    camera.fov = preset.fov;
    camera.position.copy(lookDevPos);
    camera.lookAt(lookDevLook);
    camera.updateProjectionMatrix();

    // Sync springs cleanly so releasing back to 'gameplay' blends smoothly without jumps
    snapSpring(springX, lookDevLook.x);
    snapSpring(springY, lookDevLook.y);
    snapSpring(springZ, THREE.MathUtils.clamp(lookDevPos.z, CAM_MIN_Z, CAM_MAX_Z));
    snapSpring(springFov, preset.fov);
    deadCenterX = lookDevLook.x;
    deadCenterY = lookDevLook.y;

    return {
      preset: presetId,
      stageId: preset.stageId,
      fov: preset.fov,
      pos: { x: lookDevPos.x, y: lookDevPos.y, z: lookDevPos.z },
      look: { x: lookDevLook.x, y: lookDevLook.y, z: lookDevLook.z },
    };
  }

  function extractActiveFighters(fightersOrState) {
    const rawList = Array.isArray(fightersOrState)
      ? fightersOrState
      : Array.isArray(fightersOrState?.fighters)
        ? fightersOrState.fighters
        : [];
    const active = [];
    for (let i = 0; i < rawList.length; i++) {
      const f = rawList[i];
      if (!f) continue;
      if (f.alive === false || f.isKO === true || f.eliminated === true) continue;
      if (typeof f.stocks === 'number' && f.stocks <= 0) continue;
      const fx = Number.isFinite(f.x) ? f.x : Number.isFinite(f.pos?.x) ? f.pos.x : null;
      const fy = Number.isFinite(f.y) ? f.y : Number.isFinite(f.pos?.y) ? f.pos.y : null;
      if (fx === null || fy === null) continue;
      active.push({ x: fx, y: fy, height: Number.isFinite(f.height) ? f.height : 1.8 });
    }
    return active;
  }

  function updateCamera(fightersOrState = [], dt = 0.0166, stageIdOrObj = null) {
    const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.0166, 0.0005), 0.05);
    shakeClock += safeDt;

    // Look-Dev camera lock: crisp deterministic framing for Plates 1-5 captures
    if (lookDevPreset) {
      camera.position.copy(lookDevPos);
      camera.lookAt(lookDevLook);
      killVignettePass.uniforms.uKillFlash.value = 0.0;
      finishPass.uniforms.uVignette.value = baseVignette;
      return;
    }

    // 1. Evaluate Kill-Zoom envelope
    let killFactor = 0.0;
    if (killZoom.active) {
      killZoom.elapsed += safeDt;
      const u = killZoom.elapsed / killZoom.duration;
      if (u >= 1.0) {
        killZoom.active = false;
        killFactor = 0.0;
      } else if (u < 0.16) {
        const t = u / 0.16;
        killFactor = 1.0 - (1.0 - t) * (1.0 - t); // rapid impact snap-in
      } else if (u < 0.56) {
        killFactor = 1.0; // dramatic Smash hold
      } else {
        const t = (u - 0.56) / 0.44;
        killFactor = (1.0 - t) * (1.0 - t); // smooth recovery
      }
    }

    killVignettePass.uniforms.uKillFlash.value = killFactor;
    finishPass.uniforms.uVignette.value = baseVignette + killFactor * 0.34;

    // 2. Compute multi-fighter framing box
    const stageRef =
      typeof stageIdOrObj === 'string'
        ? STAGES[stageIdOrObj]
        : stageIdOrObj && stageIdOrObj.mainDeck
          ? stageIdOrObj
          : fightersOrState && typeof fightersOrState.stageId === 'string'
            ? STAGES[fightersOrState.stageId]
            : null;
    const deckHalfW = stageRef ? Math.max(Math.abs(stageRef.mainDeck.minX), Math.abs(stageRef.mainDeck.maxX)) : 7.8;

    const active = extractActiveFighters(fightersOrState);
    let desiredX = 0.0;
    let desiredY = 2.15;
    let desiredZ = 16.0;
    let desiredFov = CAM_DEFAULT_FOV;

    if (active.length > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;

      for (let i = 0; i < active.length; i++) {
        const f = active[i];
        // Softly clamp extreme blast-zone positions so off-stage KOs don't yank camera into emptiness
        const cx = THREE.MathUtils.clamp(f.x, -(deckHalfW + 5.2), deckHalfW + 5.2);
        const cy = THREE.MathUtils.clamp(f.y, -4.0, 9.8);
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy + f.height > maxY) maxY = cy + f.height;
      }

      const rawMidX = (minX + maxX) * 0.5;
      const rawMidY = (minY + maxY) * 0.5 + 0.15;

      // Central dead-zone prevents camera micro-jitter during neutral footsies
      const dx = rawMidX - deadCenterX;
      if (Math.abs(dx) > DEADZONE_X) {
        deadCenterX = rawMidX - Math.sign(dx) * DEADZONE_X;
      }
      const dy = rawMidY - deadCenterY;
      if (Math.abs(dy) > DEADZONE_Y) {
        deadCenterY = rawMidY - Math.sign(dy) * DEADZONE_Y;
      }

      // Gently recenter dead-zone bias AND cap desiredY so main deck (y=0) NEVER hides behind bottom HUD cards!
      const aspect = Math.max(camera.aspect || 16 / 9, 0.42);
      const isPortrait = aspect < 0.85;
      const isNarrow = aspect < 1.35;
      desiredFov = isPortrait ? 45.0 : CAM_DEFAULT_FOV;
      desiredX = THREE.MathUtils.clamp(deadCenterX * (isPortrait ? 0.45 : isNarrow ? 0.65 : 0.82), isPortrait ? -2.4 : -5.6, isPortrait ? 2.4 : 5.6);
      desiredY = THREE.MathUtils.clamp(deadCenterY * 0.52 + 0.95, 1.48, 3.25);

      const minSpanX = isPortrait ? deckHalfW * 2.15 : isNarrow ? deckHalfW * 1.68 : deckHalfW * 1.18;
      const spanX = Math.max(minSpanX, Math.max(0.0, maxX - minX) + 4.8);
      const spanY = Math.max(2.0, maxY - Math.min(minY, -0.35)) + 3.4;

      const halfTanV = Math.tan(THREE.MathUtils.degToRad(desiredFov * 0.5));
      const halfTanH = halfTanV * aspect;

      const zForWidth = (spanX * 0.5) / halfTanH;
      const zForHeight = (spanY * 0.5) / halfTanV;
      const dynamicMaxZ = isPortrait ? 52.0 : isNarrow ? 27.5 : CAM_MAX_Z;
      // Hold fighters at heroic Smash scale on desktop while keeping the entire stage deck & platforms crisp on square & mobile!
      desiredZ = THREE.MathUtils.clamp(Math.max(zForWidth, zForHeight) * 1.04, CAM_MIN_Z, dynamicMaxZ);
    }

    // 3. Blend Kill-Zoom punch into camera target
    if (killFactor > 0.001) {
      desiredX = THREE.MathUtils.lerp(desiredX, killZoom.focus.x, killFactor * 0.68);
      desiredY = THREE.MathUtils.lerp(desiredY, killZoom.focus.y + 0.45, killFactor * 0.68);
      desiredZ = THREE.MathUtils.lerp(desiredZ, Math.max(8.4, desiredZ - 4.4), killFactor);
      desiredFov = THREE.MathUtils.lerp(CAM_DEFAULT_FOV, CAM_DEFAULT_FOV - 5.2, killFactor);
    }

    // 4. Critically-damped spring integration
    const curX = stepSpring(springX, desiredX, safeDt);
    const curY = stepSpring(springY, desiredY, safeDt);
    const curZ = stepSpring(springZ, desiredZ, safeDt);
    const curFov = stepSpring(springFov, desiredFov, safeDt);

    if (Math.abs(camera.fov - curFov) > 0.01) {
      camera.fov = curFov;
      camera.updateProjectionMatrix();
    }

    // 5. Trauma-squared smooth Perlin-style screen shake
    trauma = Math.max(0.0, trauma - safeDt * 1.85);
    const shakeMag = trauma * trauma;
    const tNoise = shakeClock * 26.0;
    const shakeX = shakeMag > 0.0001 ? smoothNoise1D(tNoise, 1.3) * 0.52 * shakeMag : 0.0;
    const shakeY = shakeMag > 0.0001 ? smoothNoise1D(tNoise, 7.9) * 0.42 * shakeMag : 0.0;
    const shakeRoll = shakeMag > 0.0001 ? smoothNoise1D(tNoise, 19.4) * 0.022 * shakeMag : 0.0;

    // Slight elevated 2.5D vantage (+0.95m camera height over look target) reveals tactile deck surface depth
    camera.position.set(curX + shakeX, curY + 0.95 + shakeY, curZ);
    camera.lookAt(curX + shakeX * 0.4, curY + shakeY * 0.4, 0.0);
    if (shakeRoll !== 0.0) {
      camera.rotation.z += shakeRoll;
    }
  }

  function renderFrame(elapsedSec = 0, rawDtSec = 0.0166) {
    pipeline.renderFrame(elapsedSec, rawDtSec);
  }

  return {
    pipeline,
    renderer,
    scene,
    camera,
    setMood,
    cycleMood,
    getCurrentMood,
    updateCamera,
    setLookDevCamera,
    triggerKillZoom,
    addTrauma,
    renderFrame,
    setQualityTier: pipeline.setQualityTier,
    getQualityTier: pipeline.getQualityTier,
    getPerfSnapshot: pipeline.getPerfSnapshot,
  };
}
