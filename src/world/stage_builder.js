/**
 * Season's Beatings — AAA Sculpted Blender Diorama + Painterly Pixar Vista Stage Manager
 *
 * Unifies:
 *  1. Headless-Blender sculpted 3D playable foreground dioramas (`./assets/models/stage_*.glb`)
 *     millimeter-aligned to `STAGES[id]` collision decks & drop-through platforms, bound at runtime
 *     to shared 512x512 4-map baked PBR stacks (`loadBakedPBRMaterial`) + `applyWorldSpaceWeathering`.
 *  2. Painterly Pixar-grade horizon vista backdrops (`./assets/backdrops/*.jpg`) mounted on a subtly
 *     curved atmospheric parallax cyclorama (zero primitive ConeGeometry mountains or BoxGeometry cliffs!).
 *  3. Live 3D animated theatrical details: spinning brass clockwork gears, flickering amber lantern &
 *     brazier point lights + volumetric 3D flames, sunlit rain puddles, instanced wind-swaying clovers,
 *     drifting snowfall / blossom petals / rose petals, bouncy clover mushroom pads, and all 4 animated
 *     stage hazards (`Sleigh Express`, `Rainbow Surge`, `Giant Bouncy Egg`, `Rose Thermal Updraft`).
 *  4. Clean Pixar dark-slate Look-Dev Studio Cyclorama (`setLookDevStudio(true/false)`) for Plates 4 & 5.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { STAGES } from '../core/contracts.js';
import {
  loadBakedPBRMaterial,
  applyWorldSpaceWeathering,
  enableWindFoliage,
} from '../rendering/aaa_render_kernel.js';

const STAGE_GLB_PATHS = {
  north_pole: './assets/models/stage_north_pole.glb',
  emerald_cliffs: './assets/models/stage_emerald_cliffs.glb',
  cottontail_orchard: './assets/models/stage_cottontail_orchard.glb',
  valentine_sanctuary: './assets/models/stage_valentine_sanctuary.glb',
};

const STAGE_BACKDROP_PATHS = {
  north_pole: './assets/backdrops/north_pole.jpg',
  emerald_cliffs: './assets/backdrops/emerald_cliffs.jpg',
  cottontail_orchard: './assets/backdrops/cottontail_orchard.jpg',
  valentine_sanctuary: './assets/backdrops/valentine_sanctuary.jpg',
};

const MOOD_BACKDROP_TINT = {
  aurora_twilight: new THREE.Color('#ffffff'),
  golden_hour: new THREE.Color('#ffe8bc'),
  high_fantasy_day: new THREE.Color('#ffffff'),
  rose_sunset: new THREE.Color('#ffeef4'),
  storm_noir: new THREE.Color('#8ea4c8'),
};

function makeRng(seed = 2026) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function createSoftSpriteTexture(size = 128) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half - 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.32, 'rgba(255,255,255,0.78)');
  grad.addColorStop(0.68, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Reusable Sculpted Live Props (Spinning Clockwork Gears, Clovers, Petals, Eggs)
// ---------------------------------------------------------------------------
function createGearGeometry(outerRadius = 1.0, teeth = 14, thickness = 0.16) {
  const innerR = outerRadius * 0.82;
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.22;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.66;
    const a4 = a0 + step * 0.78;
    const p0x = Math.cos(a0) * innerR;
    const p0y = Math.sin(a0) * innerR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);
    shape.lineTo(Math.cos(a1) * innerR, Math.sin(a1) * innerR);
    shape.lineTo(Math.cos(a2) * outerRadius, Math.sin(a2) * outerRadius);
    shape.lineTo(Math.cos(a3) * outerRadius, Math.sin(a3) * outerRadius);
    shape.lineTo(Math.cos(a4) * innerR, Math.sin(a4) * innerR);
  }
  shape.closePath();
  const hubHole = new THREE.Path();
  hubHole.absarc(0, 0, outerRadius * 0.2, 0, Math.PI * 2, true);
  shape.holes.push(hubHole);
  for (let w = 0; w < 4; w++) {
    const ang = (w / 4) * Math.PI * 2 + 0.35;
    const hole = new THREE.Path();
    hole.absarc(Math.cos(ang) * outerRadius * 0.48, Math.sin(ang) * outerRadius * 0.48, outerRadius * 0.14, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.center();
  return geo;
}

function createEggGeometry(radius = 1.0, heightScale = 1.38, segW = 24, segH = 18) {
  const geo = new THREE.SphereGeometry(radius, segW, segH);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = y / radius;
    const taper = 1.0 - 0.18 * Math.max(0, ny) - 0.06 * ny * ny;
    pos.setXYZ(i, x * taper, (y + radius) * heightScale * 0.5, z * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

function createPetalGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.1);
  shape.quadraticCurveTo(0.11, -0.02, 0.08, 0.11);
  shape.quadraticCurveTo(0.0, 0.16, -0.08, 0.11);
  shape.quadraticCurveTo(-0.11, -0.02, 0, -0.1);
  return new THREE.ShapeGeometry(shape, 5);
}

function createCloverClusterGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let vertOffset = 0;
  const pushTri = (a, b, c, n) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    normals.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
    uvs.push(0.5, 0.0, 0.0, 1.0, 1.0, 1.0);
    indices.push(vertOffset, vertOffset + 1, vertOffset + 2);
    vertOffset += 3;
  };
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + 0.35;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const px = -sa;
    const pz = ca;
    const stemH = 0.12;
    const leafLen = 0.16;
    const leafW = 0.09;
    const lift = 0.04;
    const base = [0, stemH, 0];
    const tipL = [ca * leafLen + px * leafW * 0.55, stemH + lift, sa * leafLen + pz * leafW * 0.55];
    const tipC = [ca * (leafLen * 0.88), stemH + lift * 0.8, sa * (leafLen * 0.88)];
    const tipR = [ca * leafLen - px * leafW * 0.55, stemH + lift, sa * leafLen - pz * leafW * 0.55];
    const sideL = [ca * (leafLen * 0.5) + px * leafW, stemH + lift * 0.9, sa * (leafLen * 0.5) + pz * leafW];
    const sideR = [ca * (leafLen * 0.5) - px * leafW, stemH + lift * 0.9, sa * (leafLen * 0.5) - pz * leafW];
    const n = [ca * 0.15, 0.97, sa * 0.15];
    pushTri(base, sideL, tipL, n);
    pushTri(base, tipL, tipC, n);
    pushTri(base, tipC, tipR, n);
    pushTri(base, tipR, sideR, n);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Custom NaN-Safe Shaders (Volumetric Flame, Sunlit Puddle, Updraft, Painterly Backdrop)
// ---------------------------------------------------------------------------
function createFlameMaterial(coreHex = '#fff4c8', midHex = '#ff9224', tipHex = '#e11d48') {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0.0 },
      uCore: { value: new THREE.Color(coreHex) },
      uMid: { value: new THREE.Color(midHex) },
      uTip: { value: new THREE.Color(tipHex) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.x += sin(uTime * 8.2 + uv.y * 5.2 + position.x * 4.0) * 0.08 * uv.y;
        p.z += cos(uTime * 6.8 + uv.y * 4.5) * 0.05 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uTip;
      varying vec2 vUv;
      void main() {
        float x = (vUv.x - 0.5) * 2.0;
        float y = vUv.y;
        float flicker = 0.88 + 0.12 * sin(uTime * 14.0 + y * 9.0);
        float width = max(0.08, (1.0 - pow(max(y, 0.0001), 0.75)) * 0.92);
        float shape = 1.0 - smoothstep(width * 0.45, width, abs(x + sin(y * 7.0 - uTime * 9.5) * 0.12));
        float baseFade = smoothstep(0.0, 0.14, y) * (1.0 - smoothstep(0.75, 1.0, y));
        float mask = clamp(shape * baseFade * flicker, 0.0, 1.0);
        vec3 col = mix(uCore * 1.85, uMid * 1.45, smoothstep(0.08, 0.52, y));
        col = mix(col, uTip * 1.05, smoothstep(0.55, 0.95, y));
        gl_FragColor = vec4(clamp(col, 0.0, 3.2), mask * 0.92);
      }
    `,
  });
}

/**
 * Natural organic sunlit rain puddle shader for Emerald Cliffs (Plate 3):
 * Soft feathered shoreline reflecting warm golden sunlight & sky shimmer over bright flagstones
 * (NEVER a harsh solid black rectangle!).
 */
function createSunlitPuddleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: {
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
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        // Organic irregular shore contour
        float ang = atan(p.y, p.x);
        float rad = length(p) + 0.14 * sin(ang * 3.0 + 0.8) + 0.08 * cos(ang * 5.0 - 0.5);
        float mask = 1.0 - smoothstep(0.52, 0.94, rad);
        if (mask < 0.01) discard;
        // Subtle warm golden-hour sunset reflection + gentle water ripples over flagstones
        float rip = sin(p.x * 16.0 + uTime * 2.1) * cos(p.y * 14.0 - uTime * 1.7) * 0.5 + 0.5;
        vec3 skyRefl = mix(vec3(0.56, 0.48, 0.32), vec3(0.98, 0.70, 0.16), clamp(0.45 + 0.38 * (1.0 - vUv.y) + 0.18 * rip, 0.0, 1.0));
        float glint = smoothstep(0.84, 0.98, rip) * 0.30;
        gl_FragColor = vec4(skyRefl + vec3(glint), mask * 0.38);
      }
    `,
  });
}

function createUpdraftRibbonMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0.0 },
      uIntensity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float spiral = uv.y * 9.0 - uTime * 4.8;
        p.x += sin(spiral) * 0.24 * uv.y;
        p.z += cos(spiral) * 0.24 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float k = clamp(uIntensity, 0.0, 1.0);
        if (k <= 0.001) discard;
        float edgeX = smoothstep(0.0, 0.35, vUv.x) * (1.0 - smoothstep(0.65, 1.0, vUv.x));
        float edgeY = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
        float streak = 0.55 + 0.45 * sin(vUv.y * 24.0 - uTime * 9.5);
        vec3 col = mix(vec3(1.0, 0.55, 0.78), vec3(1.15, 0.88, 0.62), streak * 0.55) * (0.95 + 0.65 * streak);
        gl_FragColor = vec4(clamp(col, 0.0, 2.5), clamp(edgeX * edgeY * k * 0.72, 0.0, 0.85));
      }
    `,
  });
}

/**
 * Curved Painterly Pixar Vista Backdrop Mesh:
 * Renders our Nano Banana 3 Pixar horizon backdrop (`SRGBColorSpace`) cleanly behind the 3D stage
 * with zero fog-wash, zero ACES color crush, and subtle live mood tinting + atmospheric shimmer!
 */
function createCurvedVistaGeometry(width = 76, height = 42.75, curveDepth = 6.0, segX = 32, segY = 12) {
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const nx = x / (width * 0.5); // -1..1
    // Gentle concave wrap around the arena so side-angled cameras stay lushly framed!
    pos.setZ(i, nx * nx * curveDepth);
  }
  geo.computeVertexNormals();
  return geo;
}

