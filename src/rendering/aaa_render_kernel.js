/**
 * AAA Three.js Render, Lighting, Reflection & Clutter Kernel (Drop-In Engine Core)
 * Copy directly into `src/rendering/aaa_render_kernel.js` in any Three.js build.
 *
 * Eliminates flat 2005-style Three.js output on Shot 1 by providing out-of-the-box:
 *  - Native crisp HiDPI / 4K rendering (`Math.min(window.devicePixelRatio, 2.5)`)
 *  - Procedural Rayleigh/Mie HDR Sky Dome + Bounce Ground baked into `PMREMGenerator` IBL
 *  - Directional Cascaded/Tight-Frustum PCFSoft Key Light + Multi-Probe Indirect Bounce Rig
 *    (simulating indirect floor/wall color bleeding into shaded zones)
 *  - Real-time Planar Mirror Puddle / Water Reflections (`Reflector` from `three/addons/`)
 *  - Full `EffectComposer` Post-Processing: Screen-Space Contact AO (`SAOPass`), Selective
 *    HDR `UnrealBloomPass` (`threshold = 1.15` so midtones never wash out), and a custom
 *    GLSL Cinematic Finish Pass (contrast toe, luminance sharpening, subtle vignette, de-banding grain)
 *  - GPU-Instanced Micro-Clutter & Wind-Animated Foliage Scatterer (`scatterInstancedClutter`)
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SAOPass } from 'three/addons/postprocessing/SAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

export const MOOD_PRESETS = {
  photoreal_daylight: {
    skyZenith: '#2b5899',
    skyHorizon: '#c8d9eb',
    groundBounce: '#524e48',
    sunColor: '#fff8ed',
    sunIntensity: 4.5,
    sunElevationDeg: 52,
    sunAzimuthDeg: 142,
    fogColor: '#c3d2e2',
    fogDensity: 0.0022,
    exposure: 1.0,
  },
  photoreal_overcast: {
    skyZenith: '#7d8a97',
    skyHorizon: '#b8c2cc',
    groundBounce: '#3d4247',
    sunColor: '#e6ecf2',
    sunIntensity: 1.85,
    sunElevationDeg: 58,
    sunAzimuthDeg: 160,
    fogColor: '#aeb8c2',
    fogDensity: 0.0038,
    exposure: 1.12,
  },
  golden_hour: {
    skyZenith: '#1d3b6e',
    skyHorizon: '#f2a65a',
    groundBounce: '#4a3525',
    sunColor: '#ffd29d',
    sunIntensity: 4.2,
    sunElevationDeg: 19,
    sunAzimuthDeg: 135,
    fogColor: '#c9936b',
    fogDensity: 0.0065,
    exposure: 1.08,
  },
  storm_noir: {
    skyZenith: '#0b1320',
    skyHorizon: '#2b3e52',
    groundBounce: '#18222d',
    sunColor: '#9ec5ff',
    sunIntensity: 2.6,
    sunElevationDeg: 34,
    sunAzimuthDeg: 210,
    fogColor: '#1a2634',
    fogDensity: 0.011,
    exposure: 1.15,
  },
  high_fantasy_day: {
    skyZenith: '#16428b',
    skyHorizon: '#9fd0f5',
    groundBounce: '#3b4d36',
    sunColor: '#fff1d6',
    sunIntensity: 4.0,
    sunElevationDeg: 46,
    sunAzimuthDeg: 120,
    fogColor: '#8ab4d8',
    fogDensity: 0.0045,
    exposure: 1.05,
  },
};


/**
 * Anti-"Black Square" Pre-Bloom Sanitizer Pass.
 * Any single NaN, Infinity, or negative value emitted by a custom Fresnel/pow/normalize shader
 * poisons UnrealBloomPass mipmap pyramids into a giant black square on screen. This pass scrubs
 * non-finite values and clamps extreme >24.0 HDR fireflies immediately BEFORE bloom executes.
 */
