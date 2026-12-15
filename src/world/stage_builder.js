/**
 * Season's Beatings — AAA Stylized Tactile PBR Stage Builder (All 4 Holiday Arenas)
 *
 * Strictly aligned to `STAGES[id]` physics coordinates (`mainDeck`, `platforms`, ledges, hazards)
 * from `src/core/contracts.js`, using relative `./assets/textures/...` 4-map baked PBR stacks via
 * `loadBakedPBRMaterial`, `applyWorldSpaceWeathering`, `createPlanarPuddle`,
 * `scatterInstancedClutter`, and `enableWindFoliage`.
 *
 * Arenas:
 *  1. `north_pole`         — North Pole Rooftop Workshop (Plates 1 & 2: timber/slate eaves,
 *                            snow cornices, icicles, clockwork brass gears, crimson swags, bells,
 *                            dormer workshop, clockwork chimney, 3 hovering gilded sleigh platforms,
 *                            alpine village, distant castle, instanced pines, Aurora Borealis, snow,
 *                            Sleigh Express hazard)
 *  2. `emerald_cliffs`     — Emerald Pot-o'-Gold Cliffs (Plate 3: Giant's Causeway hex-basalt deck,
 *                            weathered oak timber frame, planar reflective rain puddles, twin
 *                            hammered-bronze fire braziers, twin bronze-cornered floating basalt
 *                            platforms, mossy ruins with pastel eggs, instanced four-leaf clovers,
 *                            stone cliff arches, animated waterfall & rainbow, Rainbow Surge hazard)
 *  3. `cottontail_orchard` — Cottontail Floating Orchard (Sunlit meadow & stone deck, giant lacquered
 *                            painted-egg monoliths, 2 bouncy clover mushroom side pads with squash-
 *                            and-bounce animation, elevated wooden orchard trellis, instanced blossom
 *                            trees/clovers/petals, Giant Bouncy Egg hazard)
 *  4. `valentine_sanctuary`— Valentine Cloud Sanctuary (Rose-quartz veined marble sky temple deck,
 *                            hammered rose-gold trim, fluted marble columns, gilded winged heart
 *                            monuments, 3 suspended rose-gold marble archway platforms, glowing heart
 *                            braziers, luminous sunlit pink-and-gold cloud sea, drifting rose petals,
 *                            animated vertical Rose Thermal Updraft ribbons)
 */

import * as THREE from 'three';
import { STAGES } from '../core/contracts.js';
import {
  loadBakedPBRMaterial,
  applyWorldSpaceWeathering,
  createPlanarPuddle,
  scatterInstancedClutter,
  enableWindFoliage,
} from '../rendering/aaa_render_kernel.js';

// ---------------------------------------------------------------------------
// Deterministic PRNG (Visual placement is 100% consistent across frames & clients)
// ---------------------------------------------------------------------------
function makeRng(seed = 2026) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

// ---------------------------------------------------------------------------
// Procedural Soft Gaussian Sprite Texture (Zero Black-Square Particle Cards)
// ---------------------------------------------------------------------------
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
// Shared Sculptural Geometry Generators (Reusable across props & instancing)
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

  // Center axle hole
  const hubHole = new THREE.Path();
  hubHole.absarc(0, 0, outerRadius * 0.2, 0, Math.PI * 2, true);
  shape.holes.push(hubHole);

  // 4 decorative cutout windows between spokes
  const windowCount = 4;
  for (let w = 0; w < windowCount; w++) {
    const ang = (w / windowCount) * Math.PI * 2 + 0.35;
    const wx = Math.cos(ang) * outerRadius * 0.48;
    const wy = Math.sin(ang) * outerRadius * 0.48;
    const hole = new THREE.Path();
    hole.absarc(wx, wy, outerRadius * 0.14, 0, Math.PI * 2, true);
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

function createSleighRunnerGeometry(width = 3.6) {
  const half = width * 0.5;
  const shape = new THREE.Shape();
  // Bottom curled sleigh blade profile spanning [-half - 0.32, +half + 0.32]
  shape.moveTo(-half - 0.12, -0.34);
  shape.lineTo(half + 0.12, -0.34);
  shape.quadraticCurveTo(half + 0.46, -0.34, half + 0.42, 0.04);
  shape.quadraticCurveTo(half + 0.38, 0.22, half + 0.2, 0.19);
  shape.quadraticCurveTo(half + 0.08, 0.16, half + 0.15, 0.04);
  shape.quadraticCurveTo(half + 0.28, 0.02, half + 0.26, -0.18);
  shape.quadraticCurveTo(half + 0.22, -0.25, half + 0.05, -0.25);
  shape.lineTo(-half - 0.05, -0.25);
  shape.quadraticCurveTo(-half - 0.22, -0.25, -half - 0.26, -0.18);
  shape.quadraticCurveTo(-half - 0.28, 0.02, -half - 0.15, 0.04);
  shape.quadraticCurveTo(-half - 0.08, 0.16, -half - 0.2, 0.19);
  shape.quadraticCurveTo(-half - 0.38, 0.22, -half - 0.42, 0.04);
  shape.quadraticCurveTo(-half - 0.46, -0.34, -half - 0.12, -0.34);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.045);
  return geo;
}

function createHeartGeometry(scale = 1.0, depth = 0.22) {
  const s = scale;
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.78 * s);
  shape.bezierCurveTo(0.85 * s, -0.22 * s, 1.08 * s, 0.45 * s, 0.55 * s, 0.85 * s);
  shape.bezierCurveTo(0.24 * s, 1.08 * s, 0.0, 0.78 * s, 0, 0.52 * s);
  shape.bezierCurveTo(0.0, 0.78 * s, -0.24 * s, 1.08 * s, -0.55 * s, 0.85 * s);
  shape.bezierCurveTo(-1.08 * s, 0.45 * s, -0.85 * s, -0.22 * s, 0, -0.78 * s);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.08 * s,
    bevelSize: 0.06 * s,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.center();
  return geo;
}

function createWingGeometry(side = 1, scale = 1.0) {
  const s = scale;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.55 * s * side, 0.75 * s, 1.65 * s * side, 1.45 * s, 2.35 * s * side, 1.35 * s);
  shape.bezierCurveTo(2.05 * s * side, 0.85 * s, 1.68 * s * side, 0.62 * s, 1.82 * s * side, 0.45 * s);
  shape.bezierCurveTo(1.45 * s * side, 0.28 * s, 1.25 * s * side, 0.14 * s, 1.38 * s * side, -0.08 * s);
  shape.bezierCurveTo(0.95 * s * side, -0.18 * s, 0.55 * s * side, -0.35 * s, 0.0, -0.42 * s);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.12 * s,
    bevelEnabled: true,
    bevelThickness: 0.04 * s,
    bevelSize: 0.03 * s,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.06 * s);
  return geo;
}