function createVistaBackdropMaterial() {
  return new THREE.ShaderMaterial({
    depthWrite: true,
    depthTest: true,
    fog: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: null },
      uTint: { value: new THREE.Color('#ffffff') },
      uBrightness: { value: 0.98 },
      uTime: { value: 0.0 },
      uShimmerStrength: { value: 0.04 },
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
      uniform vec3 uTint;
      uniform float uBrightness;
      uniform float uTime;
      uniform float uShimmerStrength;
      varying vec2 vUv;
      void main() {
        vec3 tex = texture2D(uMap, vUv).rgb;
        // Subtle living sky/aurora shimmer across upper third of vista
        float skyMask = smoothstep(0.55, 0.95, vUv.y);
        float wave = sin(vUv.x * 11.0 + uTime * 0.65) * cos(vUv.y * 8.0 - uTime * 0.45);
        float shimmer = 1.0 + wave * uShimmerStrength * skyMask;
        vec3 col = tex * uTint * uBrightness * shimmer;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Pixar Dark-Slate Studio Look-Dev Cyclorama (Plates 4 & 5!):
 * Smooth blue-slate vignette studio gradient matching `04_character_hero_design.png` &
 * `05_character_roster_or_action.png` so hero close-ups & roster showcases pop cleanly.
 */
function createLookDevStudioGroup() {
  const grp = new THREE.Group();
  grp.name = 'PixarLookDevStudio';
  grp.visible = false;

  // Curved moody dark-slate Pixar studio cyclorama matching Plates 4 & 5 LEFT!
  const wallGeo = createCurvedVistaGeometry(42, 26, 6.0, 28, 10);
  const wallMat = new THREE.ShaderMaterial({
    depthWrite: true,
    depthTest: true,
    fog: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    uniforms: {},
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vec2 c = (vUv - vec2(0.5, 0.40)) * vec2(1.22, 1.12);
        float d = clamp(length(c), 0.0, 1.30);
        // True LINEAR-space Pixar Look-Dev studio slate matching Plates 4 & 5 LEFT (sRGB ~68 floor -> ~44 mid -> ~24 corners!)
        vec3 centerCol = vec3(0.044, 0.056, 0.070);
        vec3 midCol = vec3(0.019, 0.026, 0.036);
        vec3 edgeCol = vec3(0.006, 0.009, 0.014);
        vec3 col = mix(centerCol, midCol, smoothstep(0.06, 0.56, d));
        col = mix(col, edgeCol, smoothstep(0.46, 1.06, d));
        // Subtle studio floor bounce gradient matching reference bottom lit band
        float floorBand = smoothstep(0.54, 0.08, vUv.y) * (1.0 - smoothstep(0.35, 0.95, abs(vUv.x - 0.5) * 1.45));
        col += vec3(0.018, 0.023, 0.028) * floorBand;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.set(0, 2.2, -7.2);
  grp.add(wall);

  // Subtle radial-faded specular floor sheen directly under fighters (melts invisibly with zero horizon seam!)
  const sheenTex = typeof document !== 'undefined' ? (() => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 118);
    g.addColorStop(0.0, 'rgba(145,165,185,0.16)');
    g.addColorStop(0.45, 'rgba(105,125,145,0.07)');
    g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })() : null;
  const sheenFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 6.2),
    new THREE.MeshBasicMaterial({ map: sheenTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  sheenFloor.rotation.x = -Math.PI * 0.5;
  sheenFloor.position.set(0, -0.004, 0);
  grp.add(sheenFloor);

  // 100% seamless infinite Pixar cyclorama shadow-catcher floor (zero horizon seam line!)
  const floorMat = new THREE.ShadowMaterial({
    color: 0x04070d,
    opacity: 0.50,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), floorMat);
  floor.rotation.x = -Math.PI * 0.5;
  floor.position.set(0, -0.002, 0);
  floor.receiveShadow = true;
  grp.add(floor);

  return grp;
}

// ---------------------------------------------------------------------------
// Shared 4-Map Baked PBR Material Bank (Bound onto Blender Stage GLB Material Slots)
// ---------------------------------------------------------------------------
function createMaterialBank(renderer) {
  const bank = {};
  const windUpdaters = [];
  const softTex = createSoftSpriteTexture(128);

  const loadTexMat = (name, opts = {}, weathering = null, tintHex = null) => {
    const mat = loadBakedPBRMaterial(renderer, `./assets/textures/${name}`, opts);
    if (tintHex) mat.color = new THREE.Color(tintHex);
    if (weathering) applyWorldSpaceWeathering(mat, weathering);
    return mat;
  };

  bank.timberDeck = loadTexMat(
    'timber_planks',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.04, roughnessScale: 0.88, normalScale: 1.25 },
    { macroVariation: 0.18, groundDirtHeight: 0.55, groundDirtStrength: 0.12, rainStreakStrength: 0.14 },
    '#e4ab58'
  );
  bank.timberTrim = loadTexMat(
    'timber_planks',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.05, roughnessScale: 0.84, normalScale: 1.2 },
    { macroVariation: 0.16, groundDirtHeight: 0.8, groundDirtStrength: 0.14, rainStreakStrength: 0.18 },
    '#b8803c'
  );
  bank.slateRoof = loadTexMat(
    'slate_roof',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.08, roughnessScale: 0.82, normalScale: 1.35 },
    { macroVariation: 0.20, groundDirtHeight: 0.8, groundDirtStrength: 0.12, rainStreakStrength: 0.22 },
    '#8ca0be'
  );
  bank.bavarianStone = loadTexMat(
    'bavarian_stone',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.04, roughnessScale: 0.92, normalScale: 1.35 },
    { macroVariation: 0.20, groundDirtHeight: 0.9, groundDirtStrength: 0.16, rainStreakStrength: 0.22 },
    '#9aa2b2'
  );
  bank.snowFur = loadTexMat(
    'snow_fur',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.02, roughnessScale: 0.88, normalScale: 0.95 },
    null,
    '#ebf3fc'
  );
  bank.hexBasalt = loadTexMat(
    'hex_basalt',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.10, roughnessScale: 0.82, normalScale: 1.35 },
    { macroVariation: 0.20, groundDirtHeight: 1.1, groundDirtStrength: 0.14, rainStreakStrength: 0.22 },
    '#4c5b70'
  );
  bank.flagstoneMoss = loadTexMat(
    'flagstone_moss',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.04, roughnessScale: 0.80, normalScale: 1.25 },
    { macroVariation: 0.16, groundDirtHeight: 0.55, groundDirtStrength: 0.10, rainStreakStrength: 0.14 },
    '#a4aab4'
  );
  bank.roseMarble = loadTexMat(
    'rose_marble',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.05, roughnessScale: 0.42, normalScale: 1.0, clearcoat: 0.28, clearcoatRoughness: 0.26 },
    { macroVariation: 0.12, groundDirtHeight: 0.5, groundDirtStrength: 0.08, rainStreakStrength: 0.10 },
    '#c8a4b2'
  );
  bank.roseMarbleLight = loadTexMat(
    'rose_marble',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.04, roughnessScale: 0.36, normalScale: 0.9, clearcoat: 0.32, clearcoatRoughness: 0.22 },
    null,
    '#e4ced8'
  );
  bank.brushedBrass = loadTexMat(
    'brushed_brass',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.86, roughnessScale: 0.30, normalScale: 1.0, clearcoat: 0.25 },
    null,
    '#f2cc7c'
  );
  bank.hammeredBronze = loadTexMat(
    'brushed_brass',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.82, roughnessScale: 0.40, normalScale: 1.15, clearcoat: 0.15 },
    null,
    '#cf8f54'
  );
  bank.roseGold = loadTexMat(
    'rose_gold',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.86, roughnessScale: 0.26, normalScale: 0.95, clearcoat: 0.38 },
    null,
    '#f5bab0'
  );
  bank.velvetCrimson = loadTexMat(
    'velvet_crimson',
    { repeatX: 1.5, repeatY: 1.5, metalness: 0.04, roughnessScale: 0.88, normalScale: 1.0 },
    null,
    '#d42038'
  );
  bank.easterEggPaint = loadTexMat(
    'easter_egg_paint',
    { repeatX: 1.0, repeatY: 1.0, metalness: 0.06, roughnessScale: 0.24, normalScale: 0.9, clearcoat: 0.92, clearcoatRoughness: 0.12 },
    null,
    '#ffffff'
  );
  bank.moss = loadTexMat(
    'emerald_tweed',
    { repeatX: 2.0, repeatY: 2.0, metalness: 0.02, roughnessScale: 0.92, normalScale: 1.1 },
    null,
    '#3e6b3d'
  );

  bank.darkIron = new THREE.MeshStandardMaterial({ color: '#2b323e', metalness: 0.78, roughness: 0.44 });
  bank.icicle = new THREE.MeshPhysicalMaterial({
    color: '#d2f0ff',
    roughness: 0.12,
    metalness: 0.04,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.86,
  });
  bank.lanternGlow = new THREE.MeshStandardMaterial({
    color: '#ffe09e',
    emissive: new THREE.Color('#ffaa38'),
    emissiveIntensity: 1.85,
    roughness: 0.24,
    metalness: 0.05,
  });
  bank.windowGlow = new THREE.MeshStandardMaterial({
    color: '#f7c874',
    emissive: new THREE.Color('#d97706'),
    emissiveIntensity: 0.82,
    roughness: 0.36,
    metalness: 0.05,
  });
  bank.hoverGoldGlow = new THREE.MeshStandardMaterial({
    color: '#ffe48c',
    emissive: new THREE.Color('#f59e0b'),
    emissiveIntensity: 2.4,
    roughness: 0.22,
    metalness: 0.25,
  });
  bank.roseCrystalGlow = new THREE.MeshPhysicalMaterial({
    color: '#ffb5d2',
    emissive: new THREE.Color('#f472b6'),
    emissiveIntensity: 1.65,
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 0.9,
  });
  bank.cloverFoliage = new THREE.MeshStandardMaterial({
    color: '#34a853',
    roughness: 0.74,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const windCtrl = enableWindFoliage(bank.cloverFoliage, { windStrength: 0.08, windSpeed: 2.2 });
  windUpdaters.push((t) => windCtrl.updateWind(t));
  bank.blossomPetal = new THREE.MeshStandardMaterial({
    color: '#fbcfe8',
    roughness: 0.56,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  bank.rosePetal = new THREE.MeshStandardMaterial({
    color: '#f43f5e',
    emissive: new THREE.Color('#9f1239'),
    emissiveIntensity: 0.22,
    roughness: 0.44,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  // Lookup table from Blender semantic `StageMat_*` name -> live Three.js 4-map PBR Material!
  const glbMaterialMap = {
    StageMat_TimberDeck: bank.timberDeck,
    StageMat_TimberTrim: bank.timberTrim,
    StageMat_SlateRoof: bank.slateRoof,
    StageMat_BavarianStone: bank.bavarianStone,
    StageMat_SnowFur: bank.snowFur,
    StageMat_Icicle: bank.icicle,
    StageMat_Brass: bank.brushedBrass,
    StageMat_HammeredBronze: bank.hammeredBronze,
    StageMat_Velvet: bank.velvetCrimson,
    StageMat_DarkIron: bank.darkIron,
    StageMat_LanternGlow: bank.lanternGlow,
    StageMat_WindowGlow: bank.windowGlow,
    StageMat_HoverGold: bank.hoverGoldGlow,
    StageMat_HexBasalt: bank.hexBasalt,
    StageMat_FlagstoneMoss: bank.flagstoneMoss,
    StageMat_Moss: bank.moss,
    StageMat_EasterEgg: bank.easterEggPaint,
    StageMat_RoseMarble: bank.roseMarble,
    StageMat_RoseMarbleLight: bank.roseMarbleLight,
    StageMat_RoseGold: bank.roseGold,
    StageMat_RoseCrystal: bank.roseCrystalGlow,
  };

  bank.softTex = softTex;
  bank.windUpdaters = windUpdaters;
  bank.glbMaterialMap = glbMaterialMap;
  return bank;
}

// ---------------------------------------------------------------------------
// Atmospheric Particle Drifter Helper (Snowflakes, Golden Sparks, Petals)
// ---------------------------------------------------------------------------
function createDriftPoints(count, colorHex, bounds, speedY, size, softTex, seed = 99) {
  const rng = makeRng(seed);
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = bounds.minX + rng() * (bounds.maxX - bounds.minX);
    positions[i * 3 + 1] = bounds.minY + rng() * (bounds.maxY - bounds.minY);
    positions[i * 3 + 2] = bounds.minZ + rng() * (bounds.maxZ - bounds.minZ);
    phases[i] = rng() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: colorHex,
    size,
    map: softTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;

  const update = (dt, t) => {
    const arr = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      arr[idx + 0] += Math.sin(t * 0.9 + phases[i]) * 0.55 * dt;
      arr[idx + 1] += speedY * dt;
      if (speedY < 0 && arr[idx + 1] < bounds.minY) {
        arr[idx + 1] = bounds.maxY;
      } else if (speedY > 0 && arr[idx + 1] > bounds.maxY) {
        arr[idx + 1] = bounds.minY;
      }
    }
    geo.attributes.position.needsUpdate = true;
  };
  return { mesh: pts, update };
}

function createDriftingPetals(count, petalMat, bounds, seed = 42) {
  const rng = makeRng(seed);
  const geo = createPetalGeometry();
  const inst = new THREE.InstancedMesh(geo, petalMat, count);
  inst.frustumCulled = false;
  const data = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const item = {
      x: bounds.minX + rng() * (bounds.maxX - bounds.minX),
      y: bounds.minY + rng() * (bounds.maxY - bounds.minY),
      z: bounds.minZ + rng() * (bounds.maxZ - bounds.minZ),
      vy: -(0.55 + rng() * 0.75),
      phase: rng() * Math.PI * 2,
      scale: 0.65 + rng() * 0.75,
    };
    data.push(item);
    dummy.position.set(item.x, item.y, item.z);
    dummy.scale.setScalar(item.scale);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;

  const update = (dt, t) => {
    for (let i = 0; i < count; i++) {
      const d = data[i];
      d.y += d.vy * dt;
      d.x += Math.sin(t * 1.3 + d.phase) * 0.75 * dt;
      if (d.y < bounds.minY) d.y = bounds.maxY;
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(t * 1.4 + d.phase, t * 1.9 + d.phase, Math.sin(t + d.phase));
      dummy.scale.setScalar(d.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  };
  return { mesh: inst, update };
}

// ---------------------------------------------------------------------------
// Per-Stage Live 3D Overlays (Gears, Flickering Lights, Flames, Puddles, Hazards)
// ---------------------------------------------------------------------------
function buildNorthPoleLiveLayer(bank) {
  const grp = new THREE.Group();
  const updaters = [];

  // 1. Animated Interlocking 3D Steampunk Brass Clockwork Gears (Chimney + Underside!)
  const gearSpecs = [
    { x: -1.65, y: 4.05, z: -2.95, r: 0.72, teeth: 14, spd: 0.75 },
    { x: -0.78, y: 3.45, z: -2.92, r: 0.48, teeth: 10, spd: -1.12 },
    { x: 0.0, y: -2.05, z: 2.38, r: 1.05, teeth: 16, spd: 0.48 },
    { x: -1.78, y: -2.25, z: 2.32, r: 0.68, teeth: 12, spd: -0.74 },
    { x: 1.78, y: -2.25, z: 2.32, r: 0.68, teeth: 12, spd: -0.74 },
  ];
  const gears = [];
  for (const gs of gearSpecs) {
    const m = new THREE.Mesh(createGearGeometry(gs.r, gs.teeth, 0.14), bank.brushedBrass);
    m.position.set(gs.x, gs.y, gs.z);
    m.castShadow = true;
    grp.add(m);
    gears.push({ mesh: m, spd: gs.spd });
  }

  // 2. Warm Flickering Amber Lantern PointLights illuminating fighters & timber deck!
  const lanternLights = [];
  for (const [lx, ly, lz] of [[-6.95, 2.45, -1.85], [6.95, 2.45, -1.85], [0.0, 2.0, -2.1]]) {
    const pt = new THREE.PointLight('#ffaa44', 5.5, 13.5, 1.6);
    pt.position.set(lx, ly, lz);
    grp.add(pt);
    lanternLights.push({ light: pt, base: 5.5, phase: lx * 0.7 });
  }

  // 3. Soft Drifting 3D Snowfall
  const snow = createDriftPoints(170, '#e8f4ff', { minX: -14, maxX: 14, minY: -2, maxY: 11, minZ: -6, maxZ: 6 }, -1.25, 0.22, bank.softTex, 101);
  grp.add(snow.mesh);

  // 4. Sleigh Express Stage Hazard (Sweeps across y = 2.9 when hazards active!)
  const hazGroup = new THREE.Group();
  hazGroup.visible = false;
  const sledBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.52, 1.3), bank.velvetCrimson);
  const sledTrim = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 1.42), bank.brushedBrass);
  sledTrim.position.y = -0.22;
  const sledGlow = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), bank.hoverGoldGlow);
  sledGlow.position.set(1.2, 0.1, 0);
  hazGroup.add(sledBody, sledTrim, sledGlow);
  grp.add(hazGroup);

  updaters.push((dt, simState, t) => {
    for (const g of gears) g.mesh.rotation.z += g.spd * dt;
    for (const l of lanternLights) {
      l.light.intensity = l.base * (0.90 + 0.10 * Math.sin(t * 6.5 + l.phase));
    }
    snow.update(dt, t);
    const haz = simState?.hazard;
    if (haz && haz.active) {
      hazGroup.visible = true;
      hazGroup.position.set(haz.x || 0, haz.y || 2.9, 0.0);
    } else {
      hazGroup.visible = false;
    }
  });

  return { group: grp, updaters };
}