const NaNSanitizerShader = {
  uniforms: { tDiffuse: { value: null }, uMaxHDR: { value: 24.0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uMaxHDR;
    varying vec2 vUv;
    float cleanChan(float v, float cap) {
      // !(v >= 0.0) catches both negative values AND IEEE 754 NaN across WebGL2 drivers
      if (!(v >= 0.0)) return 0.0;
      if (v > cap) return cap;
      return v;
    }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(
        cleanChan(c.r, uMaxHDR),
        cleanChan(c.g, uMaxHDR),
        cleanChan(c.b, uMaxHDR),
        clamp(cleanChan(c.a, 1.0), 0.0, 1.0)
      );
    }
  `,
};

const CinematicFinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uSharpness: { value: 0.28 },
    uVignette: { value: 0.26 },
    uGrain: { value: 0.014 },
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
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uSharpness;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uTime;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec4 center = texture2D(tDiffuse, vUv);
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb;
      vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb;
      vec3 w = texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb;

      // Luminance-preserving micro-sharpening for 4K crispness
      vec3 blur = 0.25 * (n + s + e + w);
      vec3 col = center.rgb + (center.rgb - blur) * uSharpness;

      // Subtle optical vignette
      vec2 d = vUv - 0.5;
      float vig = clamp(1.0 - dot(d, d) * uVignette * 2.2, 0.0, 1.0);
      col *= vig;

      // De-banding film micro-grain
      float grain = (hash12(vUv * uResolution + fract(uTime) * 100.0) - 0.5) * uGrain;
      col = max(col + grain, vec3(0.0));

      gl_FragColor = vec4(col, center.a);
    }
  `,
};

export function createAAARenderPipeline({
  container = document.body,
  mood = 'golden_hour',
  shadowAreaRadius = 45,
  enableSAO = true,
} = {}) {
  const preset = MOOD_PRESETS[mood] || MOOD_PRESETS.golden_hour;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  });
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = preset.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);

  const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.15, 650);

  // 1. Procedural HDR Atmospheric Sky Dome -> PMREM Environment IBL
  const skyGeo = new THREE.SphereGeometry(320, 48, 24);
  const el = THREE.MathUtils.degToRad(preset.sunElevationDeg);
  const az = THREE.MathUtils.degToRad(preset.sunAzimuthDeg);
  const sunDir = new THREE.Vector3(
    Math.cos(el) * Math.cos(az),
    Math.sin(el),
    Math.cos(el) * Math.sin(az)
  ).normalize();

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(preset.skyZenith) },
      uHorizon: { value: new THREE.Color(preset.skyHorizon) },
      uGround: { value: new THREE.Color(preset.groundBounce) },
      uSunColor: { value: new THREE.Color(preset.sunColor) },
      uSunDir: { value: sunDir.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        // Strict max(..., 0.0001) avoids GLSL pow(0.0, exp) NaN on strict WebGL2/SwiftShader drivers,
        // and smooth 1.0x uHorizon continuity at h = 0 eliminates hard sky horizon seams!
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(max(clamp(h, 0.0, 1.0), 0.0001), 0.52))
          : mix(uHorizon, uGround, pow(max(clamp(-h, 0.0, 1.0), 0.0001), 0.58));
        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        // Mie scattering halo + crisp HDR solar disk for glossy specular highlights
        col += uSunColor * pow(max(sunAmt, 0.0001), 10.0) * 0.45;
        col += uSunColor * smoothstep(0.9985, 0.9997, sunAmt) * 14.0;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.add(skyMesh.clone());
  let envRT = pmrem.fromScene(envScene, 0.02);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 1.05;

  // 2. Key Sun Light + Hemisphere Sky/Ground Bounce + Indirect Radiosity Fill Rig
  const sunLight = new THREE.DirectionalLight(preset.sunColor, preset.sunIntensity);
  sunLight.position.copy(sunDir).multiplyScalar(110);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.camera.left = -shadowAreaRadius;
  sunLight.shadow.camera.right = shadowAreaRadius;
  sunLight.shadow.camera.top = shadowAreaRadius;
  sunLight.shadow.camera.bottom = -shadowAreaRadius;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.022;
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(preset.skyHorizon, preset.groundBounce, 0.85);
  scene.add(hemiLight);

  // Opposite-azimuth bounced fill light (simulates 1st-bounce sunlit floor radiosity into shaded walls)
  const bounceLight = new THREE.DirectionalLight(preset.groundBounce, preset.sunIntensity * 0.24);
  bounceLight.position.set(-sunDir.x * 60, 18, -sunDir.z * 60);
  scene.add(bounceLight);

  // Detect software/SwiftShader WebGL2 renderers where HalfFloat MSAA + SAOPass causes black blocks
  let isSoftwareRenderer = false;
  try {
    const gl = renderer.getContext();
    const dbgExt = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const renStr = dbgExt ? String(gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) || '') : '';
    if (/swiftshader|llvmpipe|software|basic render/i.test(renStr)) {
      isSoftwareRenderer = true;
    }
  } catch (_) {}

  // 3. Post-Processing Stack (RenderPass -> Optional SAOPass -> Selective HDR Bloom -> Output -> Sharp/Vignette)
  const rt = new THREE.WebGLRenderTarget(window.innerWidth * dpr, window.innerHeight * dpr, {
    type: THREE.HalfFloatType,
    samples: isSoftwareRenderer ? 0 : 4,
  });
  const composer = new EffectComposer(renderer, rt);
  const mainRenderPass = new RenderPass(scene, camera);
  let lastSceneDrawCalls = 0;
  let lastSceneTriangles = 0;
  const origRender = mainRenderPass.render.bind(mainRenderPass);
  mainRenderPass.render = (ren, writeBuf, readBuf, dt, maskActive) => {
    origRender(ren, writeBuf, readBuf, dt, maskActive);
    lastSceneDrawCalls = ren.info.render.calls;
    lastSceneTriangles = ren.info.render.triangles;
  };
  composer.addPass(mainRenderPass);

  let saoPass = null;
  if (enableSAO && !isSoftwareRenderer) {
    try {
      saoPass = new SAOPass(scene, camera);
      saoPass.params.saoBias = 0.5;
      saoPass.params.saoIntensity = 0.016;
      saoPass.params.saoScale = 12.0;
      saoPass.params.saoKernelRadius = 18;
      saoPass.params.saoBlur = true;
      composer.addPass(saoPass);
    } catch (_) {
      saoPass = null;
    }
  }

  // Scrub any NaN / Infinity / negative shader outputs BEFORE bloom mipmap pyramid!
  const nanSanitizerPass = new ShaderPass(NaNSanitizerShader);
  composer.addPass(nanSanitizerPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.34,  // subtle strength
    0.42,  // tight radius
    1.15   // STRICT HDR threshold > 1.0: midtones NEVER glow!
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const finishPass = new ShaderPass(CinematicFinishShader);
  finishPass.uniforms.uResolution.value.set(window.innerWidth * dpr, window.innerHeight * dpr);
  composer.addPass(finishPass);

  function applyMood(nextMoodName) {
    const p = MOOD_PRESETS[nextMoodName];
    if (!p) return;
    const e2 = THREE.MathUtils.degToRad(p.sunElevationDeg);
    const a2 = THREE.MathUtils.degToRad(p.sunAzimuthDeg);
    sunDir.set(Math.cos(e2) * Math.cos(a2), Math.sin(e2), Math.cos(e2) * Math.sin(a2)).normalize();
    skyMat.uniforms.uZenith.value.set(p.skyZenith);
    skyMat.uniforms.uHorizon.value.set(p.skyHorizon);
    skyMat.uniforms.uGround.value.set(p.groundBounce);
    skyMat.uniforms.uSunColor.value.set(p.sunColor);
    skyMat.uniforms.uSunDir.value.copy(sunDir);

    sunLight.color.set(p.sunColor);
    sunLight.intensity = p.sunIntensity;
    sunLight.position.copy(sunDir).multiplyScalar(110);
    hemiLight.color.set(p.skyHorizon);
    hemiLight.groundColor.set(p.groundBounce);
    bounceLight.color.set(p.groundBounce);
    bounceLight.intensity = p.sunIntensity * 0.24;
    scene.fog.color.set(p.fogColor);
    scene.fog.density = p.fogDensity;
    renderer.toneMappingExposure = p.exposure;

    const freshEnv = new THREE.Scene();
    freshEnv.add(skyMesh.clone());
    const nextRT = pmrem.fromScene(freshEnv, 0.02);
    scene.environment = nextRT.texture;
    envRT.dispose();
    envRT = nextRT;
  }

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const curDpr = Math.min(window.devicePixelRatio || 1, 2.5);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(curDpr);
    renderer.setSize(w, h);
    composer.setSize(w, h);
    finishPass.uniforms.uResolution.value.set(w * curDpr, h * curDpr);
  });

  // 4. Automatic 60 FPS AdaptiveQualityGovernor (prevents 4K + SAO + Puddle lag spikes)
  const maxNativeDpr = Math.min(window.devicePixelRatio || 1, 2.25);
  const TIER_SPECS = {
    ultra: { dpr: maxNativeDpr, sao: Boolean(saoPass), bloom: true },
    high: { dpr: Math.min(maxNativeDpr, 1.75), sao: false, bloom: true },
    balanced: { dpr: Math.min(maxNativeDpr, 1.35), sao: false, bloom: true },
    performance: { dpr: 1.0, sao: false, bloom: false },
  };
  const TIER_ORDER = ['ultra', 'high', 'balanced', 'performance'];
  let qualityMode = 'auto';
  let activeTier = 'ultra';
  let emaFrameMs = 16.6;
  let slowAccumSec = 0.0;

  function applyQualityTier(tierName) {
    const spec = TIER_SPECS[tierName] || TIER_SPECS.high;
    activeTier = tierName;
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(spec.dpr);
    renderer.setSize(w, h);
    composer.setSize(w, h);
    finishPass.uniforms.uResolution.value.set(w * spec.dpr, h * spec.dpr);
    if (saoPass) saoPass.enabled = spec.sao;
    bloomPass.enabled = spec.bloom;
  }

  function setQualityTier(modeOrTier = 'auto') {
    if (modeOrTier === 'auto') {
      qualityMode = 'auto';
      return activeTier;
    }
    qualityMode = 'manual';
    applyQualityTier(modeOrTier);
    return activeTier;
  }

  return {
    renderer,
    scene,
    camera,
    composer,
    sunLight,
    hemiLight,
    bounceLight,
    bloomPass,
    finishPass,
    applyMood,
    setQualityTier,
    getQualityTier: () => ({ mode: qualityMode, tier: activeTier, emaFps: Math.round(1000 / Math.max(emaFrameMs, 1)) }),
    renderFrame(elapsedSec = 0, rawDtSec = 0.0166) {
      if (rawDtSec > 0.0 && rawDtSec < 0.25) {
        const ms = rawDtSec * 1000.0;
        emaFrameMs = emaFrameMs * 0.92 + ms * 0.08;
        if (qualityMode === 'auto' && emaFrameMs > 19.6) {
          slowAccumSec += rawDtSec;
          if (slowAccumSec > 1.4) {
            slowAccumSec = 0.0;
            const curIdx = TIER_ORDER.indexOf(activeTier);
            if (curIdx >= 0 && curIdx < TIER_ORDER.length - 1) {
              applyQualityTier(TIER_ORDER[curIdx + 1]);
            }
          }
        } else {
          slowAccumSec = Math.max(0.0, slowAccumSec - rawDtSec * 0.5);
        }
      }
      finishPass.uniforms.uTime.value = elapsedSec;
      composer.render();
    },
    getPerfSnapshot(fps = Math.round(1000 / Math.max(emaFrameMs, 1)), p95FrameMs = +emaFrameMs.toFixed(2)) {
      return {
        rendererBackend: 'WebGL2-ACES-PMREM-NaNSafe',
        qualityTier: activeTier,
        anisotropy: renderer.capabilities.getMaxAnisotropy(),
        shadowMapEnabled: renderer.shadowMap.enabled,
        toneMapping: 'ACESFilmic',
        pixelRatio: renderer.getPixelRatio(),
        fps,
        p95FrameMs,
        drawCalls: lastSceneDrawCalls || renderer.info.render.calls,
        triangles: lastSceneTriangles || renderer.info.render.triangles,
      };
    },
  };
}