function createEggGeometry(radius = 1.0, heightScale = 1.38, segW = 24, segH = 18) {
  const geo = new THREE.SphereGeometry(radius, segW, segH);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = y / radius; // [-1, 1]
    // Taper upper hemisphere gently into classic sculpted egg silhouette
    const taper = 1.0 - 0.18 * Math.max(0, ny) - 0.06 * ny * ny;
    pos.setXYZ(i, x * taper, (y + radius) * heightScale * 0.5, z * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

function createCloverClusterGeometry() {
  // Single compact 4-leaf clover geometry (4 tilted oval leaves + tiny stem) for GPU instancing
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
    const stemH = 0.14;
    const leafLen = 0.17;
    const leafW = 0.095;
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

function createTieredPineCanopyGeometry() {
  // 3 stacked tapered evergreen tiers merged into 1 draw-call-ready BufferGeometry
  const tiers = [
    { y0: 1.0, h: 1.9, r: 1.35 },
    { y0: 2.15, h: 1.75, r: 1.05 },
    { y0: 3.25, h: 1.55, r: 0.72 },
  ];
  const segs = 7;
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  let vBase = 0;

  for (const tier of tiers) {
    const apexIdx = vBase;
    positions.push(0, tier.y0 + tier.h, 0);
    normals.push(0, 1, 0);
    // Subtle twilight-frosted upper tips blending to rich dark alpine evergreen needles below
    colors.push(0.46, 0.58, 0.70);
    vBase++;

    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(ca * tier.r, tier.y0, sa * tier.r);
      normals.push(ca * 0.82, 0.57, sa * 0.82);
      colors.push(0.09, 0.20, 0.22);
      vBase++;
    }

    for (let s = 0; s < segs; s++) {
      const i1 = apexIdx + 1 + s;
      const i2 = apexIdx + 1 + ((s + 1) % segs);
      indices.push(apexIdx, i2, i1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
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

/**
 * Curved ribbon arch with true polar UVs (`u = 0..1` along arc, `v = 0..1` inner-to-outer radius)
 * so rainbow spectral shaders form concentric curved ROYGBIV bands rather than planar stripes.
 */
function createArcRibbonGeometry(innerR = 4.6, outerR = 6.5, startAngle = 0.15, endAngle = Math.PI - 0.15, segs = 44) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = startAngle + (endAngle - startAngle) * t;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);

    // Inner vertex (v = 0)
    positions.push(ca * innerR, sa * innerR, 0);
    normals.push(0, 0, 1);
    uvs.push(t, 0);

    // Outer vertex (v = 1)
    positions.push(ca * outerR, sa * outerR, 0);
    normals.push(0, 0, 1);
    uvs.push(t, 1);

    if (i < segs) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// ---------------------------------------------------------------------------
// Custom NaN-Safe Stylized Shaders (Aurora, Waterfall, Rainbow, Flame, Updraft)
// ---------------------------------------------------------------------------
function createAuroraMaterial(hueShift = 0.0) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0.0 },
      uShift: { value: hueShift },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uShift;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float wave = sin(uv.x * 8.5 + uTime * 0.42 + uShift) * 2.4
                   + cos(uv.x * 16.0 - uTime * 0.28 + uShift * 1.7) * 1.1;
        p.z += wave;
        p.y += sin(uv.x * 5.0 + uTime * 0.25 + uShift) * 0.9 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uShift;
      varying vec2 vUv;

      float hash(float n) { return fract(sin(n) * 43758.5453); }
      float noise1(float x) {
        float i = floor(x);
        float f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(hash(i), hash(i + 1.0), f);
      }

      void main() {
        float x = vUv.x;
        float y = vUv.y;

        // Vertical curtain striations shimmering gracefully across sky
        float rays = noise1(x * 26.0 + uTime * 0.35 + uShift) * 0.55
                   + noise1(x * 58.0 - uTime * 0.52 + uShift * 2.1) * 0.45;
        float curtain = smoothstep(0.18, 0.95, rays);

        // Soft feathered edges on all 4 borders
        float edgeX = smoothstep(0.0, 0.16, x) * (1.0 - smoothstep(0.84, 1.0, x));
        float edgeY = smoothstep(0.0, 0.22, y) * pow(max(1.0 - y, 0.0001), 1.45);

        vec3 emerald = vec3(0.12, 0.96, 0.68);
        vec3 cyan = vec3(0.24, 0.76, 1.0);
        vec3 violet = vec3(0.68, 0.34, 0.98);

        vec3 band = mix(emerald, cyan, smoothstep(0.12, 0.52, y));
        band = mix(band, violet, smoothstep(0.42, 0.92, y + 0.16 * sin(x * 7.0 + uTime * 0.3)));

        float alpha = clamp(curtain * edgeX * edgeY * 0.78, 0.0, 0.85);
        vec3 col = clamp(band * (0.95 + curtain * 0.95), 0.0, 3.2);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createFlameMaterial(coreHex = '#fff2c2', midHex = '#ff8c24', tipHex = '#e11d48') {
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
        float sway = sin(uTime * 8.2 + uv.y * 5.2 + position.x * 4.0) * 0.08 * uv.y;
        p.x += sway;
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

        vec3 col = mix(uCore * 1.9, uMid * 1.45, smoothstep(0.08, 0.52, y));
        col = mix(col, uTip * 1.1, smoothstep(0.55, 0.95, y));
        gl_FragColor = vec4(clamp(col, 0.0, 3.5), mask * 0.92);
      }
    `,
  });
}

function createWaterfallMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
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

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 uv1 = vec2(vUv.x * 8.0, vUv.y * 3.5 + uTime * 1.65);
        vec2 uv2 = vec2(vUv.x * 16.0 + 1.3, vUv.y * 6.5 + uTime * 2.55);
        float streak = noise2(uv1) * 0.6 + noise2(uv2) * 0.4;
        float foam = smoothstep(0.45, 0.85, streak);

        float edgeX = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
        float mistBottom = smoothstep(0.0, 0.25, vUv.y);
        float crestFoam = smoothstep(0.82, 1.0, vUv.y);

        vec3 waterCol = vec3(0.62, 0.84, 0.94);
        vec3 foamCol = vec3(1.18, 1.24, 1.28);
        vec3 col = mix(waterCol, foamCol, clamp(foam * 0.78 + crestFoam * 0.65 + (1.0 - mistBottom) * 0.45, 0.0, 1.0));
        float alpha = clamp(edgeX * (0.48 + foam * 0.42) * smoothstep(0.0, 0.12, vUv.y), 0.0, 0.88);
        gl_FragColor = vec4(clamp(col, 0.0, 2.2), alpha);
      }
    `,
  });
}

function createRainbowArcMaterial(opacityScale = 0.56) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0.0 },
      uOpacity: { value: opacityScale },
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
      uniform float uOpacity;
      varying vec2 vUv;

      vec3 spectral(float t) {
        vec3 c0 = vec3(1.00, 0.28, 0.36);
        vec3 c1 = vec3(1.00, 0.68, 0.22);
        vec3 c2 = vec3(0.98, 0.96, 0.32);
        vec3 c3 = vec3(0.24, 0.92, 0.56);
        vec3 c4 = vec3(0.25, 0.72, 1.00);
        vec3 c5 = vec3(0.66, 0.38, 1.00);
        if (t < 0.2) return mix(c0, c1, t / 0.2);
        if (t < 0.4) return mix(c1, c2, (t - 0.2) / 0.2);
        if (t < 0.6) return mix(c2, c3, (t - 0.4) / 0.2);
        if (t < 0.8) return mix(c3, c4, (t - 0.6) / 0.2);
        return mix(c4, c5, (t - 0.8) / 0.2);
      }

      void main() {
        float endFade = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
        float bandFade = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.78, 1.0, vUv.y));
        float shimmer = 0.88 + 0.12 * sin(vUv.x * 14.0 - uTime * 2.8);
        vec3 col = spectral(clamp(vUv.y, 0.0, 1.0)) * 1.15 * shimmer;
        gl_FragColor = vec4(clamp(col, 0.0, 2.4), clamp(endFade * bandFade * uOpacity, 0.0, 0.85));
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
        vec3 rose = vec3(1.0, 0.55, 0.78);
        vec3 gold = vec3(1.15, 0.88, 0.62);
        vec3 col = mix(rose, gold, streak * 0.55) * (0.95 + 0.65 * streak);
        gl_FragColor = vec4(clamp(col, 0.0, 2.6), clamp(edgeX * edgeY * k * 0.72, 0.0, 0.85));
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// Shared Material Bank (Relative ./assets/textures/... URLs, Cached Once)
// ---------------------------------------------------------------------------
function createMaterialBank(renderer) {
  const bank = {};
  const windUpdaters = [];
  const softTex = createSoftSpriteTexture(128);

  const loadTexMat = (name, opts = {}, weathering = null, tintHex = null) => {
    const mat = loadBakedPBRMaterial(renderer, `./assets/textures/${name}`, opts);
    if (tintHex) {
      mat.color = new THREE.Color(tintHex);
    }
    if (weathering) {
      applyWorldSpaceWeathering(mat, weathering);
    }
    return mat;
  };

  // Architectural PBR stacks with calibrated mid-dark deck contrast (60-30-10 rule)
  bank.timberDeck = loadTexMat(
    'timber_planks',
    { repeatX: 5, repeatY: 2.2, metalness: 0.04, roughnessScale: 0.92, normalScale: 1.25 },
    { macroVariation: 0.18, groundDirtHeight: 0.65, groundDirtStrength: 0.12, rainStreakStrength: 0.16 },
    '#b89b80'
  );

  bank.timberTrim = loadTexMat(
    'timber_planks',
    { repeatX: 3, repeatY: 1, metalness: 0.05, roughnessScale: 0.86, normalScale: 1.15 },
    { macroVariation: 0.16, groundDirtHeight: 0.9, groundDirtStrength: 0.14, rainStreakStrength: 0.22 },
    '#8e6c50'
  );

  bank.slateRoof = loadTexMat(
    'slate_roof',
    { repeatX: 6, repeatY: 2.2, metalness: 0.08, roughnessScale: 0.82, normalScale: 1.35 },
    { macroVariation: 0.20, groundDirtHeight: 0.8, groundDirtStrength: 0.12, rainStreakStrength: 0.25 },
    '#8798b2'
  );

  bank.snowFur = loadTexMat(
    'snow_fur',
    { repeatX: 4, repeatY: 2, metalness: 0.02, roughnessScale: 0.88, normalScale: 0.95 },
    null,
    '#e4edf7'
  );

  bank.hexBasalt = loadTexMat(
    'hex_basalt',
    { repeatX: 4, repeatY: 2.5, metalness: 0.06, roughnessScale: 0.88, normalScale: 1.35 },
    {
      macroVariation: 0.20,
      groundDirtHeight: 0.9,
      groundDirtStrength: 0.14,
      rainStreakStrength: 0.24,
      wetFloorLevel: 0.06,
    },
    '#8c949e'
  );

  bank.hexBasaltCliff = loadTexMat(
    'hex_basalt',
    { repeatX: 2.5, repeatY: 4, metalness: 0.05, roughnessScale: 0.92, normalScale: 1.4 },
    { macroVariation: 0.22, groundDirtHeight: 1.2, groundDirtStrength: 0.18, rainStreakStrength: 0.28 },
    '#6c757e'
  );

  bank.orchardStone = loadTexMat(
    'hex_basalt',
    { repeatX: 4.5, repeatY: 2.2, metalness: 0.04, roughnessScale: 0.9, normalScale: 1.2 },
    { macroVariation: 0.18, groundDirtHeight: 0.7, groundDirtStrength: 0.12, rainStreakStrength: 0.18 },
    '#848c82'
  );

  bank.roseMarble = loadTexMat(
    'rose_marble',
    { repeatX: 4.5, repeatY: 2.2, metalness: 0.06, roughnessScale: 0.42, normalScale: 1.05, clearcoat: 0.28, clearcoatRoughness: 0.28 },
    { macroVariation: 0.14, groundDirtHeight: 0.55, groundDirtStrength: 0.10, rainStreakStrength: 0.12 },
    '#b58d9d'
  );

  bank.roseMarbleLight = loadTexMat(
    'rose_marble',
    { repeatX: 2, repeatY: 3, metalness: 0.05, roughnessScale: 0.36, normalScale: 0.9, clearcoat: 0.32, clearcoatRoughness: 0.24 },
    { macroVariation: 0.12, groundDirtHeight: 0.8, groundDirtStrength: 0.08, rainStreakStrength: 0.12 },
    '#d8bec9'
  );

  bank.brushedBrass = loadTexMat(
    'brushed_brass',
    { repeatX: 2, repeatY: 2, metalness: 0.86, roughnessScale: 0.32, normalScale: 1.0, clearcoat: 0.25 },
    null,
    '#ecc67c'
  );

  bank.hammeredBronze = loadTexMat(
    'brushed_brass',
    { repeatX: 2, repeatY: 2, metalness: 0.82, roughnessScale: 0.42, normalScale: 1.15, clearcoat: 0.15 },
    null,
    '#c68952'
  );

  bank.roseGold = loadTexMat(
    'rose_gold',
    { repeatX: 2, repeatY: 2, metalness: 0.86, roughnessScale: 0.28, normalScale: 0.95, clearcoat: 0.38 },
    null,
    '#f0b5ab'
  );

  bank.velvetCrimson = loadTexMat(
    'velvet_crimson',
    { repeatX: 3, repeatY: 1, metalness: 0.04, roughnessScale: 0.9, normalScale: 1.0 },
    null,
    '#cc223c'
  );

  bank.easterEggPaint = loadTexMat(
    'easter_egg_paint',
    { repeatX: 2, repeatY: 2, metalness: 0.06, roughnessScale: 0.24, normalScale: 0.9, clearcoat: 0.92, clearcoatRoughness: 0.12 },
    null,
    '#ffffff'
  );

  bank.emeraldTweed = loadTexMat(
    'emerald_tweed',
    { repeatX: 3, repeatY: 3, metalness: 0.03, roughnessScale: 0.84, normalScale: 1.05 },
    null,
    '#34b86a'
  );

  // Shared lit PBR utility materials (ZERO MeshBasicMaterial on any solid!)
  bank.darkIron = new THREE.MeshStandardMaterial({
    color: '#2d3440',
    metalness: 0.78,
    roughness: 0.44,
  });

  bank.icicle = new THREE.MeshPhysicalMaterial({
    color: '#cdeeff',
    roughness: 0.12,
    metalness: 0.02,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.84,
  });

  bank.lanternGlow = new THREE.MeshStandardMaterial({
    color: '#ffdf9e',
    emissive: new THREE.Color('#ffaa38'),
    emissiveIntensity: 2.35,
    roughness: 0.25,
    metalness: 0.05,
  });

  bank.windowGlow = new THREE.MeshStandardMaterial({
    color: '#ffe5ad',
    emissive: new THREE.Color('#ffa834'),
    emissiveIntensity: 1.95,
    roughness: 0.3,
    metalness: 0.05,
  });

  bank.roseCrystalGlow = new THREE.MeshPhysicalMaterial({
    color: '#ffb5d2',
    emissive: new THREE.Color('#f472b6'),
    emissiveIntensity: 1.55,
    roughness: 0.14,
    metalness: 0.12,
    clearcoat: 0.9,
  });

  bank.hoverGoldGlow = new THREE.MeshStandardMaterial({
    color: '#ffe38c',
    emissive: new THREE.Color('#f59e0b'),
    emissiveIntensity: 2.45,
    roughness: 0.2,
    metalness: 0.3,
    transparent: true,
    opacity: 0.88,
  });

  bank.plasterWarm = new THREE.MeshStandardMaterial({
    color: '#a49480',
    roughness: 0.9,
    metalness: 0.02,
  });

  bank.alpineRock = new THREE.MeshStandardMaterial({
    color: '#34425a',
    roughness: 0.92,
    metalness: 0.04,
  });

  bank.alpineSnow = new THREE.MeshStandardMaterial({
    color: '#93abc9',
    roughness: 0.84,
    metalness: 0.02,
  });

  bank.meadowGrass = new THREE.MeshStandardMaterial({
    color: '#4f7c3c',
    roughness: 0.88,
    metalness: 0.02,
  });

  bank.emeraldTurf = new THREE.MeshStandardMaterial({
    color: '#4e7a3a',
    roughness: 0.88,
    metalness: 0.02,
  });

  bank.barkDark = new THREE.MeshStandardMaterial({
    color: '#4d3728',
    roughness: 0.94,
    metalness: 0.02,
  });

  bank.cloudPuff = new THREE.MeshStandardMaterial({
    color: '#ffdce6',
    emissive: new THREE.Color('#d9688a'),
    emissiveIntensity: 0.22,
    roughness: 0.96,
    metalness: 0.0,
  });

  // Wind-animated foliage materials
  const pineCanopyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.02,
  });
  const pineWind = enableWindFoliage(pineCanopyMat, { windSpeed: 1.25, windStrength: 0.16 });
  bank.pineCanopy = pineWind.material;
  windUpdaters.push(pineWind.updateWind);

  const cloverMat = new THREE.MeshStandardMaterial({
    color: '#34a853',
    roughness: 0.72,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const cloverWind = enableWindFoliage(cloverMat, { windSpeed: 2.1, windStrength: 0.22 });
  bank.cloverLeaf = cloverWind.material;
  windUpdaters.push(cloverWind.updateWind);

  const orchardCanopyMat = new THREE.MeshStandardMaterial({
    color: '#f9b8d0',
    roughness: 0.78,
    metalness: 0.02,
  });
  const orchardWind = enableWindFoliage(orchardCanopyMat, { windSpeed: 1.65, windStrength: 0.24 });
  bank.blossomCanopy = orchardWind.material;
  windUpdaters.push(orchardWind.updateWind);

  const emeraldCanopyMat = new THREE.MeshStandardMaterial({
    color: '#4c8c38',
    roughness: 0.82,
    metalness: 0.02,
  });
  const emeraldWind = enableWindFoliage(emeraldCanopyMat, { windSpeed: 1.5, windStrength: 0.22 });
  bank.emeraldCanopy = emeraldWind.material;
  windUpdaters.push(emeraldWind.updateWind);

  bank.softSpriteTex = softTex;
  bank.updateWind = (elapsedSec) => {
    for (let i = 0; i < windUpdaters.length; i++) {
      windUpdaters[i](elapsedSec);
    }
  };

  return bank;
}

// ---------------------------------------------------------------------------
// Shared Prop Builders
// ---------------------------------------------------------------------------
function buildLantern(mats, { scale = 1.0, hanging = true } = {}) {
  const g = new THREE.Group();
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2 * scale, 0.16 * scale, 6), mats.darkIron);
  cap.position.y = 0.22 * scale;
  g.add(cap);

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.09 * scale, 0.24 * scale, 6), mats.lanternGlow);
  core.position.y = 0.04 * scale;
  g.add(core);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * scale, 0.11 * scale, 0.06 * scale, 6), mats.darkIron);
  base.position.y = -0.1 * scale;
  g.add(base);

  if (hanging) {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.016 * scale, 0.016 * scale, 0.28 * scale, 5), mats.darkIron);
    chain.position.y = 0.42 * scale;
    g.add(chain);
  }
  return g;
}

function buildSleighPlatform(width, mats, runnerGeo) {
  const root = new THREE.Group();
  const depth = 1.38;

  // Walkable top oak deck strictly flush at local y = 0.0
  const deckGeo = new THREE.BoxGeometry(width, 0.16, depth);
  const deck = new THREE.Mesh(deckGeo, mats.timberDeck);
  deck.position.y = -0.08;
  deck.receiveShadow = true;
  deck.castShadow = true;
  root.add(deck);

  // Carved sleigh side skirt rails & crimson velvet trim tucked cleanly at/below y = 0
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(width - 0.12, 0.12, depth - 0.16), mats.velvetCrimson);
  skirt.position.y = -0.2;
  skirt.castShadow = true;
  root.add(skirt);

  // Subtle brass fascia border strips along front & back edges
  const trimGeo = new THREE.BoxGeometry(width + 0.04, 0.055, 0.06);
  for (const s of [-1, 1]) {
    const trim = new THREE.Mesh(trimGeo, mats.brushedBrass);
    trim.position.set(0, -0.05, s * (depth * 0.5));
    root.add(trim);
  }

  // Light snow trim dusted gently along back rim & ends (below fighter foot plane)
  const snowStrip = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.05, 0.22), mats.snowFur);
  snowStrip.position.set(0, -0.018, -depth * 0.42);
  root.add(snowStrip);

  // Sculpted curled golden sleigh runners along front & rear bottom
  const frontRunner = new THREE.Mesh(runnerGeo, mats.brushedBrass);
  frontRunner.position.set(0, -0.18, depth * 0.42);
  frontRunner.castShadow = true;
  root.add(frontRunner);

  const backRunner = new THREE.Mesh(runnerGeo, mats.brushedBrass);
  backRunner.position.set(0, -0.18, -depth * 0.42);
  root.add(backRunner);

  // Vertical brass struts linking deck to runners
  const strutGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.34, 6);
  for (const sx of [-width * 0.34, 0, width * 0.34]) {
    for (const sz of [-depth * 0.42, depth * 0.42]) {
      const strut = new THREE.Mesh(strutGeo, mats.brushedBrass);
      strut.position.set(sx, -0.32, sz);
      root.add(strut);
    }
  }

  // 3 concentric glowing golden magic hover rings underneath (Plate 2 signature!)
  const hoverRings = [];
  const ringSpecs = [
    { r: width * 0.29, tube: 0.036, y: -0.58 },
    { r: width * 0.20, tube: 0.028, y: -0.80 },
    { r: width * 0.12, tube: 0.022, y: -0.99 },
  ];
  for (const rs of ringSpecs) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rs.r, rs.tube, 8, 28), mats.hoverGoldGlow);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = rs.y;
    root.add(ring);
    hoverRings.push({ mesh: ring, baseY: rs.y });
  }

  return { group: root, hoverRings };
}

function buildFireBrazier(mats, flameMat) {
  const g = new THREE.Group();

  // Carved square bronze pedestal base
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 1.18), mats.hammeredBronze);
  plinth.position.y = 0.12;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  g.add(plinth);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.46, 0.28, 8), mats.hammeredBronze);
  neck.position.y = 0.36;
  neck.castShadow = true;
  g.add(neck);

  // Wide hammered bronze fire bowl
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.64, 0.34, 0.38, 12, 1, false),
    mats.hammeredBronze
  );
  bowl.position.y = 0.66;
  bowl.castShadow = true;
  g.add(bowl);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.055, 8, 18), mats.brushedBrass);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.85;
  g.add(rim);

  // Glowing charred ember mound
  const emberMat = new THREE.MeshStandardMaterial({
    color: '#4a1b0e',
    emissive: new THREE.Color('#ff5a14'),
    emissiveIntensity: 2.1,
    roughness: 0.78,
  });
  const coals = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), emberMat);
  coals.scale.set(1.0, 0.35, 1.0);
  coals.position.y = 0.82;
  g.add(coals);

  // Crossed 3D custom-shader flame tongues
  const flameGeo = new THREE.PlaneGeometry(0.95, 1.35, 4, 8);
  flameGeo.translate(0, 0.64, 0);
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.y = 0.78;
    f.rotation.y = (i * Math.PI) / 3;
    g.add(f);
  }

  return g;
}