function buildEmeraldCliffsLiveLayer(bank) {
  const grp = new THREE.Group();
  const updaters = [];

  // 1. Organic Sunlit Reflective Rain Puddles on Bright Weathered Flagstone Court (Plate 3!)
  const puddleMat = createSunlitPuddleMaterial();
  const puddleSpecs = [
    { x: -1.8, z: 0.35, w: 3.1, h: 1.55, rot: 0.12 },
    { x: 2.35, z: -0.25, w: 2.6, h: 1.35, rot: -0.18 },
    { x: 0.1, z: -0.85, w: 2.0, h: 1.05, rot: 0.08 },
  ];
  for (const ps of puddleSpecs) {
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(ps.w, ps.h), puddleMat);
    pm.rotation.x = -Math.PI * 0.5;
    pm.rotation.z = ps.rot;
    pm.position.set(ps.x, 0.012, ps.z);
    grp.add(pm);
  }

  // 2. Twin Volumetric 3D Brazier Flames + Flickering Warm Golden-Amber Fire PointLights on Both Ledges!
  const flameMat = createFlameMaterial('#ffdf78', '#f59e0b', '#dc2626');
  const fireLights = [];
  for (const sx of [-1, 1]) {
    const bx = sx * 7.65;
    const bz = -0.35;
    for (let fi = 0; fi < 2; fi++) {
      const fm = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.65, 4, 8), flameMat);
      fm.position.set(bx, 1.52, bz);
      fm.rotation.y = fi * Math.PI * 0.5 + 0.35;
      grp.add(fm);
    }
    const pt = new THREE.PointLight('#f59e0b', 9.0, 14.0, 1.45);
    pt.position.set(bx, 1.9, bz + 0.4);
    grp.add(pt);
    fireLights.push({ light: pt, base: 9.0, phase: sx * 1.4 });
  }

  // 3. Instanced Wind-Swaying 4-Leaf Clovers along outer mossy basalt ledges!
  const cloverGeo = createCloverClusterGeometry();
  const cloverCount = 46;
  const cloverInst = new THREE.InstancedMesh(cloverGeo, bank.cloverFoliage, cloverCount);
  const rng = makeRng(707);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < cloverCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (6.2 + rng() * 1.95);
    const z = (rng() - 0.5) * 4.4;
    dummy.position.set(x, -0.02, z);
    dummy.rotation.y = rng() * Math.PI * 2;
    dummy.scale.setScalar(0.75 + rng() * 0.55);
    dummy.updateMatrix();
    cloverInst.setMatrixAt(i, dummy.matrix);
  }
  cloverInst.instanceMatrix.needsUpdate = true;
  grp.add(cloverInst);

  // 4. Golden Sunbeam Dust Motes & Waterfall Mist Sparkles
  const motes = createDriftPoints(95, '#fde68a', { minX: -12, maxX: 12, minY: 0, maxY: 9, minZ: -5, maxZ: 5 }, 0.35, 0.20, bank.softTex, 303);
  grp.add(motes.mesh);

  // 5. Rainbow Surge Hazard Shimmer
  const surgeMat = new THREE.MeshBasicMaterial({
    color: '#34d399',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const surgeBand = new THREE.Mesh(new THREE.PlaneGeometry(17.5, 2.2), surgeMat);
  surgeBand.position.set(0, 1.15, 0.6);
  surgeBand.visible = false;
  grp.add(surgeBand);

  updaters.push((dt, simState, t) => {
    puddleMat.uniforms.uTime.value = t;
    flameMat.uniforms.uTime.value = t;
    for (const fl of fireLights) {
      fl.light.intensity = fl.base * (0.85 + 0.15 * Math.sin(t * 11.5 + fl.phase) + 0.08 * Math.cos(t * 17.0));
    }
    motes.update(dt, t);
    const haz = simState?.hazard;
    if (haz && (haz.active || haz.warning)) {
      surgeBand.visible = true;
      surgeMat.opacity = haz.active ? 0.32 + 0.12 * Math.sin(t * 12) : 0.14;
      surgeMat.color.set(haz.active ? '#facc15' : '#34d399');
    } else {
      surgeBand.visible = false;
    }
  });

  return { group: grp, updaters };
}

function buildCottontailLiveLayer(bank) {
  const grp = new THREE.Group();
  const updaters = [];
  const bouncyPads = new Map();

  // 1. Twin Bouncy Clover Mushroom Side Platforms (EXACT `STAGES.cottontail_orchard.platforms`!)
  for (const plat of STAGES.cottontail_orchard.platforms) {
    if (!plat.bouncy) continue;
    const cx = 0.5 * (plat.minX + plat.maxX);
    const w = plat.maxX - plat.minX;
    const padGrp = new THREE.Group();
    padGrp.position.set(cx, plat.y, 0);

    // Sculpted clover bounce cushion cap flush with `plat.y` + hovering coiled brass spring rings (ZERO hanging wood stem!)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.48, w * 0.52, 0.24, 24), bank.moss);
    cap.position.y = -0.12;
    cap.castShadow = true;
    cap.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(w * 0.49, 0.055, 8, 24), bank.brushedBrass);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = -0.14;
    const springRing1 = new THREE.Mesh(new THREE.TorusGeometry(w * 0.30, 0.042, 8, 20), bank.brushedBrass);
    springRing1.rotation.x = Math.PI * 0.5;
    springRing1.position.y = -0.32;
    const springRing2 = new THREE.Mesh(new THREE.TorusGeometry(w * 0.20, 0.036, 8, 18), bank.hoverGoldGlow);
    springRing2.rotation.x = Math.PI * 0.5;
    springRing2.position.y = -0.46;
    padGrp.add(cap, rim, springRing1, springRing2);
    grp.add(padGrp);
    bouncyPads.set(plat.id, { group: padGrp, baseY: plat.y, bounceT: 0 });
  }

  // 2. Drifting Cherry Blossom Petals
  const petals = createDriftingPetals(55, bank.blossomPetal, { minX: -12, maxX: 12, minY: -1, maxY: 10, minZ: -5, maxZ: 5 }, 404);
  grp.add(petals.mesh);

  // 3. Giant Bouncy Egg Stage Hazard
  const hazEgg = new THREE.Mesh(createEggGeometry(0.92, 1.35, 18, 14), bank.easterEggPaint);
  hazEgg.visible = false;
  hazEgg.castShadow = true;
  grp.add(hazEgg);

  updaters.push((dt, simState, t) => {
    petals.update(dt, t);
    for (const pad of bouncyPads.values()) {
      if (pad.bounceT > 0) {
        pad.bounceT = Math.max(0, pad.bounceT - dt * 3.8);
        const s = 1.0 + Math.sin(pad.bounceT * Math.PI * 3.0) * 0.24 * pad.bounceT;
        pad.group.scale.set(1.0 / Math.sqrt(s), s, 1.0 / Math.sqrt(s));
      } else {
        pad.group.scale.set(1, 1, 1);
      }
    }
    const haz = simState?.hazard;
    if (haz && haz.active) {
      hazEgg.visible = true;
      hazEgg.position.set(haz.x || 0, (haz.y || 0.8) - 0.5, 0);
      hazEgg.rotation.z -= dt * 5.2;
    } else {
      hazEgg.visible = false;
    }
  });

  return { group: grp, updaters, bouncyPads };
}