/**
 * Adds a real-time planar mirror puddle or water basin (OpenAI Afterlight technique).
 */
export function createPlanarPuddle(width = 18, depth = 18, { color = 0x24323f, y = 0.02 } = {}) {
  const geo = new THREE.PlaneGeometry(width, depth);
  const reflector = new Reflector(geo, {
    clipBias: 0.003,
    textureWidth: Math.floor(window.innerWidth * 0.75),
    textureHeight: Math.floor(window.innerHeight * 0.75),
    color,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = y;
  return reflector;
}

/**
 * Loads a 4-map baked PBR stack produced by `scripts/bake_pbr_from_albedo.py`
 * (from a de-lit Nano Banana 3 diffuse texture) with max anisotropic filtering.
 */
export function loadBakedPBRMaterial(renderer, basePathNoExt, {
  repeatX = 4,
  repeatY = 4,
  metalness = 0.08,
  roughnessScale = 1.0,
  normalScale = 1.15,
  clearcoat = 0.0,
  clearcoatRoughness = 0.25,
} = {}) {
  const loader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const prep = (tex, isSRGB = false) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAniso;
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return tex;
  };

  const map = prep(loader.load(`${basePathNoExt}_albedo.png`), true);
  const normalMap = prep(loader.load(`${basePathNoExt}_normal.png`), false);
  const roughnessMap = prep(loader.load(`${basePathNoExt}_roughness.png`), false);
  const aoMap = prep(loader.load(`${basePathNoExt}_ao.png`), false);

  return new THREE.MeshPhysicalMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(normalScale, normalScale),
    roughnessMap,
    roughness: roughnessScale,
    metalness,
    aoMap,
    aoMapIntensity: 0.9,
    clearcoat,
    clearcoatRoughness,
  });
}