// ---------------------------------------------------------------------------
// Hazard Cycle Resolver (Syncs cleanly with simState.hazard or simState.frame)
// ---------------------------------------------------------------------------
function resolveHazardState(stageId, simState) {
  const cfg = STAGES[stageId]?.hazard;
  if (!cfg || !simState) {
    // Keep Look-Dev screenshots cleanly composed when simState is null
    return { phase: 'idle', progress: 0, x: -24, y: cfg ? cfg.y : 2, direction: 1, hasSimY: false };
  }

  if (simState.hazardsOn === false || simState.hazardsEnabled === false) {
    return { phase: 'idle', progress: 0, x: -24, y: cfg.y, direction: 1, hasSimY: false };
  }

  const h = simState.hazard;
  if (h && typeof h === 'object') {
    const dir = h.direction === -1 || h.dir === -1 ? -1 : 1;
    const isActive = h.active === true || h.state === 'active' || h.phase === 'active';
    const isWarning = h.warning === true || h.state === 'warning' || h.phase === 'warning';
    let progress = Number.isFinite(h.progress) ? THREE.MathUtils.clamp(h.progress, 0, 1) : 0;

    if (!Number.isFinite(h.progress) && Number.isFinite(h.timer)) {
      const denom = isActive ? Math.max(cfg.activeFrames, 1) : Math.max(cfg.warningFrames, 1);
      // simulation.js increments hz.timer upward from 0 -> activeFrames / warningFrames
      progress = THREE.MathUtils.clamp(h.timer / denom, 0, 1);
    }

    const x = Number.isFinite(h.x) ? h.x : THREE.MathUtils.lerp(-14 * dir, 14 * dir, progress);
    const hasSimY = Number.isFinite(h.y);
    const y = hasSimY ? h.y : cfg.y;
    return {
      phase: isActive ? 'active' : isWarning ? 'warning' : 'idle',
      progress,
      x,
      y,
      direction: dir,
      hasSimY,
    };
  }

  const frame =
    typeof simState.frame === 'number'
      ? simState.frame
      : typeof simState.tick === 'number'
        ? simState.tick
        : -1;
  if (frame < 0) {
    return { phase: 'idle', progress: 0, x: -24, y: cfg.y, direction: 1, hasSimY: false };
  }

  const period = Math.max(cfg.periodFrames || 500, 60);
  const warnLen = cfg.warningFrames || 60;
  const actLen = cfg.activeFrames || 80;
  const cycleIdx = Math.floor(frame / period);
  const local = frame % period;
  const dir = cycleIdx % 2 === 0 ? 1 : -1;
  const warnStart = Math.max(0, period - warnLen - actLen);
  const actStart = period - actLen;

  if (local >= actStart) {
    const progress = THREE.MathUtils.clamp((local - actStart) / Math.max(actLen, 1), 0, 1);
    const x = THREE.MathUtils.lerp(-14.5 * dir, 14.5 * dir, progress);
    return { phase: 'active', progress, x, y: cfg.y, direction: dir, hasSimY: false };
  }
  if (local >= warnStart) {
    const progress = THREE.MathUtils.clamp((local - warnStart) / Math.max(warnLen, 1), 0, 1);
    return { phase: 'warning', progress, x: -14.5 * dir, y: cfg.y, direction: dir, hasSimY: false };
  }
  return { phase: 'idle', progress: 0, x: -24, y: cfg.y, direction: dir, hasSimY: false };
}