function buildValentineLiveLayer(bank) {
  const grp = new THREE.Group();
  const updaters = [];

  // 1. Drifting Glossy Rose Petals
  const petals = createDriftingPetals(65, bank.rosePetal, { minX: -12, maxX: 12, minY: -1, maxY: 10, minZ: -5, maxZ: 5 }, 505);
  grp.add(petals.mesh);

  // 2. Warm Rose-Gold Sanctuary Rim Lights
  const glowL = new THREE.PointLight('#ff94bd', 5.2, 14, 1.6);
  glowL.position.set(-6.4, 3.0, -1.6);
  const glowR = new THREE.PointLight('#ffd199', 5.2, 14, 1.6);
  glowR.position.set(6.4, 3.0, -1.6);
  grp.add(glowL, glowR);

  // 3. Rose Thermal Updraft Shader Ribbons
  const updraftMat = createUpdraftRibbonMaterial();
  for (const ux of [-3.6, 0.0, 3.6]) {
    const rib = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 9.2, 4, 18), updraftMat);
    rib.position.set(ux, 4.4, -0.5);
    grp.add(rib);
  }

  updaters.push((dt, simState, t) => {
    petals.update(dt, t);
    updraftMat.uniforms.uTime.value = t;
    const haz = simState?.hazard;
    const targetI = haz && haz.active ? 1.0 : haz && haz.warning ? 0.35 : 0.14;
    updraftMat.uniforms.uIntensity.value += (targetI - updraftMat.uniforms.uIntensity.value) * Math.min(1, dt * 6);
  });

  return { group: grp, updaters };
}