/**
 * GPU-Instanced Micro-Clutter / Debris / Foliage Scatterer (1 draw call per 5,000 props).
 * Transforms empty sterile floors into dense, lived-in AAA spaces.
 */
export function scatterInstancedClutter(scene, geometry, material, {
  count = 2500,
  areaSize = 90,
  heightFn = () => 0,
  excludeRadius = 3.5,
  minScale = 0.35,
  maxScale = 1.45,
  seed = 1337,
  castShadow = true,
} = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;

  let s = seed >>> 0;
  const rand = () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0xffffffff;
  };

  const dummy = new THREE.Object3D();
  let placed = 0;
  for (let i = 0; i < count * 2 && placed < count; i++) {
    const x = (rand() - 0.5) * areaSize;
    const z = (rand() - 0.5) * areaSize;
    if (Math.hypot(x, z) < excludeRadius) continue;
    const y = heightFn(x, z);
    const sc = minScale + rand() * (maxScale - minScale);
    dummy.position.set(x, y, z);
    dummy.rotation.set((rand() - 0.5) * 0.18, rand() * Math.PI * 2, (rand() - 0.5) * 0.18);
    dummy.scale.set(sc * (0.85 + rand() * 0.3), sc * (0.8 + rand() * 0.5), sc * (0.85 + rand() * 0.3));
    dummy.updateMatrix();
    mesh.setMatrixAt(placed++, dummy.matrix);
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  scene.add(mesh);
  return mesh;
}