// ===========================================================================
// STAGE 1: NORTH POLE ROOFTOP WORKSHOP (Matches Plates 1 & 2!)
// ===========================================================================
function buildNorthPoleStage(mats) {
  const stageCfg = STAGES.north_pole;
  const { mainDeck, platforms } = stageCfg;
  const deckW = mainDeck.maxX - mainDeck.minX; // 15.6m
  const deckD = mainDeck.depth;                // 4.8m
  const group = new THREE.Group();
  group.name = 'stage_north_pole';
  const rng = makeRng(1225);

  const animatedGears = [];
  const swayingBells = [];
  const hoverRingSets = [];
  const auroraMats = [];

  // 1. Main Walkable Timber Deck (top strictly flush at y = mainDeck.topY = 0.0)
  const topSlab = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.24, deckD), mats.timberDeck);
  topSlab.position.set(0, mainDeck.topY - 0.12, 0);
  topSlab.receiveShadow = true;
  topSlab.castShadow = true;
  group.add(topSlab);

  // Subtle dark oak structural bay dividers matching Plate 2's 3-bay rooftop plank floor
  const divGeo = new THREE.BoxGeometry(0.24, 0.25, deckD + 0.08);
  for (const dx of [-3.15, 3.15, -deckW * 0.5 + 0.14, deckW * 0.5 - 0.14]) {
    const beam = new THREE.Mesh(divGeo, mats.timberTrim);
    beam.position.set(dx, mainDeck.topY - 0.122, 0);
    beam.receiveShadow = true;
    group.add(beam);
  }

  // Front & back timber edge rails
  const edgeBeamGeo = new THREE.BoxGeometry(deckW + 0.2, 0.24, 0.26);
  for (const sz of [-deckD * 0.5, deckD * 0.5]) {
    const eb = new THREE.Mesh(edgeBeamGeo, mats.timberTrim);
    eb.position.set(0, mainDeck.topY - 0.13, sz);
    eb.castShadow = true;
    eb.receiveShadow = true;
    group.add(eb);
  }

  // 2. Front 3-Bay Sloped Bavarian Slate Roof Eaves (Signature Plate 1 silhouette!)
  const eaveBays = [
    { x: -5.35, w: 4.9, zOff: 0.0 },
    { x: 0.0, w: 5.5, zOff: 0.24 },
    { x: 5.35, w: 4.9, zOff: 0.0 },
  ];
  for (const bay of eaveBays) {
    const eave = new THREE.Mesh(new THREE.BoxGeometry(bay.w, 0.22, 1.55), mats.slateRoof);
    eave.position.set(bay.x, -0.62, deckD * 0.5 + 0.34 + bay.zOff);
    eave.rotation.x = 0.62;
    eave.castShadow = true;
    eave.receiveShadow = true;
    group.add(eave);

    // Sculpted snow cornice pillow along upper & lower roof eave
    const snowCap = new THREE.Mesh(new THREE.BoxGeometry(bay.w - 0.18, 0.16, 0.52), mats.snowFur);
    snowCap.position.set(bay.x, -0.18, deckD * 0.5 + 0.16 + bay.zOff * 0.5);
    snowCap.rotation.x = 0.32;
    snowCap.receiveShadow = true;
    group.add(snowCap);

    const snowLip = new THREE.Mesh(new THREE.BoxGeometry(bay.w * 0.84, 0.15, 0.34), mats.snowFur);
    snowLip.position.set(bay.x, -1.04, deckD * 0.5 + 0.94 + bay.zOff);
    group.add(snowLip);
  }

  // Sculpted snow drifts tucked safely on rear & outer deck edges (outside fighter z=0 lane)
  const driftGeo = new THREE.SphereGeometry(0.65, 10, 8);
  const driftCoords = [
    [-7.1, -0.02, -2.05, 1.4, 0.28, 0.75],
    [-4.4, -0.02, -2.15, 1.6, 0.24, 0.65],
    [4.6, -0.02, -2.15, 1.6, 0.24, 0.65],
    [7.1, -0.02, -2.05, 1.4, 0.28, 0.75],
    [-7.2, -0.04, 2.25, 1.1, 0.22, 0.55],
    [7.2, -0.04, 2.25, 1.1, 0.22, 0.55],
  ];
  for (const [x, y, z, sx, sy, sz] of driftCoords) {
    const d = new THREE.Mesh(driftGeo, mats.snowFur);
    d.position.set(x, y, z);
    d.scale.set(sx, sy, sz);
    d.receiveShadow = true;
    group.add(d);
  }

  // 3. Instanced Hanging Icicles & Warm Fairy String Lights (2 ultra-lean draw calls!)
  const icicleGeo = new THREE.ConeGeometry(0.065, 0.68, 5);
  icicleGeo.rotateX(Math.PI);
  const icicleCount = 46;
  const icicleInst = new THREE.InstancedMesh(icicleGeo, mats.icicle, icicleCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < icicleCount; i++) {
    const t = i / (icicleCount - 1);
    const ix = THREE.MathUtils.lerp(-7.6, 7.6, t) + (rng() - 0.5) * 0.16;
    const isCenter = Math.abs(ix) < 2.75;
    const iz = deckD * 0.5 + (isCenter ? 1.24 : 1.0);
    const sc = 0.55 + rng() * 1.1;
    dummy.position.set(ix, -1.26 - sc * 0.14, iz);
    dummy.rotation.set(0, rng() * Math.PI, (rng() - 0.5) * 0.08);
    dummy.scale.set(0.75 + rng() * 0.5, sc, 0.75 + rng() * 0.5);
    dummy.updateMatrix();
    icicleInst.setMatrixAt(i, dummy.matrix);
  }
  icicleInst.instanceMatrix.needsUpdate = true;
  group.add(icicleInst);

  const bulbGeo = new THREE.SphereGeometry(0.055, 6, 6);
  const bulbPositions = [];
  for (let i = 0; i < 34; i++) {
    const bx = THREE.MathUtils.lerp(-7.5, 7.5, i / 33);
    const bz = deckD * 0.5 + (Math.abs(bx) < 2.75 ? 1.15 : 0.92);
    bulbPositions.push([bx, -1.16, bz]);
  }
  const bulbInst = new THREE.InstancedMesh(bulbGeo, mats.lanternGlow, bulbPositions.length);
  for (let i = 0; i < bulbPositions.length; i++) {
    dummy.position.set(bulbPositions[i][0], bulbPositions[i][1], bulbPositions[i][2]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
  }
  bulbInst.instanceMatrix.needsUpdate = true;
  group.add(bulbInst);

  // 4. Under-Deck Workshop Hull, Masonry Core, Corbels, Rotating Brass Gears, Ribbon Swags & Bells
  const underHull = new THREE.Mesh(
    new THREE.BoxGeometry(deckW - 1.2, 1.9, deckD - 0.7),
    mats.hexBasaltCliff
  );
  underHull.position.set(0, -1.22, -0.05);
  underHull.castShadow = true;
  underHull.receiveShadow = true;
  group.add(underHull);

  // Angled heavy timber corbel brackets supporting the overhanging deck
  const corbelGeo = new THREE.BoxGeometry(0.32, 1.15, 0.42);
  for (const cx of [-6.6, -3.4, 0, 3.4, 6.6]) {
    const corbel = new THREE.Mesh(corbelGeo, mats.timberTrim);
    corbel.position.set(cx, -1.1, deckD * 0.5 - 0.15);
    corbel.rotation.x = -0.45;
    group.add(corbel);
  }

  // Craggy tapered floating rocky spire underneath the masonry workshop
  const rockSpire = new THREE.Mesh(new THREE.ConeGeometry(5.6, 4.6, 8), mats.alpineRock);
  rockSpire.rotation.x = Math.PI;
  rockSpire.scale.set(1.22, 1.0, 0.52);
  rockSpire.position.set(0, -4.2, -0.1);
  group.add(rockSpire);

  // Floating snow-capped rocky fragments flanking the lower island (Plate 2 detail!)
  const chunkGeo = new THREE.DodecahedronGeometry(0.65, 0);
  const chunkCoords = [
    [-7.8, -3.4, 0.4, 1.15],
    [7.9, -3.1, 0.6, 1.25],
    [-5.6, -4.9, -0.8, 0.85],
    [6.1, -4.6, -0.6, 0.95],
  ];
  for (const [cx, cy, cz, cs] of chunkCoords) {
    const chunk = new THREE.Mesh(chunkGeo, mats.alpineRock);
    chunk.position.set(cx, cy, cz);
    chunk.scale.set(cs, cs * 0.85, cs);
    chunk.rotation.set(cx, cy, cz);
    group.add(chunk);
  }

  // Interlocking Rotating Brass Clockwork Gears embedded on front underside
  const gearBigGeo = createGearGeometry(1.18, 16, 0.16);
  const gearMedGeo = createGearGeometry(0.76, 12, 0.14);
  const gearSpecs = [
    { geo: gearBigGeo, x: 2.35, y: -2.05, z: deckD * 0.5 - 0.15, speed: 0.35 },
    { geo: gearMedGeo, x: 0.72, y: -2.35, z: deckD * 0.5 - 0.2, speed: -0.54 },
    { geo: gearMedGeo, x: 4.15, y: -1.65, z: deckD * 0.5 - 0.2, speed: -0.52 },
    { geo: gearBigGeo, x: -3.2, y: -2.15, z: deckD * 0.5 - 0.16, speed: -0.32 },
    { geo: gearMedGeo, x: -1.65, y: -1.7, z: deckD * 0.5 - 0.22, speed: 0.52 },
  ];
  for (const gs of gearSpecs) {
    const gear = new THREE.Mesh(gs.geo, mats.brushedBrass);
    gear.position.set(gs.x, gs.y, gs.z);
    gear.castShadow = true;
    group.add(gear);
    animatedGears.push({ mesh: gear, speed: gs.speed });
  }

  // Draped Festive Crimson Velvet Ribbon Swags across front skirt (Plate 2 signature!)
  const swagAnchors = [-7.2, -3.6, 0.0, 3.6, 7.2];
  for (let i = 0; i < swagAnchors.length - 1; i++) {
    const x0 = swagAnchors[i];
    const x1 = swagAnchors[i + 1];
    const xm = (x0 + x1) * 0.5;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(x0, -1.18, deckD * 0.5 + 0.15),
      new THREE.Vector3(xm, -2.05, deckD * 0.5 + 0.36),
      new THREE.Vector3(x1, -1.18, deckD * 0.5 + 0.15)
    );
    const swag = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.13, 6, false), mats.velvetCrimson);
    group.add(swag);
  }

  // 4 Hanging Brushed-Brass Bells suspended beneath the eaves
  const bellGeo = new THREE.ConeGeometry(0.28, 0.48, 12);
  for (const bx of [-6.3, -2.15, 2.15, 6.3]) {
    const bellPivot = new THREE.Group();
    bellPivot.position.set(bx, -1.35, deckD * 0.5 + 0.35);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 5), mats.darkIron);
    chain.position.y = -0.36;
    bellPivot.add(chain);
    const bell = new THREE.Mesh(bellGeo, mats.brushedBrass);
    bell.position.y = -0.84;
    bell.castShadow = true;
    bellPivot.add(bell);
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), mats.brushedBrass);
    clapper.position.y = -1.1;
    bellPivot.add(clapper);
    group.add(bellPivot);
    swayingBells.push({ pivot: bellPivot, phase: bx * 0.9 });
  }

  // 4 Hanging Warm Amber Eave Lanterns along the front apron (Plate 1!)
  for (const lx of [-6.8, -2.55, 2.55, 6.8]) {
    const lantern = buildLantern(mats, { scale: 1.05, hanging: true });
    lantern.position.set(lx, -1.62, deckD * 0.5 + 0.85);
    group.add(lantern);
  }

  // 5. Rear Wooden Guard Railings, Corner Lamp Posts & Cozy Workshop Gable Dormer (Plate 2!)
  const rearZ = -deckD * 0.5 + 0.12;
  const railSpans = [
    { minX: -7.5, maxX: -3.2 },
    { minX: 2.3, maxX: 7.5 },
  ];
  const postGeo = new THREE.BoxGeometry(0.18, 1.05, 0.18);
  const balusterGeo = new THREE.CylinderGeometry(0.04, 0.045, 0.82, 6);
  for (const span of railSpans) {
    const w = span.maxX - span.minX;
    const mid = (span.minX + span.maxX) * 0.5;
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.16), mats.timberTrim);
    topRail.position.set(mid, 0.92, rearZ);
    group.add(topRail);

    const botRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.14), mats.timberTrim);
    botRail.position.set(mid, 0.16, rearZ);
    group.add(botRail);

    const count = Math.max(3, Math.floor(w / 0.58));
    for (let i = 0; i <= count; i++) {
      const x = THREE.MathUtils.lerp(span.minX, span.maxX, i / count);
      const isEnd = i === 0 || i === count;
      const piece = new THREE.Mesh(isEnd ? postGeo : balusterGeo, mats.timberTrim);
      piece.position.set(x, isEnd ? 0.52 : 0.54, rearZ);
      group.add(piece);
    }
  }

  // 3 Tall Rear Corner Lamp Posts with glowing hanging glass lanterns
  for (const px of [-7.35, 2.35, 7.35]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.55, 0.24), mats.timberTrim);
    post.position.set(px, 1.25, rearZ);
    post.castShadow = true;
    group.add(post);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.1), mats.timberTrim);
    arm.position.set(px + (px > 0 ? -0.26 : 0.26), 2.38, rearZ + 0.08);
    group.add(arm);

    const lantern = buildLantern(mats, { scale: 0.95, hanging: true });
    lantern.position.set(px + (px > 0 ? -0.52 : 0.52), 1.92, rearZ + 0.08);
    group.add(lantern);
  }

  // Cozy Peaked Workshop Gable Dormer in rear midground (Plate 2!)
  const dormer = new THREE.Group();
  dormer.position.set(-0.55, 0.0, -3.85);
  const dormerWall = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.15, 2.6), mats.plasterWarm);
  dormerWall.position.y = 1.05;
  dormerWall.receiveShadow = true;
  dormer.add(dormerWall);

  // Peaked gable triangle wall
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-2.35, 0);
  gableShape.lineTo(2.35, 0);
  gableShape.lineTo(0, 2.25);
  gableShape.closePath();
  const gableMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(gableShape, { depth: 2.55, bevelEnabled: false }),
    mats.plasterWarm
  );
  gableMesh.position.set(0, 2.1, -1.28);
  dormer.add(gableMesh);

  // Half-timbered Tudor oak cross beams on gable front
  for (const [bx, by, bw, bh, rz] of [
    [0, 2.12, 4.7, 0.16, 0],
    [-1.1, 1.05, 0.16, 2.15, 0],
    [1.1, 1.05, 0.16, 2.15, 0],
    [-0.65, 2.9, 1.9, 0.14, 0.82],
    [0.65, 2.9, 1.9, 0.14, -0.82],
  ]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.16), mats.timberTrim);
    t.position.set(bx, by, 1.32);
    t.rotation.z = rz;
    dormer.add(t);
  }

  // Arched wooden workshop door + warm hanging gable lantern
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.55, 0.12), mats.timberDeck);
  door.position.set(0, 0.78, 1.34);
  dormer.add(door);

  const dormerLantern = buildLantern(mats, { scale: 1.05, hanging: true });
  dormerLantern.position.set(0, 3.18, 1.58);
  dormer.add(dormerLantern);

  // Steep dual-pitch snow-dusted slate dormer roofs
  for (const s of [-1, 1]) {
    const rPlane = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.24, 3.3), mats.slateRoof);
    rPlane.position.set(s * 1.28, 3.12, 0.02);
    rPlane.rotation.z = -s * 0.78;
    rPlane.castShadow = true;
    dormer.add(rPlane);

    const snowSlope = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 2.9), mats.snowFur);
    snowSlope.position.set(s * 1.35, 3.28, 0.1);
    snowSlope.rotation.z = -s * 0.78;
    dormer.add(snowSlope);
  }
  group.add(dormer);

  // Tall Brick-and-Brass Clockwork Chimney Smokestack behind left dormer (Plate 2!)
  const chimney = new THREE.Group();
  chimney.position.set(-3.4, 0.0, -4.9);
  const stackBase = new THREE.Mesh(new THREE.BoxGeometry(1.45, 5.2, 1.45), mats.hexBasaltCliff);
  stackBase.position.y = 2.6;
  chimney.add(stackBase);
  const brassPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 2.6, 12), mats.brushedBrass);
  brassPipe.position.y = 6.2;
  chimney.add(brassPipe);
  const brassCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.56, 0.45, 12), mats.brushedBrass);
  brassCrown.position.y = 7.6;
  chimney.add(brassCrown);
  const chimneyGear = new THREE.Mesh(gearBigGeo, mats.brushedBrass);
  chimneyGear.position.set(0.75, 4.3, 0.68);
  chimney.add(chimneyGear);
  animatedGears.push({ mesh: chimneyGear, speed: 0.48 });
  group.add(chimney);

  // Soft curling chimney steam wisps rising into the Aurora twilight sky (Plate 2 detail!)
  const steamCount = 22;
  const steamPos = new Float32Array(steamCount * 3);
  const steamPhase = new Float32Array(steamCount);
  for (let i = 0; i < steamCount; i++) {
    const t = i / steamCount;
    steamPhase[i] = t;
    steamPos[i * 3 + 0] = -3.4 + t * 2.2;
    steamPos[i * 3 + 1] = 7.9 + t * 6.5;
    steamPos[i * 3 + 2] = -4.9 - t * 1.4;
  }
  const steamGeo = new THREE.BufferGeometry();
  steamGeo.setAttribute('position', new THREE.BufferAttribute(steamPos, 3));
  const steamPoints = new THREE.Points(
    steamGeo,
    new THREE.PointsMaterial({
      size: 1.55,
      color: '#cbdcf0',
      map: mats.softSpriteTex,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.NormalBlending,
    })
  );
  steamPoints.frustumCulled = false;
  group.add(steamPoints);

  // 3 Warm Workshop Point Lights (lean count, no shadow map overhead, cozy golden glow)
  const warmLightPositions = [
    [-0.55, 3.0, -2.0, 5.2, 12.0],
    [-6.6, 1.9, -1.6, 3.4, 9.5],
    [6.6, 1.9, -1.6, 3.4, 9.5],
  ];
  for (const [lx, ly, lz, lint, ldist] of warmLightPositions) {
    const pt = new THREE.PointLight('#ffb14a', lint, ldist, 1.8);
    pt.position.set(lx, ly, lz);
    group.add(pt);
  }

  // 6. 3 Hovering Gilded Wooden Sleigh Platforms (Exact STAGES.north_pole.platforms alignment!)
  const runnerGeoCache = new Map();
  for (const plat of platforms) {
    const w = plat.maxX - plat.minX;
    const cx = (plat.minX + plat.maxX) * 0.5;
    const rKey = w.toFixed(2);
    if (!runnerGeoCache.has(rKey)) {
      runnerGeoCache.set(rKey, createSleighRunnerGeometry(w));
    }
    const built = buildSleighPlatform(w, mats, runnerGeoCache.get(rKey));
    built.group.position.set(cx, plat.y, 0);
    group.add(built.group);
    hoverRingSets.push({ rings: built.hoverRings, phase: cx * 0.7 + plat.y });
  }

  // 7. Cozy Bavarian Toyshop Village Houses & Left Clock Tower Spire (Plate 1!)
  const villageGroup = new THREE.Group();
  const houseSpecs = [
    { x: -12.8, y: -3.2, z: -12.0, w: 3.4, h: 3.2, d: 3.2, rotY: 0.25 },
    { x: -8.2, y: -3.5, z: -14.5, w: 3.1, h: 2.9, d: 2.8, rotY: 0.14 },
    { x: -3.6, y: -3.8, z: -17.5, w: 3.0, h: 2.6, d: 2.8, rotY: 0.04 },
    { x: 4.5, y: -3.6, z: -16.8, w: 3.2, h: 2.9, d: 2.9, rotY: -0.08 },
    { x: 9.2, y: -3.3, z: -13.8, w: 3.3, h: 3.1, d: 3.0, rotY: -0.2 },
    { x: 13.6, y: -3.0, z: -11.5, w: 3.6, h: 3.4, d: 3.2, rotY: -0.3 },
  ];
  const winGeo = new THREE.PlaneGeometry(0.55, 0.72);
  for (const hs of houseSpecs) {
    const h = new THREE.Group();
    h.position.set(hs.x, hs.y, hs.z);
    h.rotation.y = hs.rotY;

    const body = new THREE.Mesh(new THREE.BoxGeometry(hs.w, hs.h, hs.d), mats.plasterWarm);
    body.position.y = hs.h * 0.5;
    h.add(body);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(hs.w * 0.82, hs.h * 0.85, 4), mats.snowFur);
    roof.position.y = hs.h + hs.h * 0.4;
    roof.rotation.y = Math.PI * 0.25;
    h.add(roof);

    // Lit warm amber village windows facing camera
    for (const wx of [-hs.w * 0.24, hs.w * 0.24]) {
      const win = new THREE.Mesh(winGeo, mats.windowGlow);
      win.position.set(wx, hs.h * 0.55, hs.d * 0.5 + 0.03);
      h.add(win);
    }
    villageGroup.add(h);
  }

  // Left Gothic Clock Tower Spire (Plate 1 iconic left landmark!)
  const clockTower = new THREE.Group();
  clockTower.position.set(-10.8, -3.4, -17.8);
  const towerShaft = new THREE.Mesh(new THREE.BoxGeometry(2.3, 9.2, 2.3), mats.alpineRock);
  towerShaft.position.y = 4.6;
  clockTower.add(towerShaft);
  const towerSpire = new THREE.Mesh(new THREE.ConeGeometry(1.75, 4.4, 4), mats.slateRoof);
  towerSpire.rotation.y = Math.PI * 0.25;
  towerSpire.position.y = 11.4;
  clockTower.add(towerSpire);
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16), mats.windowGlow);
  clockFace.position.set(0, 7.6, 1.18);
  clockTower.add(clockFace);
  villageGroup.add(clockTower);
  group.add(villageGroup);

  // 8. Distant Fairy-Tale North Pole Castle Fortress (Plate 2 right-horizon landmark!)
  const castle = new THREE.Group();
  castle.position.set(22.5, 4.4, -44.0);
  castle.rotation.y = -0.35;

  const castlePlateau = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 13.5, 9.0, 9), mats.alpineSnow);
  castlePlateau.position.y = -4.5;
  castle.add(castlePlateau);

  const keep = new THREE.Mesh(new THREE.BoxGeometry(7.2, 5.2, 4.8), mats.plasterWarm);
  keep.position.y = 2.6;
  castle.add(keep);

  const turretSpecs = [
    [-3.6, 4.0, 1.8, 1.15, 7.6],
    [3.6, 4.0, 1.8, 1.15, 7.6],
    [0.0, 6.2, 0.0, 1.45, 10.6],
    [-1.9, 4.8, -1.2, 1.0, 8.6],
    [2.1, 5.0, -1.0, 1.05, 8.8],
  ];
  for (const [tx, ty, tz, tr, th] of turretSpecs) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(tr, tr * 1.08, th, 8), mats.plasterWarm);
    shaft.position.set(tx, th * 0.5, tz);
    castle.add(shaft);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(tr * 1.25, tr * 3.1, 8), mats.slateRoof);
    spire.position.set(tx, th + tr * 1.45, tz);
    castle.add(spire);
    const cWin = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.9), mats.windowGlow);
    cWin.position.set(tx, ty + 0.4, tz + tr + 0.06);
    castle.add(cWin);
  }
  // Glowing castle viaduct bridge
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(10.0, 1.4, 1.4), mats.alpineRock);
  bridge.position.set(-7.5, -0.5, 2.2);
  castle.add(bridge);
  group.add(castle);

  // 9. Snow-Clad Alpine Valley & Distant Mountain Peaks Ring
  const mountainGeo = new THREE.ConeGeometry(16, 26, 6);
  const mountainSpecs = [
    [-46, -4.5, -52, 1.6, 1.25],
    [-26, -5.0, -56, 1.4, 1.1],
    [-6, -6.5, -66, 1.7, 1.05],
    [14, -5.5, -62, 1.5, 1.15],
    [42, -4.0, -52, 1.75, 1.3],
    [-34, -6.0, -32, 1.0, 0.8],
    [35, -5.5, -30, 1.05, 0.82],
  ];
  for (const [mx, my, mz, msx, msy] of mountainSpecs) {
    const m = new THREE.Mesh(mountainGeo, mats.alpineRock);
    m.position.set(mx, my + 8.5 * msy, mz);
    m.scale.set(msx, msy, msx * 0.72);
    m.rotation.y = mx * 0.13;
    group.add(m);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(9.2, 12.0, 6), mats.alpineSnow);
    cap.position.set(mx, my + 15.6 * msy, mz + 0.25);
    cap.scale.set(msx, msy, msx * 0.72);
    cap.rotation.y = mx * 0.13;
    group.add(cap);
  }

  // Rolling snow valley floor far below arena (deep twilight alpine canyon)
  const valleyGeo = new THREE.PlaneGeometry(180, 110, 24, 16);
  valleyGeo.rotateX(-Math.PI / 2);
  const vPos = valleyGeo.attributes.position;
  for (let i = 0; i < vPos.count; i++) {
    const vx = vPos.getX(i);
    const vz = vPos.getZ(i);
    const h = -12.8 + Math.sin(vx * 0.06) * 2.0 + Math.cos(vz * 0.07) * 1.8 + Math.abs(vx) * 0.08;
    vPos.setY(i, h);
  }
  valleyGeo.computeVertexNormals();
  const valley = new THREE.Mesh(valleyGeo, mats.alpineSnow);
  valley.position.set(0, 0, -52);
  group.add(valley);

  // 10. GPU-Instanced Snow-Frosted Alpine Evergreen Forest via `scatterInstancedClutter`!
  // Strictly positioned in the deep background valley (z in [-98..-14]) so pines NEVER intersect the deck or camera!
  const pineCanopyGeo = createTieredPineCanopyGeometry();
  const pineTrunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.35, 6);
  pineTrunkGeo.translate(0, 0.65, 0);

  const valleyHeight = (x, z) => {
    const wz = z - 56;
    return -11.4 + Math.sin(x * 0.06) * 1.8 + Math.cos(wz * 0.07) * 1.6 + Math.abs(x) * 0.07;
  };
  const pineCanopies = scatterInstancedClutter(group, pineCanopyGeo, mats.pineCanopy, {
    count: 185,
    areaSize: 84,
    heightFn: (x, z) => valleyHeight(x, z),
    excludeRadius: 11.5,
    minScale: 0.72,
    maxScale: 1.65,
    seed: 12251,
    castShadow: false,
  });
  pineCanopies.position.z = -56;

  // Matching instanced trunks aligned to the same forest scatter
  const pineTrunks = scatterInstancedClutter(group, pineTrunkGeo, mats.barkDark, {
    count: 185,
    areaSize: 84,
    heightFn: (x, z) => valleyHeight(x, z),
    excludeRadius: 11.5,
    minScale: 0.72,
    maxScale: 1.65,
    seed: 12251,
    castShadow: false,
  });
  pineTrunks.position.z = -56;

  // 4 Hero framing snow-pines cleanly below the far-left & far-right deck flanks (Plate 1 & 2!)
  for (const [fx, fy, fz, fs] of [
    [-13.8, -6.2, -6.5, 1.35],
    [-11.8, -6.8, -10.5, 1.15],
    [13.8, -6.2, -6.5, 1.35],
    [11.8, -6.8, -10.5, 1.15],
  ]) {
    const heroPine = new THREE.Mesh(pineCanopyGeo, mats.pineCanopy);
    heroPine.position.set(fx, fy, fz);
    heroPine.scale.setScalar(fs);
    group.add(heroPine);
  }

  // 11. Twinkling Starfield + 3 Animated Aurora Borealis Curtain Ribbons (Plates 1 & 2!)
  const starCount = 260;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = (rng() - 0.5) * Math.PI * 1.3;
    const phi = 0.08 + rng() * 0.55;
    const rad = 145;
    starPos[i * 3 + 0] = Math.sin(theta) * Math.cos(phi) * rad;
    starPos[i * 3 + 1] = Math.sin(phi) * rad + 8;
    starPos[i * 3 + 2] = -Math.cos(theta) * Math.cos(phi) * rad;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    size: 0.95,
    color: '#dbeeff',
    map: mats.softSpriteTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  group.add(new THREE.Points(starGeo, starMat));

  const auroraSpecs = [
    { y: 17.5, z: -56, w: 98, h: 20, rotY: 0.06, shift: 0.0 },
    { y: 21.0, z: -68, w: 116, h: 24, rotY: -0.08, shift: 2.1 },
    { y: 15.5, z: -48, w: 82, h: 16, rotY: 0.14, shift: 4.3 },
  ];
  for (const as of auroraSpecs) {
    const aMat = createAuroraMaterial(as.shift);
    const aGeo = new THREE.PlaneGeometry(as.w, as.h, 48, 4);
    const ribbon = new THREE.Mesh(aGeo, aMat);
    ribbon.position.set(0, as.y, as.z);
    ribbon.rotation.y = as.rotY;
    group.add(ribbon);
    auroraMats.push(aMat);
  }

  // 12. Gentle Drifting Snowfall Particle Field
  const snowCount = 380;
  const snowPos = new Float32Array(snowCount * 3);
  const snowVel = new Float32Array(snowCount * 2);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3 + 0] = (rng() - 0.5) * 44;
    snowPos[i * 3 + 1] = -4 + rng() * 24;
    snowPos[i * 3 + 2] = -18 + rng() * 28;
    snowVel[i * 2 + 0] = 0.7 + rng() * 1.1; // fall speed
    snowVel[i * 2 + 1] = rng() * Math.PI * 2; // sway phase
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    size: 0.24,
    color: '#eef6ff',
    map: mats.softSpriteTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  group.add(snowPoints);

  // 13. Animated Sleigh Express Hazard (Warning Light Beam + Streaking Golden Sleigh!)
  const hazardGroup = new THREE.Group();
  const warnBeamMat = new THREE.MeshBasicMaterial({
    color: '#ffbe42',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const warnBeam = new THREE.Mesh(new THREE.PlaneGeometry(deckW + 8, 0.75), warnBeamMat);
  warnBeam.position.set(0, stageCfg.hazard.y, 0.2);
  hazardGroup.add(warnBeam);

  const expressSleigh = new THREE.Group();
  const expressHull = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.78, 1.35), mats.velvetCrimson);
  expressSleigh.add(expressHull);
  const expressTrim = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 1.48), mats.brushedBrass);
  expressTrim.position.y = 0.36;
  expressSleigh.add(expressTrim);
  const expressRunner = new THREE.Mesh(createSleighRunnerGeometry(2.9), mats.brushedBrass);
  expressRunner.position.set(0, -0.34, 0.65);
  expressSleigh.add(expressRunner);
  const expressHeadlight = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), mats.hoverGoldGlow);
  expressHeadlight.position.set(1.55, 0.15, 0);
  expressSleigh.add(expressHeadlight);
  const expressWake = new THREE.Mesh(
    new THREE.ConeGeometry(0.65, 4.2, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#ffd166',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  expressWake.rotation.z = Math.PI / 2;
  expressWake.position.set(-3.4, 0.0, 0);
  expressSleigh.add(expressWake);
  expressSleigh.visible = false;
  hazardGroup.add(expressSleigh);
  group.add(hazardGroup);

  return {
    group,
    reflectors: [],
    update(dt, simState, elapsedSec) {
      // Rotate clockwork brass gears
      for (let i = 0; i < animatedGears.length; i++) {
        animatedGears[i].mesh.rotation.z += animatedGears[i].speed * dt;
      }

      // Gently sway hanging brass bells
      for (let i = 0; i < swayingBells.length; i++) {
        const b = swayingBells[i];
        b.pivot.rotation.z = Math.sin(elapsedSec * 1.45 + b.phase) * 0.085;
      }

      // Pulse golden hover rings under the 3 sleigh platforms
      for (let i = 0; i < hoverRingSets.length; i++) {
        const set = hoverRingSets[i];
        for (let r = 0; r < set.rings.length; r++) {
          const item = set.rings[r];
          const wave = Math.sin(elapsedSec * 3.2 + set.phase + r * 0.8);
          item.mesh.position.y = item.baseY + wave * 0.035;
          const sc = 1.0 + wave * 0.04;
          item.mesh.scale.set(sc, sc, 1.0);
        }
      }

      // Animate Aurora Borealis curtains
      for (let i = 0; i < auroraMats.length; i++) {
        auroraMats[i].uniforms.uTime.value = elapsedSec;
      }

      // Gently curl chimney steam wisps upward into the polar sky
      const sArr = steamGeo.attributes.position.array;
      for (let i = 0; i < steamCount; i++) {
        const life = (steamPhase[i] + elapsedSec * 0.12) % 1.0;
        const ix = i * 3;
        sArr[ix + 0] = -3.4 + life * 2.6 + Math.sin(elapsedSec * 1.4 + i * 0.7) * 0.45 * life;
        sArr[ix + 1] = 7.9 + life * 7.2;
        sArr[ix + 2] = -4.9 - life * 1.4 + Math.cos(elapsedSec * 1.1 + i) * 0.25 * life;
      }
      steamGeo.attributes.position.needsUpdate = true;

      // Drift snowfall particles
      const arr = snowGeo.attributes.position.array;
      for (let i = 0; i < snowCount; i++) {
        const ix = i * 3;
        arr[ix + 1] -= snowVel[i * 2 + 0] * dt;
        arr[ix + 0] += Math.sin(elapsedSec * 0.9 + snowVel[i * 2 + 1]) * 0.48 * dt;
        if (arr[ix + 1] < -4.5) {
          arr[ix + 1] = 19.5;
        }
      }
      snowGeo.attributes.position.needsUpdate = true;

      // Sleigh Express Hazard sync
      const hz = resolveHazardState('north_pole', simState);
      if (hz.phase === 'warning') {
        const pulse = 0.28 + 0.32 * Math.abs(Math.sin(elapsedSec * 14.0));
        warnBeamMat.opacity = pulse;
        warnBeam.visible = true;
        expressSleigh.visible = false;
      } else if (hz.phase === 'active') {
        warnBeamMat.opacity = 0.14;
        warnBeam.visible = true;
        expressSleigh.visible = true;
        expressSleigh.position.set(hz.x, hz.y, 0.15);
        expressSleigh.rotation.y = hz.direction >= 0 ? 0 : Math.PI;
        expressSleigh.rotation.z = Math.sin(elapsedSec * 12.0) * 0.04;
      } else {
        warnBeam.visible = false;
        expressSleigh.visible = false;
      }
    },
    triggerPlatformBounce() {},
  };
}

// ===========================================================================
// STAGE 2: EMERALD POT-O'-GOLD CLIFFS (Matches Plate 3!)
// ===========================================================================
function buildEmeraldCliffsStage(mats) {
  const stageCfg = STAGES.emerald_cliffs;
  const { mainDeck, platforms } = stageCfg;
  const deckW = mainDeck.maxX - mainDeck.minX; // 16.4m
  const deckD = mainDeck.depth;                // 5.0m
  const group = new THREE.Group();
  group.name = 'stage_emerald_cliffs';
  const rng = makeRng(317);

  // 1. Recessed Wet Slate Base Bed + Real-Time Planar Reflective Rain Puddle (`createPlanarPuddle`)
  const baseBed = new THREE.Mesh(
    new THREE.BoxGeometry(deckW - 0.8, 0.42, deckD - 0.6),
    mats.hexBasalt
  );
  baseBed.position.set(0, -0.24, 0); // top at -0.03 safely below planar reflector
  baseBed.receiveShadow = true;
  group.add(baseBed);

  // Real-time planar mirror rain puddle reflecting sky, rainbow, platforms, and fighters!
  const puddle = createPlanarPuddle(9.6, 2.95, { color: 0x8ea5ba, y: 0.004 });
  puddle.position.set(0, 0.004, 0.0);
  group.add(puddle);

  // Honeycomb of sculpted hexagonal basalt pavers around 3 natural rain-puddle pockets (Plate 3!)
  const hexTileGeo = new THREE.CylinderGeometry(0.56, 0.59, 0.12, 6);
  const puddleCenters = [
    { x: -2.05, z: -0.22, r: 0.92 },
    { x: 0.15, z: 0.36, r: 0.76 },
    { x: 2.35, z: -0.35, r: 0.68 },
  ];
  const hexPositions = [];
  const hexSpacingX = 0.99;
  const hexSpacingZ = 0.87;
  for (let row = -3; row <= 3; row++) {
    for (let col = -8; col <= 8; col++) {
      const hx = col * hexSpacingX + (row % 2 !== 0 ? hexSpacingX * 0.5 : 0);
      const hz = row * hexSpacingZ;
      if (Math.abs(hx) > deckW * 0.5 - 0.35 || Math.abs(hz) > deckD * 0.5 - 0.3) continue;

      let inPuddle = false;
      for (const pc of puddleCenters) {
        if (Math.hypot((hx - pc.x) * 0.9, (hz - pc.z) * 1.15) < pc.r) {
          inPuddle = true;
          break;
        }
      }
      hexPositions.push({ x: hx, z: hz, inPuddle });
    }
  }
  const hexTileInst = new THREE.InstancedMesh(hexTileGeo, mats.hexBasalt, hexPositions.length);
  hexTileInst.receiveShadow = true;
  hexTileInst.castShadow = false;
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  for (let i = 0; i < hexPositions.length; i++) {
    const hp = hexPositions[i];
    // Puddle pockets drop below the planar puddle mirror; dry stones form crisp 8mm stone rims!
    const topY = hp.inPuddle ? -0.026 : 0.012 - rng() * 0.003;
    dummy.position.set(hp.x, topY - 0.06, hp.z);
    dummy.rotation.set(0, Math.PI / 6, 0);
    dummy.scale.set(0.98, 1.0, 0.98);
    dummy.updateMatrix();
    hexTileInst.setMatrixAt(i, dummy.matrix);
    const shade = hp.inPuddle ? 0.72 : 0.92 + rng() * 0.16;
    cTmp.setRGB(shade, shade, shade * 1.02);
    hexTileInst.setColorAt(i, cTmp);
  }
  hexTileInst.instanceMatrix.needsUpdate = true;
  if (hexTileInst.instanceColor) hexTileInst.instanceColor.needsUpdate = true;
  group.add(hexTileInst);

  // 2. Sculpted Giant's Causeway Interlocking Hexagonal Basalt Cliff Columns Underside (Plate 3!)
  const columnGeo = new THREE.CylinderGeometry(0.68, 0.72, 1.0, 6);
  columnGeo.translate(0, -0.5, 0); // pivot at top face
  const colEntries = [];
  for (let row = -3; row <= 3; row++) {
    for (let col = -7; col <= 7; col++) {
      const cx = col * 1.15 + (row % 2 !== 0 ? 0.57 : 0);
      const cz = row * 0.98;
      if (Math.abs(cx) > deckW * 0.5 + 0.1 || Math.abs(cz) > deckD * 0.5 + 0.1) continue;
      const radial = Math.hypot(cx / (deckW * 0.5), cz / (deckD * 0.5));
      const h = THREE.MathUtils.clamp(4.9 - radial * 2.4 + (rng() - 0.5) * 1.25, 1.4, 5.6);
      const topOffset = radial > 0.88 ? -0.06 - rng() * 0.24 : -0.16;
      colEntries.push({ x: cx, y: topOffset, z: cz, h, shade: 0.76 + rng() * 0.28 });
    }
  }
  const colInst = new THREE.InstancedMesh(columnGeo, mats.hexBasaltCliff, colEntries.length);
  colInst.castShadow = true;
  colInst.receiveShadow = true;
  for (let i = 0; i < colEntries.length; i++) {
    const e = colEntries[i];
    dummy.position.set(e.x, e.y, e.z);
    dummy.rotation.set(0, Math.PI / 6, 0);
    dummy.scale.set(1.0, e.h, 1.0);
    dummy.updateMatrix();
    colInst.setMatrixAt(i, dummy.matrix);
    cTmp.setRGB(e.shade, e.shade * 1.01, e.shade * 1.03);
    colInst.setColorAt(i, cTmp);
  }
  colInst.instanceMatrix.needsUpdate = true;
  if (colInst.instanceColor) colInst.instanceColor.needsUpdate = true;
  group.add(colInst);

  // 3. Weathered Oak Timber Boardwalk Frame (top flush around the hex court — Plate 3!)
  const frontPlank = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.22, 0.78), mats.timberDeck);
  frontPlank.position.set(0, -0.095, 1.84);
  frontPlank.receiveShadow = true;
  frontPlank.castShadow = true;
  group.add(frontPlank);

  const sidePlankGeo = new THREE.BoxGeometry(1.48, 0.22, 3.65);
  for (const sx of [-5.35, 5.35]) {
    const sp = new THREE.Mesh(sidePlankGeo, mats.timberDeck);
    sp.position.set(sx, -0.095, -0.15);
    sp.receiveShadow = true;
    sp.castShadow = true;
    group.add(sp);
  }

  // Subtle recessed back oak timber sill
  const backPlank = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.16, 0.34), mats.timberTrim);
  backPlank.position.set(0, -0.068, -1.78);
  backPlank.receiveShadow = true;
  group.add(backPlank);

  // 4. Twin Hammered-Bronze Fire Braziers + Overflowing Pots-o'-Gold at both ledges (Plate 3!)
  const flameMat = createFlameMaterial('#fff4c4', '#f59e0b', '#e11d48');
  const brazierLights = [];
  const goldPileMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: new THREE.Color('#d97706'),
    emissiveIntensity: 0.45,
    metalness: 0.88,
    roughness: 0.24,
  });
  for (const sx of [-7.35, 7.35]) {
    const brazier = buildFireBrazier(mats, flameMat);
    brazier.position.set(sx, 0.0, -1.25);
    group.add(brazier);

    // Sculpted iron Pot-o'-Gold overflowing with gleaming amber gold coins beside each ruin!
    const potX = sx > 0 ? 6.05 : -6.05;
    const potBody = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), mats.darkIron);
    potBody.scale.set(1.0, 0.85, 1.0);
    potBody.position.set(potX, 0.34, -1.52);
    potBody.castShadow = true;
    group.add(potBody);

    const goldMound = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 8), goldPileMat);
    goldMound.scale.set(1.0, 0.48, 1.0);
    goldMound.position.set(potX, 0.62, -1.52);
    group.add(goldMound);

    const pt = new THREE.PointLight('#ffaa38', 6.0, 13.0, 1.65);
    pt.position.set(sx, 1.45, -1.1);
    group.add(pt);
    brazierLights.push({ light: pt, phase: sx * 0.7 });
  }

  // Rising brazier ember sparks
  const emberCount = 56;
  const emberPos = new Float32Array(emberCount * 3);
  const emberMeta = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) {
    const side = i % 2 === 0 ? -7.35 : 7.35;
    emberPos[i * 3 + 0] = side + (rng() - 0.5) * 0.6;
    emberPos[i * 3 + 1] = 0.9 + rng() * 2.2;
    emberPos[i * 3 + 2] = -1.25 + (rng() - 0.5) * 0.5;
    emberMeta[i * 3 + 0] = side;
    emberMeta[i * 3 + 1] = 0.7 + rng() * 1.1;
    emberMeta[i * 3 + 2] = rng() * Math.PI * 2;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberPoints = new THREE.Points(
    emberGeo,
    new THREE.PointsMaterial({
      size: 0.16,
      color: '#ffba52',
      map: mats.softSpriteTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  group.add(emberPoints);

  // 5. Low Mossy Stone Ruin Walls & Tiny Pastel Painted Easter Eggs along rear edge (Plate 3!)
  const ruinBlocks = [
    [-5.8, 0.45, -2.35, 1.6, 0.9, 0.72],
    [-4.3, 0.28, -2.35, 1.5, 0.56, 0.68],
    [-2.7, 0.38, -2.35, 1.4, 0.76, 0.68],
    [2.7, 0.36, -2.35, 1.4, 0.72, 0.68],
    [4.3, 0.26, -2.35, 1.5, 0.52, 0.68],
    [5.8, 0.46, -2.35, 1.6, 0.92, 0.72],
  ];
  for (const [rx, ry, rz, rw, rh, rd] of ruinBlocks) {
    const blk = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, rd), mats.hexBasaltCliff);
    blk.position.set(rx, ry, rz);
    blk.castShadow = true;
    blk.receiveShadow = true;
    group.add(blk);

    const moss = new THREE.Mesh(new THREE.BoxGeometry(rw * 0.85, 0.08, rd * 0.85), mats.emeraldTurf);
    moss.position.set(rx, ry + rh * 0.5 + 0.02, rz);
    group.add(moss);
  }

  // Tiny painted pastel Easter eggs tucked into left & right ruin corners (Plate 3 detail!)
  const tinyEggGeo = createEggGeometry(0.18, 1.38, 12, 10);
  const tinyEggPlacements = [
    [-4.95, 0.0, -1.92, 0.2],
    [-4.65, 0.0, -1.86, -0.3],
    [-4.4, 0.0, -1.96, 0.5],
    [4.55, 0.0, -1.92, -0.2],
    [4.88, 0.0, -1.86, 0.4],
    [5.18, 0.0, -1.94, -0.5],
  ];
  for (const [ex, ey, ez, rot] of tinyEggPlacements) {
    const egg = new THREE.Mesh(tinyEggGeo, mats.easterEggPaint);
    egg.position.set(ex, ey, ez);
    egg.rotation.y = rot;
    egg.castShadow = true;
    group.add(egg);
  }

  // 6. GPU-Instanced Four-Leaf Clovers along front ledges, ruins & emerald side cliffs!
  const cloverGeo = createCloverClusterGeometry();
  const deckCloverCount = 86;
  const deckCloverInst = new THREE.InstancedMesh(cloverGeo, mats.cloverLeaf, deckCloverCount);
  for (let i = 0; i < deckCloverCount; i++) {
    const isFront = i < 48;
    const cx = (rng() - 0.5) * 14.8;
    const cz = isFront ? 2.22 + rng() * 0.28 : -(1.94 + rng() * 0.24);
    const sc = 0.85 + rng() * 0.85;
    dummy.position.set(cx, 0.008, cz);
    dummy.rotation.set((rng() - 0.5) * 0.15, rng() * Math.PI * 2, (rng() - 0.5) * 0.15);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    deckCloverInst.setMatrixAt(i, dummy.matrix);
  }
  deckCloverInst.instanceMatrix.needsUpdate = true;
  group.add(deckCloverInst);

  // (Ground clovers sit cleanly along the deck ledges & ruins — zero floating mid-air canyon leaves!)

  // 7. Twin Floating Bronze-Cornered Basalt Platforms (Exact STAGES.emerald_cliffs.platforms!)
  for (const plat of platforms) {
    const w = plat.maxX - plat.minX; // 3.6m
    const cx = (plat.minX + plat.maxX) * 0.5;
    const pGroup = new THREE.Group();
    pGroup.position.set(cx, plat.y, 0);

    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, 1.55), mats.hexBasalt);
    slab.position.y = -0.21; // top flush at plat.y!
    slab.castShadow = true;
    slab.receiveShadow = true;
    pGroup.add(slab);

    // Hammered-bronze corner clasps & top edge bevels matching Plate 3!
    const cornerGeo = new THREE.BoxGeometry(0.68, 0.48, 0.52);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cap = new THREE.Mesh(cornerGeo, mats.hammeredBronze);
        cap.position.set(sx * (w * 0.5 - 0.28), -0.22, sz * 0.58);
        cap.castShadow = true;
        pGroup.add(cap);
      }
    }
    const barFront = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.1, 0.1), mats.hammeredBronze);
    barFront.position.set(0, -0.06, 0.78);
    pGroup.add(barFront);
    const barBack = barFront.clone();
    barBack.position.z = -0.78;
    pGroup.add(barBack);

    group.add(pGroup);
  }

  // 8. Layered Sunlit Emerald Canyon Cliffs, Ruined Stone Arches, Trees, Waterfall & Rainbow (Plate 3!)
  const cliffSpecs = [
    { x: -18.5, y: 0.5, z: -12, w: 12, h: 14, d: 14, rotY: 0.25 },
    { x: -24.0, y: 5.5, z: -22, w: 16, h: 22, d: 16, rotY: 0.15 },
    { x: -12.5, y: -2.2, z: -28.5, w: 10, h: 13.0, d: 10, rotY: 0.08 },
    { x: 14.5, y: -1.8, z: -25.5, w: 13.5, h: 13.5, d: 12, rotY: -0.14 },
    { x: 25.0, y: 5.0, z: -22, w: 16, h: 21, d: 16, rotY: -0.22 },
    { x: 19.5, y: -1.6, z: -11, w: 11, h: 12, d: 11, rotY: -0.32 },
    { x: -2.0, y: -6.5, z: -52, w: 42, h: 14, d: 18, rotY: 0.0 },
  ];
  for (const cf of cliffSpecs) {
    const rock = new THREE.Mesh(new THREE.BoxGeometry(cf.w, cf.h, cf.d), mats.hexBasaltCliff);
    rock.position.set(cf.x, cf.y, cf.z);
    rock.rotation.y = cf.rotY;
    group.add(rock);

    const grassTop = new THREE.Mesh(
      new THREE.BoxGeometry(cf.w + 0.4, 0.85, cf.d + 0.4),
      mats.emeraldTurf
    );
    grassTop.position.set(cf.x, cf.y + cf.h * 0.5 + 0.2, cf.z);
    grassTop.rotation.y = cf.rotY;
    group.add(grassTop);
  }

  // Ancient Stone Arches silhouetted on distant left & right canyon cliffs (Plate 3!)
  const buildStoneArch = (x, y, z, scale = 1.0, rotY = 0) => {
    const a = new THREE.Group();
    a.position.set(x, y, z);
    a.rotation.y = rotY;
    const pilGeo = new THREE.BoxGeometry(0.85 * scale, 3.2 * scale, 0.85 * scale);
    const pL = new THREE.Mesh(pilGeo, mats.hexBasalt);
    pL.position.set(-1.25 * scale, 1.6 * scale, 0);
    a.add(pL);
    const pR = new THREE.Mesh(pilGeo, mats.hexBasalt);
    pR.position.set(1.25 * scale, 1.6 * scale, 0);
    a.add(pR);
    const archRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.25 * scale, 0.4 * scale, 8, 16, Math.PI),
      mats.hexBasalt
    );
    archRing.position.set(0, 3.05 * scale, 0);
    a.add(archRing);
    return a;
  };
  group.add(buildStoneArch(-13.6, 4.6, -28.0, 1.08, 0.22));
  group.add(buildStoneArch(-10.4, 4.6, -28.6, 0.82, 0.22));
  group.add(buildStoneArch(10.6, 5.1, -25.8, 1.15, -0.24));

  // Sunlit cliff trees on right & left midground ridges
  const treeCanopyGeo = new THREE.IcosahedronGeometry(1.65, 1);
  for (const [tx, ty, tz, ts] of [
    [15.8, 4.5, -11.5, 1.15],
    [18.8, 4.6, -14.2, 0.92],
    [-15.2, 7.6, -13.0, 1.05],
  ]) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 2.5, 7), mats.barkDark);
    trunk.position.set(tx, ty + 1.2, tz);
    group.add(trunk);
    const crown = new THREE.Mesh(treeCanopyGeo, mats.emeraldCanopy);
    crown.position.set(tx, ty + 3.2, tz);
    crown.scale.set(ts * 1.15, ts * 0.9, ts);
    group.add(crown);
  }

  // Animated Shimmering Waterfall pouring down the right cliff (Plate 3!)
  const waterfallMat = createWaterfallMaterial();
  const waterfallMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 15.5, 8, 16), waterfallMat);
  waterfallMesh.position.set(12.2, -1.9, -19.2);
  waterfallMesh.rotation.y = -0.18;
  group.add(waterfallMesh);

  // Glowing Arching Rainbow (true polar-UV concentric ROYGBIV bands!) spanning across waterfall mist
  const rainbowMat = createRainbowArcMaterial(0.62);
  const rainbowGeo = createArcRibbonGeometry(4.6, 6.6, 0.14, Math.PI - 0.14, 44);
  const rainbowArc = new THREE.Mesh(rainbowGeo, rainbowMat);
  rainbowArc.position.set(10.4, -2.1, -17.2);
  rainbowArc.rotation.y = -0.14;
  group.add(rainbowArc);

  // Soft sunlit valley mist layer below the cliffs
  const mistPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(110, 80),
    new THREE.MeshStandardMaterial({
      color: '#e8d8bd',
      emissive: new THREE.Color('#c8a978'),
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.52,
      roughness: 1.0,
      depthWrite: false,
    })
  );
  mistPlane.rotation.x = -Math.PI / 2;
  mistPlane.position.set(0, -10.5, -24);
  group.add(mistPlane);

  // 9. Animated Rainbow Surge Hazard Energy Ribbon across the deck
  const surgeRibbonMat = createRainbowArcMaterial(0.0);
  const surgeRibbon = new THREE.Mesh(new THREE.PlaneGeometry(deckW + 2.0, 1.35, 24, 2), surgeRibbonMat);
  surgeRibbon.position.set(0, 0.58, 0.28);
  surgeRibbon.visible = false;
  group.add(surgeRibbon);

  return {
    group,
    reflectors: [puddle],
    update(dt, simState, elapsedSec) {
      flameMat.uniforms.uTime.value = elapsedSec;
      waterfallMat.uniforms.uTime.value = elapsedSec;
      rainbowMat.uniforms.uTime.value = elapsedSec;

      // Subtle warm firelight flicker on both bronze braziers
      for (let i = 0; i < brazierLights.length; i++) {
        const bl = brazierLights[i];
        bl.light.intensity = 4.9 + Math.sin(elapsedSec * 11.3 + bl.phase) * 0.65 + Math.cos(elapsedSec * 17.7 + bl.phase) * 0.35;
      }

      // Rise glowing embers above both braziers
      const arr = emberGeo.attributes.position.array;
      for (let i = 0; i < emberCount; i++) {
        const ix = i * 3;
        arr[ix + 1] += emberMeta[ix + 1] * dt;
        arr[ix + 0] = emberMeta[ix + 0] + Math.sin(elapsedSec * 2.8 + emberMeta[ix + 2]) * 0.28;
        if (arr[ix + 1] > 3.2) {
          arr[ix + 1] = 0.9;
        }
      }
      emberGeo.attributes.position.needsUpdate = true;

      // Rainbow Surge hazard visual (scrolls in exact hz.direction so wind push is readable!)
      const hz = resolveHazardState('emerald_cliffs', simState);
      surgeRibbonMat.uniforms.uTime.value = elapsedSec * 2.8 * (hz.direction >= 0 ? 1 : -1);
      if (hz.phase === 'warning') {
        surgeRibbon.visible = true;
        surgeRibbon.position.y = 0.25;
        surgeRibbonMat.uniforms.uOpacity.value = 0.22 + 0.18 * Math.abs(Math.sin(elapsedSec * 12.0));
      } else if (hz.phase === 'active') {
        surgeRibbon.visible = true;
        surgeRibbon.position.y = 0.58 + Math.sin(elapsedSec * 6.0) * 0.08;
        surgeRibbonMat.uniforms.uOpacity.value = 0.72;
      } else {
        surgeRibbon.visible = false;
      }
    },
    triggerPlatformBounce() {},
  };
}