// ---------------------------------------------------------------------------
// Main Stage Manager Factory
// ---------------------------------------------------------------------------
export function createStageManager(scene, renderer) {
  const bank = createMaterialBank(renderer);
  const root = new THREE.Group();
  root.name = 'ActiveHolidayStageRoot';
  scene.add(root);

  // GLTF + Draco loader for sculpted Blender stage dioramas
  const gltfLoader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  gltfLoader.setDRACOLoader(draco);

  const texLoader = new THREE.TextureLoader();

  const stageGlbCache = new Map();
  const backdropTexCache = new Map();

  // Persistent curved Painterly Pixar Horizon Vista Backdrop (depthWrite: true cleanly beats r=240 skyDome!)
  const vistaMat = createVistaBackdropMaterial();
  const vistaMesh = new THREE.Mesh(createCurvedVistaGeometry(92, 51.75, 6.5, 32, 12), vistaMat);
  vistaMesh.name = 'PainterlyPixarVistaBackdrop';
  vistaMesh.position.set(0, 3.2, -33.5);
  vistaMesh.frustumCulled = false;
  scene.add(vistaMesh);
  const _camForward = new THREE.Vector3();

  // Clean Pixar Dark-Slate Look-Dev Studio Cyclorama (Plates 4 & 5!)
  const studioGroup = createLookDevStudioGroup();
  scene.add(studioGroup);

  let currentStageId = null;
  let currentMood = 'aurora_twilight';
  let lookDevStudioActive = false;
  let activeBuilt = null;
  let activeGlbHolder = null;
  let activeUpdaters = [];
  let activeBouncyPads = new Map();

  function _bindStageGlbMaterials(glbScene) {
    glbScene.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const matName = obj.material?.name || '';
      const mapped = bank.glbMaterialMap[matName];
      if (mapped) {
        obj.material = mapped;
      } else if (obj.material) {
        obj.material.envMapIntensity = 1.1;
      }
    });
  }

  async function preloadAll() {
    const tasks = [];
    for (const [stageId, url] of Object.entries(STAGE_GLB_PATHS)) {
      tasks.push(
        gltfLoader
          .loadAsync(url)
          .then((gltf) => {
            _bindStageGlbMaterials(gltf.scene);
            stageGlbCache.set(stageId, gltf.scene);
          })
          .catch((err) => console.warn(`[StageManager] Failed to preload ${url}:`, err))
      );
    }
    for (const [stageId, url] of Object.entries(STAGE_BACKDROP_PATHS)) {
      tasks.push(
        new Promise((resolve) => {
          texLoader.load(
            url,
            (tex) => {
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
              tex.needsUpdate = true;
              backdropTexCache.set(stageId, tex);
              if (currentStageId === stageId && !vistaMat.uniforms.uMap.value) {
                vistaMat.uniforms.uMap.value = tex;
              }
              resolve();
            },
            undefined,
            () => resolve()
          );
        })
      );
    }
    await Promise.all(tasks);
    if (currentStageId) _attachCachedVisuals(currentStageId);
  }

  function _attachCachedVisuals(stageId) {
    // Attach backdrop texture
    const bTex = backdropTexCache.get(stageId);
    if (bTex) {
      vistaMat.uniforms.uMap.value = bTex;
      vistaMesh.visible = !lookDevStudioActive;
    } else {
      // Trigger lazy load if preloadAll wasn't awaited yet
      const bUrl = STAGE_BACKDROP_PATHS[stageId];
      if (bUrl) {
        texLoader.load(bUrl, (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          backdropTexCache.set(stageId, tex);
          if (currentStageId === stageId) {
            vistaMat.uniforms.uMap.value = tex;
            vistaMesh.visible = !lookDevStudioActive;
          }
        });
      }
    }

    // Attach sculpted Blender stage GLB
    if (activeGlbHolder) {
      activeGlbHolder.clear();
      const cached = stageGlbCache.get(stageId);
      if (cached) {
        activeGlbHolder.add(cached.clone(true));
      } else {
        const gUrl = STAGE_GLB_PATHS[stageId];
        if (gUrl) {
          gltfLoader.loadAsync(gUrl).then((gltf) => {
            _bindStageGlbMaterials(gltf.scene);
            stageGlbCache.set(stageId, gltf.scene);
            if (currentStageId === stageId && activeGlbHolder) {
              activeGlbHolder.clear();
              activeGlbHolder.add(gltf.scene.clone(true));
            }
          }).catch(() => {});
        }
      }
    }
  }

  const sharedBankMats = new Set(Object.values(bank.glbMaterialMap));
  sharedBankMats.add(bank.cloverFoliage);
  sharedBankMats.add(bank.blossomPetal);
  sharedBankMats.add(bank.rosePetal);

  function _disposeLiveGroup(grp) {
    if (!grp) return;
    grp.traverse((obj) => {
      if (obj.geometry && obj !== activeGlbHolder) obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        if (m && !sharedBankMats.has(m)) m.dispose();
      }
    });
  }

  function loadStage(stageId) {
    const resolved = STAGES[stageId] ? stageId : 'north_pole';
    if (currentStageId === resolved && activeBuilt) {
      _attachCachedVisuals(resolved);
      return resolved;
    }

    _disposeLiveGroup(activeBuilt);
    root.clear();
    activeUpdaters = [];
    activeBouncyPads = new Map();
    currentStageId = resolved;

    activeGlbHolder = new THREE.Group();
    activeGlbHolder.name = `SculptedStageGLB_${resolved}`;
    root.add(activeGlbHolder);

    let live;
    if (resolved === 'emerald_cliffs') {
      live = buildEmeraldCliffsLiveLayer(bank);
    } else if (resolved === 'cottontail_orchard') {
      live = buildCottontailLiveLayer(bank);
      activeBouncyPads = live.bouncyPads || new Map();
    } else if (resolved === 'valentine_sanctuary') {
      live = buildValentineLiveLayer(bank);
    } else {
      live = buildNorthPoleLiveLayer(bank);
    }

    root.add(live.group);
    activeBuilt = live.group;
    activeUpdaters = live.updaters || [];

    // Tune subtle shimmer per arena
    vistaMat.uniforms.uShimmerStrength.value = resolved === 'north_pole' ? 0.055 : 0.025;
    _attachCachedVisuals(resolved);
    return resolved;
  }

  function setMoodTint(moodName) {
    currentMood = moodName || 'aurora_twilight';
    const tint = MOOD_BACKDROP_TINT[currentMood] || MOOD_BACKDROP_TINT.aurora_twilight;
    vistaMat.uniforms.uTint.value.copy(tint);
  }

  function setLookDevStudio(active) {
    lookDevStudioActive = Boolean(active);
    studioGroup.visible = lookDevStudioActive;
    root.visible = !lookDevStudioActive;
    vistaMesh.visible = !lookDevStudioActive && Boolean(vistaMat.uniforms.uMap.value);
  }

  function triggerPlatformBounce(platformId) {
    const pad = activeBouncyPads.get(platformId);
    if (pad) pad.bounceT = 1.0;
  }

  function update(dt, simState, elapsedSec = 0, camera = null) {
    const safeDt = Math.min(Math.max(dt || 0.016, 0), 0.05);
    for (const wu of bank.windUpdaters) wu(elapsedSec);
    vistaMat.uniforms.uTime.value = elapsedSec;

    // Ray-locked panoramic parallax framing: centers vista squarely along camera's look ray so
    // ZERO backdrop edges or bottom sky gaps EVER peek out at any camera angle (vista, detail, or mobile)!
    if (camera && vistaMesh.visible) {
      camera.getWorldDirection(_camForward);
      const dist = 48.0;
      const aimX = camera.position.x + _camForward.x * dist;
      const aimY = camera.position.y + _camForward.y * dist;
      const aimZ = camera.position.z + _camForward.z * dist;
      // Subtle vertical framing polish per stage so castles/auroras/waterfalls frame above the deck!
      const yLift = currentStageId === 'emerald_cliffs' ? 0.65 : currentStageId === 'north_pole' ? 0.45 : 0.25;
      vistaMesh.position.set(aimX, aimY + yLift, Math.min(-24.0, aimZ));
      vistaMesh.lookAt(camera.position.x, camera.position.y + yLift * 0.25, camera.position.z);

      const trueDist = vistaMesh.position.distanceTo(camera.position);
      const halfH = Math.tan(THREE.MathUtils.degToRad((camera.fov || 40) * 0.5)) * trueDist;
      const aspect = Math.max(camera.aspect || 16 / 9, 0.45);
      const needH = halfH * 2.24;
      const needW = Math.max(needH * (16 / 9), halfH * 2.24 * aspect);
      const scaleFactor = Math.max(needH / 51.75, needW / 92.0);
      vistaMesh.scale.setScalar(scaleFactor);
    }

    if (!lookDevStudioActive) {
      for (const fn of activeUpdaters) fn(safeDt, simState, elapsedSec);
    }
  }

  return {
    preloadAll,
    loadStage,
    setMoodTint,
    setLookDevStudio,
    triggerPlatformBounce,
    update,
    getCurrentStageId: () => currentStageId || 'north_pole',
  };
}