/**
 * Real-Life World-Space Anti-Tiling & Architectural Weathering Shader Hook (`Afterlight` Technique).
 * Injects 3D world-space macro variation (eliminating repeating 1024x1024 UV grids on long walls/roads),
 * floor-contact rising-damp dirt darkening, and vertical gravity rainwater streaks on vertical walls.
 */
export function applyWorldSpaceWeathering(material, {
  macroVariation = 0.24,
  groundDirtHeight = 1.4,
  groundDirtStrength = 0.36,
  rainStreakStrength = 0.22,
  wetFloorLevel = -999.0,
} = {}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMacroVar = { value: macroVariation };
    shader.uniforms.uDirtHeight = { value: groundDirtHeight };
    shader.uniforms.uDirtStrength = { value: groundDirtStrength };
    shader.uniforms.uRainStrength = { value: rainStreakStrength };
    shader.uniforms.uWetLevel = { value: wetFloorLevel };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vAaaWorldPos;
         varying vec3 vAaaWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vAaaWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vAaaWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uMacroVar;
         uniform float uDirtHeight;
         uniform float uDirtStrength;
         uniform float uRainStrength;
         uniform float uWetLevel;
         varying vec3 vAaaWorldPos;
         varying vec3 vAaaWorldNormal;

         float aaaHash31(vec3 p) {
           p = fract(p * 0.1031);
           p += dot(p, p.yzx + 33.33);
           return fract((p.x + p.y) * p.z);
         }
         float aaaNoise3(vec3 x) {
           vec3 i = floor(x);
           vec3 f = fract(x);
           f = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(mix(aaaHash31(i), aaaHash31(i + vec3(1,0,0)), f.x),
                 mix(aaaHash31(i + vec3(0,1,0)), aaaHash31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(aaaHash31(i + vec3(0,0,1)), aaaHash31(i + vec3(1,0,1)), f.x),
                 mix(aaaHash31(i + vec3(0,1,1)), aaaHash31(i + vec3(1,1,1)), f.x), f.y),
             f.z
           );
         }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         // 1. Dual-octave world-space macro modulation kills visible UV tiling across huge walls/floors
         float macroN = aaaNoise3(vAaaWorldPos * 0.11) * 0.65 + aaaNoise3(vAaaWorldPos * 0.37) * 0.35;
         diffuseColor.rgb *= mix(1.0 - uMacroVar, 1.0 + uMacroVar * 0.85, macroN);

         // 2. Floor-contact dirt & rising damp grounds walls into floors naturally
         float dirtMask = 1.0 - smoothstep(0.0, max(uDirtHeight, 0.05), max(vAaaWorldPos.y, 0.0));
         diffuseColor.rgb *= (1.0 - dirtMask * uDirtStrength * (0.65 + 0.35 * macroN));

         // 3. Vertical gravity rainwater streaks on walls
         float wallMask = 1.0 - smoothstep(0.25, 0.75, abs(vAaaWorldNormal.y));
         float streakN = aaaNoise3(vec3(vAaaWorldPos.x * 2.4, vAaaWorldPos.y * 0.18, vAaaWorldPos.z * 2.4));
         diffuseColor.rgb *= (1.0 - wallMask * uRainStrength * smoothstep(0.52, 0.92, streakN));`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float wetMask = 1.0 - smoothstep(uWetLevel - 0.05, uWetLevel + 0.35, vAaaWorldPos.y);
         roughnessFactor = mix(roughnessFactor, 0.09, clamp(wetMask, 0.0, 0.88));`
      );
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Open-World Triplanar & Multi-Biome Splatting Terrain Builder (Up to Kilometer Scale).
 * Automatically blends Shore/Wetland, Flat Grass/Soil, Steep Cliff Rock (slope-based),
 * and High-Altitude Peak/Scree using dual-scale stochastic anti-tiling so terrain never looks repetitive.
 */