// ===========================================================================
// STAGE 3: COTTONTAIL FLOATING ORCHARD
// ===========================================================================
function buildCottontailOrchardStage(mats) {
  const stageCfg = STAGES.cottontail_orchard;
  const { mainDeck, platforms } = stageCfg;
  const deckW = mainDeck.maxX - mainDeck.minX; // 14.8m
  const deckD = mainDeck.depth;                // 4.8m
  const group = new THREE.Group();
  group.name = 'stage_cottontail_orchard';
  const rng = makeRng(420);

  // 1. Sunlit Terraced Spring Stone & Meadow Floating Deck (flush top at y = 0.0)
  const centerStone = new THREE.Mesh(
    new THREE.BoxGeometry(deckW - 1.2, 0.34, deckD - 0.9),
    mats.orchardStone
  );
  centerStone.position.set(0, -0.17, 0);
  centerStone.receiveShadow = true;
  centerStone.castShadow = true;
  group.add(centerStone);

  // Rich weathered oak orchard edge beams framing the fighting court
  const frontTimber = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.15, 0.36, 0.56), mats.timberDeck);
  frontTimber.position.set(0, -0.18, deckD * 0.5 - 0.22);
  frontTimber.receiveShadow = true;
  frontTimber.castShadow = true;
  group.add(frontTimber);

  const backTimber = frontTimber.clone();
  backTimber.position.z = -deckD * 0.5 + 0.22;
  group.add(backTimber);

  const sideTimberGeo = new THREE.BoxGeometry(0.75, 0.36, deckD);
  for (const sx of [-(deckW * 0.5 - 0.34), deckW * 0.5 - 0.34]) {
    const st = new THREE.Mesh(sideTimberGeo, mats.timberDeck);
    st.position.set(sx, -0.18, 0);
    st.receiveShadow = true;
    st.castShadow = true;
    group.add(st);
  }

  // Terraced mossy spring meadow & carved stone island underside
  const terraceMid = new THREE.Mesh(
    new THREE.CylinderGeometry(deckW * 0.48, deckW * 0.34, 1.55, 10),
    mats.orchardStone
  );
  terraceMid.scale.set(1.06, 1.0, 0.38);
  terraceMid.position.set(0, -1.12, 0);
  terraceMid.castShadow = true;
  group.add(terraceMid);

  const terraceGrassRing = new THREE.Mesh(
    new THREE.CylinderGeometry(deckW * 0.51, deckW * 0.48, 0.42, 10),
    mats.emeraldTurf
  );
  terraceGrassRing.scale.set(1.05, 1.0, 0.39);
  terraceGrassRing.position.set(0, -0.48, 0);
  group.add(terraceGrassRing);

  const islandBase = new THREE.Mesh(new THREE.ConeGeometry(5.1, 3.6, 9), mats.hexBasaltCliff);
  islandBase.rotation.x = Math.PI;
  islandBase.scale.set(1.22, 1.0, 0.46);
  islandBase.position.set(0, -3.55, 0);
  group.add(islandBase);

  // Rear low orchard garden parapet + warm spring lantern posts
  const rearFence = new THREE.Mesh(new THREE.BoxGeometry(deckW - 2.4, 0.45, 0.36), mats.timberTrim);
  rearFence.position.set(0, 0.22, -deckD * 0.5 + 0.18);
  group.add(rearFence);

  for (const lx of [-6.4, 6.4]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.2, 8), mats.timberTrim);
    post.position.set(lx, 1.1, -deckD * 0.5 + 0.2);
    group.add(post);
    const lantern = buildLantern(mats, { scale: 0.9, hanging: true });
    lantern.position.set(lx, 2.02, -deckD * 0.5 + 0.52);
    group.add(lantern);

    const pt = new THREE.PointLight('#ffe09e', 2.8, 9.5, 1.8);
    pt.position.set(lx, 2.1, -deckD * 0.5 + 0.7);
    group.add(pt);
  }

  // 2. Platforms: 2 Bouncy Clover Mushroom Side Pads + Elevated Wooden Orchard Trellis Top
  const bouncyPads = new Map();
  const coilGeo = new THREE.TorusGeometry(0.42, 0.085, 8, 18);

  for (const plat of platforms) {
    const w = plat.maxX - plat.minX;
    const cx = (plat.minX + plat.maxX) * 0.5;

    if (plat.bouncy) {
      // Sculpted Bouncy Clover Mushroom Side Platform!
      const anchor = new THREE.Group();
      anchor.position.set(cx, plat.y, 0);

      const bouncePivot = new THREE.Group();
      anchor.add(bouncePivot);

      // 4-lobed glossy emerald clover mushroom cushion (top flush at local y = 0.0!)
      const capMain = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.49, w * 0.43, 0.34, 16), mats.emeraldTweed);
      capMain.scale.set(1.0, 1.0, 0.46);
      capMain.position.y = -0.17;
      capMain.receiveShadow = true;
      capMain.castShadow = true;
      bouncePivot.add(capMain);

      const lobeGeo = new THREE.SphereGeometry(w * 0.25, 12, 10);
      for (const [lx, lz] of [
        [-w * 0.24, 0.18],
        [w * 0.24, 0.18],
        [-w * 0.24, -0.18],
        [w * 0.24, -0.18],
      ]) {
        const lobe = new THREE.Mesh(lobeGeo, mats.emeraldTweed);
        lobe.scale.set(1.05, 0.34, 0.78);
        lobe.position.set(lx, -0.13, lz);
        lobe.receiveShadow = true;
        bouncePivot.add(lobe);
      }

      // Golden brass trim bezel + glowing bounce aura ring
      const rim = new THREE.Mesh(new THREE.TorusGeometry(w * 0.46, 0.055, 8, 28), mats.brushedBrass);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1.0, 0.48, 1.0);
      rim.position.y = -0.26;
      bouncePivot.add(rim);

      const auraMat = mats.hoverGoldGlow.clone();
      const auraRing = new THREE.Mesh(new THREE.TorusGeometry(w * 0.35, 0.04, 8, 24), auraMat);
      auraRing.rotation.x = Math.PI / 2;
      auraRing.scale.set(1.0, 0.5, 1.0);
      auraRing.position.y = -0.44;
      bouncePivot.add(auraRing);

      // Coiled brass spring stem beneath the mushroom cap
      for (let c = 0; c < 3; c++) {
        const coil = new THREE.Mesh(coilGeo, mats.brushedBrass);
        coil.rotation.x = Math.PI / 2 + 0.16;
        coil.position.y = -0.52 - c * 0.2;
        bouncePivot.add(coil);
      }
      const capFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.24, 0.24, 8), mats.timberTrim);
      capFoot.position.y = -1.06;
      bouncePivot.add(capFoot);

      group.add(anchor);
      bouncyPads.set(plat.id, {
        pivot: bouncePivot,
        auraMat,
        energy: 0.0,
        phase: 0.0,
      });
    } else {
      // Elevated Wooden Orchard Trellis Top Platform (flush at plat.y = 4.55)
      const trellis = new THREE.Group();
      trellis.position.set(cx, plat.y, 0);

      const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, 1.38), mats.timberDeck);
      deck.position.y = -0.09;
      deck.receiveShadow = true;
      deck.castShadow = true;
      trellis.add(deck);

      // Cross-laced wooden trellis underside beams + brass corners
      for (const sx of [-w * 0.42, 0, w * 0.42]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 1.48), mats.timberTrim);
        rib.position.set(sx, -0.22, 0);
        trellis.add(rib);
      }
      for (const sx of [-w * 0.5 + 0.16, w * 0.5 - 0.16]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 1.44), mats.brushedBrass);
        cap.position.set(sx, -0.11, 0);
        trellis.add(cap);
      }

      // Soft pastel spring blossom garlands hanging beneath the trellis
      for (let i = -3; i <= 3; i++) {
        const bud = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), mats.blossomCanopy);
        bud.position.set(i * 0.62, -0.28 + Math.abs(i) * 0.03, 0.68);
        trellis.add(bud);
      }

      group.add(trellis);
    }
  }

  // 3. Giant Lacquered Glossy Painted-Egg Monoliths & Floating Meadow Vista
  const monolithEggGeo = createEggGeometry(2.15, 1.46, 26, 20);
  const monolithSpecs = [
    { x: -13.5, y: -2.0, z: -14.5, s: 1.15, rotY: 0.4, tiltZ: 0.07 },
    { x: 13.8, y: -1.8, z: -15.0, s: 1.22, rotY: -0.6, tiltZ: -0.06 },
    { x: -20.5, y: 1.5, z: -26.0, s: 1.65, rotY: 1.1, tiltZ: 0.05 },
    { x: 21.0, y: 1.8, z: -25.5, s: 1.58, rotY: -1.2, tiltZ: -0.05 },
    { x: -6.8, y: -1.5, z: -23.5, s: 0.95, rotY: 0.8, tiltZ: 0.03 },
    { x: 7.2, y: -1.4, z: -23.0, s: 0.98, rotY: -0.9, tiltZ: -0.03 },
  ];
  for (const ms of monolithSpecs) {
    // Floating meadow hill supporting each painted-egg monolith
    const hill = new THREE.Mesh(new THREE.CylinderGeometry(3.8 * ms.s, 1.8 * ms.s, 5.2, 9), mats.emeraldTurf);
    hill.position.set(ms.x, ms.y - 2.6, ms.z);
    group.add(hill);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.3 * ms.s, 2.55 * ms.s, 0.65, 12), mats.brushedBrass);
    plinth.position.set(ms.x, ms.y + 0.15, ms.z);
    group.add(plinth);

    const egg = new THREE.Mesh(monolithEggGeo, mats.easterEggPaint);
    egg.position.set(ms.x, ms.y + 0.35, ms.z);
    egg.scale.setScalar(ms.s);
    egg.rotation.set(0, ms.rotY, ms.tiltZ);
    group.add(egg);
  }

  // Rolling distant green hills behind the floating orchard
  const hillGeo = new THREE.SphereGeometry(18, 16, 12);
  for (const [hx, hy, hz, sx, sy] of [
    [-26, -15, -48, 1.6, 0.72],
    [0, -16, -54, 2.1, 0.68],
    [28, -14, -46, 1.6, 0.76],
  ]) {
    const h = new THREE.Mesh(hillGeo, mats.meadowGrass);
    h.position.set(hx, hy, hz);
    h.scale.set(sx, sy, 0.85);
    group.add(h);
  }

  // 4. GPU-Instanced Blossom Orchard Trees & Clovers via `scatterInstancedClutter`!
  const blossomCrownGeo = new THREE.IcosahedronGeometry(1.5, 1);
  blossomCrownGeo.translate(0, 3.1, 0);
  const orchardTrunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 2.5, 6);
  orchardTrunkGeo.translate(0, 1.2, 0);

  const orchardHeight = (x, z) => -8.2 + Math.sin(x * 0.08) * 1.6 + Math.cos(z * 0.08) * 1.4;
  const orchardCrowns = scatterInstancedClutter(group, blossomCrownGeo, mats.blossomCanopy, {
    count: 95,
    areaSize: 72,
    heightFn: orchardHeight,
    excludeRadius: 12.5,
    minScale: 0.72,
    maxScale: 1.45,
    seed: 4201,
    castShadow: false,
  });
  orchardCrowns.position.z = -52;

  const orchardTrunks = scatterInstancedClutter(group, orchardTrunkGeo, mats.barkDark, {
    count: 95,
    areaSize: 72,
    heightFn: orchardHeight,
    excludeRadius: 12.5,
    minScale: 0.72,
    maxScale: 1.45,
    seed: 4201,
    castShadow: false,
  });
  orchardTrunks.position.z = -52;

  const orchardCloverGeo = createCloverClusterGeometry();
  const deckCloverCount = 90;
  const deckCloverInst = new THREE.InstancedMesh(orchardCloverGeo, mats.cloverLeaf, deckCloverCount);
  const deckCloverDummy = new THREE.Object3D();
  for (let i = 0; i < deckCloverCount; i++) {
    const isFront = i < 48;
    const cx = (rng() - 0.5) * 13.8;
    const cz = isFront ? 2.02 + rng() * 0.28 : -(1.92 + rng() * 0.25);
    const sc = 0.85 + rng() * 0.85;
    deckCloverDummy.position.set(cx, 0.008, cz);
    deckCloverDummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
    deckCloverDummy.scale.set(sc, sc, sc);
    deckCloverDummy.updateMatrix();
    deckCloverInst.setMatrixAt(i, deckCloverDummy.matrix);
  }
  deckCloverInst.instanceMatrix.needsUpdate = true;
  group.add(deckCloverInst);

  const hillClovers = scatterInstancedClutter(group, orchardCloverGeo, mats.cloverLeaf, {
    count: 140,
    areaSize: 66,
    heightFn: orchardHeight,
    excludeRadius: 12.5,
    minScale: 1.3,
    maxScale: 2.4,
    seed: 4202,
    castShadow: false,
  });
  hillClovers.position.z = -52;

  // 5. Drifting Pastel Blossom Petals (GPU InstancedMesh)
  const petalCount = 150;
  const petalGeo = createPetalGeometry();
  const petalMat = new THREE.MeshStandardMaterial({
    color: '#ffd1e8',
    emissive: new THREE.Color('#ff9ec9'),
    emissiveIntensity: 0.25,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const petalInst = new THREE.InstancedMesh(petalGeo, petalMat, petalCount);
  const petalData = [];
  const cTmp = new THREE.Color();
  const petalPalette = ['#ffd1e8', '#fff0a6', '#bae6fd', '#bbf7d0'];
  for (let i = 0; i < petalCount; i++) {
    petalData.push({
      x: (rng() - 0.5) * 34,
      y: -2 + rng() * 16,
      z: -14 + rng() * 20,
      vy: 0.45 + rng() * 0.65,
      vx: 0.5 + rng() * 0.7,
      phase: rng() * Math.PI * 2,
      scale: 0.65 + rng() * 0.75,
    });
    cTmp.set(petalPalette[i % petalPalette.length]);
    petalInst.setColorAt(i, cTmp);
  }
  if (petalInst.instanceColor) petalInst.instanceColor.needsUpdate = true;
  group.add(petalInst);

  // 6. Animated Giant Bouncy Painted Egg Hazard
  const giantEgg = new THREE.Mesh(createEggGeometry(0.74, 1.38, 20, 16), mats.easterEggPaint);
  giantEgg.castShadow = true;
  giantEgg.visible = false;
  group.add(giantEgg);

  const eggWarnRingMat = new THREE.MeshBasicMaterial({
    color: '#fbbf24',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const eggWarnRing = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.05, 28), eggWarnRingMat);
  eggWarnRing.rotation.x = -Math.PI / 2;
  eggWarnRing.position.set(0, 0.03, 0);
  eggWarnRing.visible = false;
  group.add(eggWarnRing);

  const dummy = new THREE.Object3D();

  return {
    group,
    reflectors: [],
    update(dt, simState, elapsedSec) {
      // Animate bouncy clover pads (elastic damped squash-and-stretch!)
      for (const pad of bouncyPads.values()) {
        if (pad.energy > 0.002) {
          pad.phase += dt * 22.0;
          pad.energy *= Math.exp(-dt * 4.8);
          const osc = -Math.sin(pad.phase) * pad.energy;
          const sy = THREE.MathUtils.clamp(1.0 + osc * 0.42, 0.58, 1.34);
          const sxz = 1.0 / Math.sqrt(Math.max(sy, 0.35));
          pad.pivot.scale.set(sxz, sy, sxz);
          pad.pivot.position.y = osc * 0.18;
          pad.auraMat.emissiveIntensity = 2.45 + pad.energy * 2.5;
        } else {
          // Subtle living idle breath
          const breath = Math.sin(elapsedSec * 2.4) * 0.015;
          pad.pivot.scale.set(1.0 - breath * 0.4, 1.0 + breath, 1.0 - breath * 0.4);
          pad.pivot.position.y = 0;
          pad.auraMat.emissiveIntensity = 2.2;
        }
      }

      // Drift & tumble pastel blossom petals
      for (let i = 0; i < petalCount; i++) {
        const p = petalData[i];
        p.y -= p.vy * dt;
        p.x += (p.vx + Math.sin(elapsedSec * 1.4 + p.phase) * 0.55) * dt;
        if (p.y < -2.5) {
          p.y = 14.0;
          p.x = -17 + ((i * 7.3) % 34);
        }
        if (p.x > 18) p.x = -18;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(
          elapsedSec * 1.8 + p.phase,
          elapsedSec * 2.2 + p.phase * 0.7,
          Math.sin(elapsedSec * 2.6 + p.phase)
        );
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        petalInst.setMatrixAt(i, dummy.matrix);
      }
      petalInst.instanceMatrix.needsUpdate = true;

      // Giant Bouncy Egg Hazard (synced 1:1 with simulation.js hz.x / hz.y bounce trajectory!)
      const hz = resolveHazardState('cottontail_orchard', simState);
      if (hz.phase === 'warning') {
        eggWarnRing.visible = true;
        eggWarnRing.position.x = hz.direction >= 0 ? -6.2 : 6.2;
        const sc = 0.7 + 0.45 * Math.abs(Math.sin(elapsedSec * 12.0));
        eggWarnRing.scale.set(sc, sc, 1);
        eggWarnRingMat.opacity = 0.65;
        giantEgg.visible = false;
      } else if (hz.phase === 'active') {
        eggWarnRing.visible = false;
        giantEgg.visible = true;
        const eggBottomY = hz.hasSimY
          ? Math.max(0.0, hz.y - 0.8)
          : Math.abs(Math.sin(hz.progress * Math.PI * 3.0)) * 2.1;
        const normBounce = THREE.MathUtils.clamp(eggBottomY / 2.1, 0, 1);
        const squash = normBounce < 0.16 ? 1.0 - (0.16 - normBounce) * 1.9 : 1.0 + normBounce * 0.14;
        const stretchXZ = 1.0 / Math.sqrt(Math.max(squash, 0.45));
        giantEgg.position.set(hz.x, eggBottomY, 0.05);
        giantEgg.scale.set(stretchXZ, squash, stretchXZ);
        giantEgg.rotation.z = -hz.x * 0.55;
      } else {
        eggWarnRing.visible = false;
        giantEgg.visible = false;
      }
    },
    triggerPlatformBounce(platformId) {
      const pad = bouncyPads.get(platformId);
      if (pad) {
        pad.energy = 1.0;
        pad.phase = 0.0;
      }
    },
  };
}

// ===========================================================================
// STAGE 4: VALENTINE CLOUD SANCTUARY
// ===========================================================================
function buildValentineSanctuaryStage(mats) {
  const stageCfg = STAGES.valentine_sanctuary;
  const { mainDeck, platforms } = stageCfg;
  const deckW = mainDeck.maxX - mainDeck.minX; // 14.4m
  const deckD = mainDeck.depth;                // 4.8m
  const group = new THREE.Group();
  group.name = 'stage_valentine_sanctuary';
  const rng = makeRng(214);

  const floatingHearts = [];
  const updraftMats = [];

  // 1. Rose-Quartz Veined Marble Sky Temple Deck + Hammered Rose-Gold Trim (flush top y = 0.0)
  const templeDeck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.34, deckD), mats.roseMarble);
  templeDeck.position.set(0, -0.17, 0);
  templeDeck.receiveShadow = true;
  templeDeck.castShadow = true;
  group.add(templeDeck);

  // Gleaming hammered rose-gold beveled border rails
  const rgFront = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.16, 0.16, 0.18), mats.roseGold);
  rgFront.position.set(0, -0.09, deckD * 0.5 + 0.04);
  group.add(rgFront);
  const rgBack = rgFront.clone();
  rgBack.position.z = -deckD * 0.5 - 0.04;
  group.add(rgBack);
  for (const sx of [-(deckW * 0.5 + 0.04), deckW * 0.5 + 0.04]) {
    const rgSide = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, deckD + 0.24), mats.roseGold);
    rgSide.position.set(sx, -0.09, 0);
    group.add(rgSide);
  }

  // Subtle inlaid rose-gold medallion flush in deck center
  const medallion = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.82, 32), mats.roseGold);
  medallion.rotation.x = -Math.PI / 2;
  medallion.position.set(0, 0.005, 0);
  group.add(medallion);

  // Stepped classical marble entablature & gilded celestial underside spire
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(deckW - 1.1, 0.65, deckD - 0.8), mats.roseMarbleLight);
  tier1.position.set(0, -0.66, 0);
  tier1.castShadow = true;
  group.add(tier1);

  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(deckW - 2.8, 0.72, deckD - 1.6), mats.roseMarble);
  tier2.position.set(0, -1.34, 0);
  group.add(tier2);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(4.4, 3.6, 8), mats.roseMarbleLight);
  spire.rotation.x = Math.PI;
  spire.scale.set(1.2, 1.0, 0.45);
  spire.position.set(0, -3.45, 0);
  group.add(spire);

  const spireFinial = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), mats.roseGold);
  spireFinial.position.set(0, -5.3, 0);
  group.add(spireFinial);

  // 2. Glowing Heart Braziers at rear sanctuary corners
  const roseFlameMat = createFlameMaterial('#fff3f8', '#ff6fa5', '#fbbf24');
  const smallHeartGeo = createHeartGeometry(0.32, 0.08);
  for (const sx of [-6.55, 6.55]) {
    const pedestal = new THREE.Group();
    pedestal.position.set(sx, 0.0, -1.82);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.95, 10), mats.roseMarbleLight);
    col.position.y = 0.48;
    pedestal.add(col);

    const lotus = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.28, 0.28, 10), mats.roseGold);
    lotus.position.y = 1.06;
    pedestal.add(lotus);

    const heartBadge = new THREE.Mesh(smallHeartGeo, mats.roseCrystalGlow);
    heartBadge.position.set(0, 1.12, 0.42);
    pedestal.add(heartBadge);

    const flameGeo = new THREE.PlaneGeometry(0.76, 1.12, 4, 8);
    flameGeo.translate(0, 0.52, 0);
    for (let i = 0; i < 2; i++) {
      const f = new THREE.Mesh(flameGeo, roseFlameMat);
      f.position.y = 1.15;
      f.rotation.y = (i * Math.PI) / 2;
      pedestal.add(f);
    }

    const pt = new THREE.PointLight('#ff8ab8', 4.4, 11.0, 1.8);
    pt.position.set(0, 1.75, 0.25);
    pedestal.add(pt);

    group.add(pedestal);
  }

  // 3. 3 Suspended Rose-Gold Marble Archway Platforms (Exact STAGES.valentine_sanctuary.platforms!)
  const dropCrystalGeo = new THREE.OctahedronGeometry(0.22, 0);
  for (const plat of platforms) {
    const w = plat.maxX - plat.minX;
    const cx = (plat.minX + plat.maxX) * 0.5;
    const pGroup = new THREE.Group();
    pGroup.position.set(cx, plat.y, 0);

    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, 1.44), mats.roseMarble);
    slab.position.y = -0.11; // top flush at plat.y!
    slab.receiveShadow = true;
    slab.castShadow = true;
    pGroup.add(slab);

    // Hammered rose-gold perimeter molding
    const trimF = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.09, 0.08), mats.roseGold);
    trimF.position.set(0, -0.07, 0.74);
    pGroup.add(trimF);
    const trimB = trimF.clone();
    trimB.position.z = -0.74;
    pGroup.add(trimB);

    // Graceful inverted rose-gold underside archway rib
    const underArch = new THREE.Mesh(
      new THREE.TorusGeometry(w * 0.36, 0.075, 8, 22, Math.PI),
      mats.roseGold
    );
    underArch.rotation.z = Math.PI;
    underArch.scale.set(1.0, 0.55, 1.0);
    underArch.position.y = -0.22;
    pGroup.add(underArch);

    const crystal = new THREE.Mesh(dropCrystalGeo, mats.roseCrystalGlow);
    crystal.scale.set(0.85, 1.65, 0.85);
    crystal.position.y = -0.68;
    pGroup.add(crystal);

    group.add(pGroup);
  }

  // 4. Classical Fluted Marble Columns & Gilded Winged Heart Monuments
  const columnShaftGeo = new THREE.CylinderGeometry(0.42, 0.48, 6.4, 14);
  const capitalGeo = new THREE.BoxGeometry(1.18, 0.34, 1.18);
  const colPositions = [
    [-9.5, -1.6, -8.5],
    [-6.2, -1.2, -10.5],
    [6.2, -1.2, -10.5],
    [9.5, -1.6, -8.5],
    [-14.5, 0.5, -18.5],
    [-11.2, 0.5, -19.5],
    [11.2, 0.5, -19.5],
    [14.5, 0.5, -18.5],
  ];
  for (const [cx, cy, cz] of colPositions) {
    const colGrp = new THREE.Group();
    colGrp.position.set(cx, cy, cz);

    const base = new THREE.Mesh(capitalGeo, mats.roseGold);
    base.position.y = 0.17;
    colGrp.add(base);

    const shaft = new THREE.Mesh(columnShaftGeo, mats.roseMarbleLight);
    shaft.position.y = 3.5;
    colGrp.add(shaft);

    const cap = new THREE.Mesh(capitalGeo, mats.roseGold);
    cap.position.y = 6.82;
    colGrp.add(cap);

    group.add(colGrp);
  }

  // Gilded Winged Heart Monuments (Center grand sanctuary + flanking terraces!)
  const heartGeoBig = createHeartGeometry(1.15, 0.38);
  const wingRightGeo = createWingGeometry(1, 1.25);
  const wingLeftGeo = createWingGeometry(-1, 1.25);

  const monumentSpecs = [
    { x: 0.0, y: 1.8, z: -20.5, s: 1.38, rotY: 0 },
    { x: -13.0, y: 2.2, z: -18.5, s: 0.92, rotY: 0.32 },
    { x: 13.0, y: 2.2, z: -18.5, s: 0.92, rotY: -0.32 },
  ];
  for (const ms of monumentSpecs) {
    const mon = new THREE.Group();
    mon.position.set(ms.x, ms.y, ms.z);
    mon.rotation.y = ms.rotY;
    mon.scale.setScalar(ms.s);

    const altar = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1.9, 10.5, 14), mats.roseMarbleLight);
    altar.position.y = -6.1;
    mon.add(altar);

    const altarRim = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.25, 0.52, 14), mats.roseGold);
    altarRim.position.y = -0.78;
    mon.add(altarRim);

    const arch = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.34, 10, 28, Math.PI), mats.roseGold);
    arch.position.y = 1.8;
    mon.add(arch);

    const wL = new THREE.Mesh(wingLeftGeo, mats.roseGold);
    wL.position.set(-0.65, 2.2, -0.15);
    mon.add(wL);
    const wR = new THREE.Mesh(wingRightGeo, mats.roseGold);
    wR.position.set(0.65, 2.2, -0.15);
    mon.add(wR);

    const heart = new THREE.Mesh(heartGeoBig, mats.roseCrystalGlow);
    heart.position.set(0, 2.35, 0.15);
    mon.add(heart);
    floatingHearts.push({ mesh: heart, baseY: 2.35, phase: ms.x * 0.4 });

    group.add(mon);
  }

  // 5. Soft Luminous Sunlit Pink-and-Gold Cloud Sea beneath the Arena (GPU InstancedMesh!)
  const cloudCount = 145;
  const cloudGeo = new THREE.IcosahedronGeometry(2.6, 2);
  const cloudInst = new THREE.InstancedMesh(cloudGeo, mats.cloudPuff, cloudCount);
  const cloudData = [];
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const cloudTints = ['#ffe4ec', '#ffd3c4', '#fbcfe8', '#fde6cc'];
  for (let i = 0; i < cloudCount; i++) {
    const cx = (rng() - 0.5) * 115;
    const cy = -7.2 - rng() * 8.5;
    const cz = -52 + rng() * 64;
    const sx = 1.4 + rng() * 2.4;
    const sy = 0.42 + rng() * 0.42;
    const sz = 1.1 + rng() * 1.9;
    cloudData.push({ x: cx, y: cy, z: cz, sx, sy, sz, speed: 0.25 + rng() * 0.4, phase: rng() * Math.PI * 2 });

    dummy.position.set(cx, cy, cz);
    dummy.rotation.set(0, rng() * Math.PI, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    cloudInst.setMatrixAt(i, dummy.matrix);
    cTmp.set(cloudTints[i % cloudTints.length]);
    cloudInst.setColorAt(i, cTmp);
  }
  cloudInst.instanceMatrix.needsUpdate = true;
  if (cloudInst.instanceColor) cloudInst.instanceColor.needsUpdate = true;
  group.add(cloudInst);

  // 6. Drifting Rose Petals (GPU InstancedMesh)
  const petalCount = 160;
  const petalMat = new THREE.MeshStandardMaterial({
    color: '#fb7185',
    emissive: new THREE.Color('#e11d48'),
    emissiveIntensity: 0.25,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });
  const petalInst = new THREE.InstancedMesh(createPetalGeometry(), petalMat, petalCount);
  const petalData = [];
  for (let i = 0; i < petalCount; i++) {
    petalData.push({
      x: (rng() - 0.5) * 32,
      y: -3 + rng() * 16,
      z: -14 + rng() * 20,
      vy: 0.55 + rng() * 0.75,
      phase: rng() * Math.PI * 2,
      scale: 0.7 + rng() * 0.75,
    });
    cTmp.set(i % 3 === 0 ? '#fda4af' : i % 3 === 1 ? '#f43f5e' : '#ffe4e6');
    petalInst.setColorAt(i, cTmp);
  }
  if (petalInst.instanceColor) petalInst.instanceColor.needsUpdate = true;
  group.add(petalInst);

  // 7. Animated Shimmering Vertical Rose Thermal Updraft Ribbons (Hazard!)
  const updraftLanes = [-6.2, -3.4, 0.0, 3.4, 6.2];
  const updraftGeo = new THREE.PlaneGeometry(1.15, 9.5, 4, 24);
  updraftGeo.translate(0, 4.75, 0);
  for (let i = 0; i < updraftLanes.length; i++) {
    const uMat = createUpdraftRibbonMaterial();
    const ribA = new THREE.Mesh(updraftGeo, uMat);
    ribA.position.set(updraftLanes[i], -0.4, 0.15);
    group.add(ribA);

    const ribB = new THREE.Mesh(updraftGeo, uMat);
    ribB.position.set(updraftLanes[i], -0.4, -0.15);
    ribB.rotation.y = Math.PI * 0.5;
    group.add(ribB);

    updraftMats.push(uMat);
  }

  return {
    group,
    reflectors: [],
    update(dt, simState, elapsedSec) {
      roseFlameMat.uniforms.uTime.value = elapsedSec;

      // Gently levitate & turn faceted crystal hearts inside winged monuments
      for (let i = 0; i < floatingHearts.length; i++) {
        const h = floatingHearts[i];
        h.mesh.position.y = h.baseY + Math.sin(elapsedSec * 2.1 + h.phase) * 0.22;
        h.mesh.rotation.y = Math.sin(elapsedSec * 0.9 + h.phase) * 0.35;
      }

      // Gently drift & undulate sunlit pink-and-gold cloud sea
      for (let i = 0; i < cloudCount; i++) {
        const c = cloudData[i];
        c.x += c.speed * dt;
        if (c.x > 60) c.x = -60;
        dummy.position.set(c.x, c.y + Math.sin(elapsedSec * 0.55 + c.phase) * 0.32, c.z);
        dummy.rotation.set(0, c.phase * 0.25, 0);
        dummy.scale.set(c.sx, c.sy, c.sz);
        dummy.updateMatrix();
        cloudInst.setMatrixAt(i, dummy.matrix);
      }
      cloudInst.instanceMatrix.needsUpdate = true;

      // Thermal Updraft hazard state + rose petal upward drift boost
      const hz = resolveHazardState('valentine_sanctuary', simState);
      const updraftIntensity =
        hz.phase === 'active'
          ? 0.92
          : hz.phase === 'warning'
            ? 0.22 + 0.18 * Math.abs(Math.sin(elapsedSec * 10.0))
            : 0.0;
      const petalLiftMult = hz.phase === 'active' ? 3.2 : 1.0;

      for (let i = 0; i < updraftMats.length; i++) {
        updraftMats[i].uniforms.uTime.value = elapsedSec + i * 0.55;
        updraftMats[i].uniforms.uIntensity.value = updraftIntensity;
      }

      for (let i = 0; i < petalCount; i++) {
        const p = petalData[i];
        p.y += p.vy * petalLiftMult * dt;
        p.x += Math.sin(elapsedSec * 1.6 + p.phase) * 0.55 * dt;
        if (p.y > 13.5) {
          p.y = -3.2;
        }
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(elapsedSec * 1.9 + p.phase, elapsedSec * 1.5, Math.cos(elapsedSec * 2.1 + p.phase));
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        petalInst.setMatrixAt(i, dummy.matrix);
      }
      petalInst.instanceMatrix.needsUpdate = true;
    },
    triggerPlatformBounce() {},
  };
}