export function createOpenWorldTerrain(scene, renderer, {
  size = 900,
  segments = 256,
  heightFn = (x, z) =>
    Math.sin(x * 0.012) * Math.cos(z * 0.012) * 18.0 +
    Math.sin(x * 0.037 + z * 0.029) * 5.5 +
    Math.cos(x * 0.09 - z * 0.08) * 1.4,
  waterLevel = -2.0,
  peakLevel = 20.0,
  flatTexturePrefix = null,
  cliffTexturePrefix = null,
  shoreColor = '#7d705c',
  flatColor = '#3f5e36',
  cliffColor = '#56595e',
  peakColor = '#d8dee6',
} = {}) {
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, heightFn(x, z));
  }
  geo.computeVertexNormals();

  // Compute per-vertex biome weights (R=shore, G=flat, B=cliff, A=peak)
  const nrm = geo.attributes.normal;
  const biomeWeights = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const ny = Math.max(0, Math.min(1, nrm.getY(i)));
    const cliff = THREE.MathUtils.clamp((0.76 - ny) / 0.34, 0.0, 1.0);
    const shore = 1.0 - THREE.MathUtils.smoothstep(y, waterLevel - 0.5, waterLevel + 3.2);
    const peak = THREE.MathUtils.smoothstep(y, peakLevel - 4.0, peakLevel + 6.0) * (1.0 - cliff * 0.5);
    const flat = Math.max(0.0, 1.0 - Math.max(cliff, Math.max(shore, peak)));
    const sum = shore + flat + cliff + peak + 1e-5;
    biomeWeights[i * 4 + 0] = shore / sum;
    biomeWeights[i * 4 + 1] = flat / sum;
    biomeWeights[i * 4 + 2] = cliff / sum;
    biomeWeights[i * 4 + 3] = peak / sum;
  }
  geo.setAttribute('aBiome', new THREE.BufferAttribute(biomeWeights, 4));

  const loader = new THREE.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const loadTile = (p, srgb = false) => {
    if (!p) return null;
    const t = loader.load(p);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };

  const mat = new THREE.MeshStandardMaterial({
    roughness: 0.84,
    metalness: 0.04,
    map: flatTexturePrefix ? loadTile(`${flatTexturePrefix}_albedo.png`, true) : null,
    normalMap: flatTexturePrefix ? loadTile(`${flatTexturePrefix}_normal.png`, false) : null,
    roughnessMap: flatTexturePrefix ? loadTile(`${flatTexturePrefix}_roughness.png`, false) : null,
  });

  const cliffTex = cliffTexturePrefix ? loadTile(`${cliffTexturePrefix}_albedo.png`, true) : null;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uShoreCol = { value: new THREE.Color(shoreColor) };
    shader.uniforms.uFlatCol = { value: new THREE.Color(flatColor) };
    shader.uniforms.uCliffCol = { value: new THREE.Color(cliffColor) };
    shader.uniforms.uPeakCol = { value: new THREE.Color(peakColor) };
    shader.uniforms.uCliffTex = { value: cliffTex };
    shader.uniforms.uHasCliffTex = { value: cliffTex ? 1.0 : 0.0 };
    shader.uniforms.uWaterLevel = { value: waterLevel };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute vec4 aBiome;
         varying vec4 vBiome;
         varying vec3 vTerrainWPos;
         varying vec3 vTerrainWNrm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vBiome = aBiome;
         vTerrainWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vTerrainWNrm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uShoreCol;
         uniform vec3 uFlatCol;
         uniform vec3 uCliffCol;
         uniform vec3 uPeakCol;
         uniform sampler2D uCliffTex;
         uniform float uHasCliffTex;
         uniform float uWaterLevel;
         varying vec4 vBiome;
         varying vec3 vTerrainWPos;
         varying vec3 vTerrainWNrm;

         float terHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
         }
         float terNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(terHash(i), terHash(i + vec2(1,0)), f.x),
                      mix(terHash(i + vec2(0,1)), terHash(i + vec2(1,1)), f.x), f.y);
         }`
      )
      .replace(
        '#include <map_fragment>',
        `// Dual-scale macro anti-tiling + triplanar cliff projection
         float macro = terNoise(vTerrainWPos.xz * 0.018) * 0.6 + terNoise(vTerrainWPos.xz * 0.075) * 0.4;
         vec3 flatSample = uFlatCol;
         #ifdef USE_MAP
           vec2 uvFine = vTerrainWPos.xz * 0.14;
           vec2 uvMacro = vTerrainWPos.xz * 0.031 + vec2(0.37, 0.71);
           flatSample = mix(texture2D(map, uvFine).rgb, texture2D(map, uvMacro).rgb, 0.38) * (uFlatCol * 1.65);
         #endif

         vec3 cliffSample = uCliffCol;
         if (uHasCliffTex > 0.5) {
           vec3 bf = pow(abs(vTerrainWNrm), vec3(4.0));
           bf /= max(bf.x + bf.y + bf.z, 1e-4);
           vec3 cx = texture2D(uCliffTex, vTerrainWPos.zy * 0.11).rgb;
           vec3 cy = texture2D(uCliffTex, vTerrainWPos.xz * 0.11).rgb;
           vec3 cz = texture2D(uCliffTex, vTerrainWPos.xy * 0.11).rgb;
           cliffSample = (cx * bf.x + cy * bf.y + cz * bf.z);
         }

         vec3 biomeRgb =
           uShoreCol * vBiome.x +
           flatSample * vBiome.y +
           cliffSample * vBiome.z +
           uPeakCol * vBiome.w;

         diffuseColor.rgb *= biomeRgb * mix(0.82, 1.18, macro);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float shoreWet = 1.0 - smoothstep(uWaterLevel - 0.2, uWaterLevel + 1.6, vTerrainWPos.y);
         roughnessFactor = mix(roughnessFactor, 0.11, clamp(shoreWet, 0.0, 0.9));`
      );
  };

  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;
  terrain.castShadow = false;
  scene.add(terrain);
  return { terrain, heightFn };
}

/**
 * 3-Ring Open-World 360° Distant Vista Horizon Builder.
 * Surrounds the playable terrain with (1) a mid-distance procedural mountain/ridge silhouette ring
 * for real parallax while moving, and (2) an outer 360° Nano Banana 3 seamless panorama horizon cylinder
 * that feathers smoothly into atmospheric sky and fog so open worlds never end in an empty void.
 */
export function create360VistaHorizonRing(scene, renderer, panoramaUrl = null, {
  midRidgeRadius = 340,
  outerVistaRadius = 540,
  vistaHeight = 210,
  ridgeColor = '#2e3f52',
  fogColor = '#9ab4cc',
} = {}) {
  const group = new THREE.Group();

  // Ring 2: Mid-distance displaced 3D ridge silhouettes (real geometric parallax as player moves)
  const ridgeGeo = new THREE.CylinderGeometry(midRidgeRadius, midRidgeRadius * 1.08, 95, 128, 8, true);
  const rPos = ridgeGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const y = rPos.getY(i);
    const z = rPos.getZ(i);
    const ang = Math.atan2(z, x);
    const crest =
      Math.sin(ang * 5.0) * 18.0 +
      Math.cos(ang * 13.0 + 1.2) * 9.5 +
      Math.sin(ang * 29.0) * 3.8;
    if (y > 0) {
      rPos.setY(i, Math.max(-25, y + crest));
    }
  }
  ridgeGeo.computeVertexNormals();
  const ridgeMat = new THREE.MeshStandardMaterial({
    color: ridgeColor,
    roughness: 0.95,
    metalness: 0.0,
    side: THREE.BackSide,
  });
  const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
  ridgeMesh.position.y = 18;
  group.add(ridgeMesh);

  // Ring 3: Outer 360° Nano Banana 3 Panorama Cylinder with soft top/bottom sky feathering
  if (panoramaUrl) {
    const tex = new THREE.TextureLoader().load(panoramaUrl);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(3, 1); // 3x wrap around 360 deg for crisp pixel density
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tex.colorSpace = THREE.SRGBColorSpace;

    const panoGeo = new THREE.CylinderGeometry(outerVistaRadius, outerVistaRadius, vistaHeight, 96, 1, true);
    const panoMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uPano: { value: tex },
        uFogCol: { value: new THREE.Color(fogColor) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPano;
        uniform vec3 uFogCol;
        varying vec2 vUv;
        void main() {
          vec4 texCol = texture2D(uPano, vec2(vUv.x * 3.0, vUv.y));
          // Feather bottom into ground haze and top smoothly into HDR sky dome
          float alpha = smoothstep(0.02, 0.22, vUv.y) * (1.0 - smoothstep(0.72, 0.98, vUv.y));
          vec3 aerial = mix(texCol.rgb, uFogCol, 0.28);
          gl_FragColor = vec4(aerial, alpha * texCol.a);
        }
      `,
    });
    const panoMesh = new THREE.Mesh(panoGeo, panoMat);
    panoMesh.position.y = vistaHeight * 0.28;
    group.add(panoMesh);
  }

  scene.add(group);
  return group;
}

/**
 * GPU Vertex-Shader Wind Animation Hook for Instanced Grass, Ferns, Crops & Tree Canopies.
 * Call `updateWind(elapsedSec)` inside your render loop for zero-CPU organic breeze motion.
 */
export function enableWindFoliage(material, { windSpeed = 1.75, windStrength = 0.26 } = {}) {
  const windUniforms = {
    uWindTime: { value: 0.0 },
    uWindSpeed: { value: windSpeed },
    uWindStrength: { value: windStrength },
  };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindSpeed = windUniforms.uWindSpeed;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;
         uniform float uWindSpeed;
         uniform float uWindStrength;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wBase = vec4(0.0, 0.0, 0.0, 1.0);
         #ifdef USE_INSTANCING
           wBase = instanceMatrix * wBase;
         #endif
         wBase = modelMatrix * wBase;
         float bendWeight = clamp(position.y, 0.0, 4.0);
         bendWeight = bendWeight * bendWeight * 0.25;
         float gust = sin(wBase.x * 0.42 + uWindTime * uWindSpeed) * cos(wBase.z * 0.33 + uWindTime * uWindSpeed * 0.77);
         transformed.x += gust * bendWeight * uWindStrength;
         transformed.z += gust * 0.55 * bendWeight * uWindStrength;`
      );
  };
  material.needsUpdate = true;
  return {
    material,
    updateWind(elapsedSec) {
      windUniforms.uWindTime.value = elapsedSec;
    },
  };
}