// ===========================================================================
// Stage Manager Public API
// ===========================================================================
const STAGE_BUILDERS = {
  north_pole: buildNorthPoleStage,
  emerald_cliffs: buildEmeraldCliffsStage,
  cottontail_orchard: buildCottontailOrchardStage,
  valentine_sanctuary: buildValentineSanctuaryStage,
};

export function createStageManager(scene, renderer) {
  const mats = createMaterialBank(renderer);
  const stageCache = new Map();
  let currentStageId = null;
  let activeStageEntry = null;

  function loadStage(stageId) {
    const resolvedId = STAGE_BUILDERS[stageId] ? stageId : 'north_pole';

    if (activeStageEntry && currentStageId === resolvedId) {
      return STAGES[resolvedId];
    }

    if (activeStageEntry) {
      scene.remove(activeStageEntry.group);
    }

    let entry = stageCache.get(resolvedId);
    if (!entry) {
      entry = STAGE_BUILDERS[resolvedId](mats);
      stageCache.set(resolvedId, entry);
    }

    scene.add(entry.group);
    activeStageEntry = entry;
    currentStageId = resolvedId;
    return STAGES[resolvedId];
  }

  function getCurrentStageId() {
    return currentStageId;
  }

  function update(dt = 0.0166, simState = null, elapsedSec = 0.0) {
    const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.0166, 0.0), 0.05);
    const safeElapsed = Number.isFinite(elapsedSec) ? elapsedSec : 0.0;

    mats.updateWind(safeElapsed);

    if (activeStageEntry) {
      if (simState && Array.isArray(simState.bouncedPlatforms)) {
        for (let i = 0; i < simState.bouncedPlatforms.length; i++) {
          triggerPlatformBounce(simState.bouncedPlatforms[i]);
        }
      }
      activeStageEntry.update(safeDt, simState, safeElapsed);
    }
  }

  function triggerPlatformBounce(platformId) {
    if (activeStageEntry && typeof activeStageEntry.triggerPlatformBounce === 'function') {
      activeStageEntry.triggerPlatformBounce(platformId);
    }
  }

  function dispose() {
    if (activeStageEntry) {
      scene.remove(activeStageEntry.group);
      activeStageEntry = null;
    }
    for (const entry of stageCache.values()) {
      for (const refl of entry.reflectors || []) {
        if (typeof refl.dispose === 'function') refl.dispose();
      }
    }
    stageCache.clear();
  }

  return {
    loadStage,
    getCurrentStageId,
    update,
    triggerPlatformBounce,
    getStageGroup: () => (activeStageEntry ? activeStageEntry.group : null),
    dispose,
  };
}
