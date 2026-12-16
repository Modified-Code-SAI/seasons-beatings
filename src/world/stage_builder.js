/**
 * Season's Beatings — 2.5D Layered Illustrated Parallax Arenas
 *
 * Renders all 4 Holiday Arenas (North Pole Rooftop Workshop, Emerald Pot-o'-Gold Cliffs,
 * Cottontail Floating Orchard, Valentine Cloud Sanctuary) as cohesive Hybrid Pixar-Meets-Arcade-Cartoon
 * 2.5D layered dioramas aligned 1:1 with `STAGES[id]` collision bounds:
 *   - Layer 1: Ray-locked Panoramic Illustrated Sky & Vista (`assets/backdrops/<stage>.jpg`)
 *              with soft contrast harmony so foreground cartoon brawlers ALWAYS pop cleanly
 *   - Layer 2: Crisp Illustrated Main Stage Deck Facade (`assets/sprites/arenas/<stage>/deck.webp`)
 *              calibrated automatically via `walkTopRatio` so fighter boots stand 100% flush on y=0
 *   - Layer 3: Crisp Illustrated Floating Platforms (`assets/sprites/arenas/<stage>/platform.webp`)
 *              with subtle glowing gold/cyan arcade under-lights and live Cottontail spring bounce
 *   - Layer 4: Live atmospheric effects (drifting snowflakes, cherry blossoms, rose petals, golden
 *              canyon embers, flickering lantern/brazier glows, shimmering Valentine updrafts, and
 *              subtle planar rain puddle shimmer on Emerald Cliffs!)
 *   - Look-Dev Studio Mode: Pixar dark-slate vignette cyclorama with glossy studio floor sheen!
 */

import * as THREE from 'three';
import { STAGES, STAGE_IDS } from '../core/contracts.js';

const DEFAULT_ARENA_METRICS = {
  north_pole: {
    deck: { path: './assets/sprites/arenas/north_pole/deck.webp', aspect: 4.718, walkTopRatio: 0.028 },
    platform: { path: './assets/sprites/arenas/north_pole/platform.webp', aspect: 2.87, walkTopRatio: 0.030 },
  },
  emerald_cliffs: {
    deck: { path: './assets/sprites/arenas/emerald_cliffs/deck.webp', aspect: 2.504, walkTopRatio: 0.265 },
    platform: { path: './assets/sprites/arenas/emerald_cliffs/platform.webp', aspect: 5.161, walkTopRatio: 0.062 },
  },
  cottontail_orchard: {
    deck: { path: './assets/sprites/arenas/cottontail_orchard/deck.webp', aspect: 2.983, walkTopRatio: 0.210 },
    platform: { path: './assets/sprites/arenas/cottontail_orchard/platform.webp', aspect: 3.204, walkTopRatio: 0.052 },
  },
  valentine_sanctuary: {
    deck: { path: './assets/sprites/arenas/valentine_sanctuary/deck.webp', aspect: 3.319, walkTopRatio: 0.012 },
    platform: { path: './assets/sprites/arenas/valentine_sanctuary/platform.webp', aspect: 5.079, walkTopRatio: 0.028 },
  },
};

const STAGE_BACKDROP_PATHS = {
  north_pole: './assets/backdrops/north_pole.jpg',
  emerald_cliffs: './assets/backdrops/emerald_cliffs.jpg',
  cottontail_orchard: './assets/backdrops/cottontail_orchard.jpg',
  valentine_sanctuary: './assets/backdrops/valentine_sanctuary.jpg',
};

const MOOD_BACKDROP_TINT = {
  aurora_twilight: new THREE.Color('#eef4ff'),
  golden_hour: new THREE.Color('#ffe9c2'),
  high_fantasy_day: new THREE.Color('#ffffff'),
  rose_sunset: new THREE.Color('#ffecf3'),
  storm_noir: new THREE.Color('#9cb4db'),
};

const STAGE_GLOW_STYLE = {
  north_pole: { platGlow: '#fbbf24', altGlow: '#38bdf8', deckExtraW: 1.08, platExtraW: 1.12 },
  emerald_cliffs: { platGlow: '#fbbf24', altGlow: '#34d399', deckExtraW: 1.14, platExtraW: 1.08 },
  cottontail_orchard: { platGlow: '#34d399', altGlow: '#fbbf24', deckExtraW: 1.14, platExtraW: 1.08 },
  valentine_sanctuary: { platGlow: '#f472b6', altGlow: '#fde68a', deckExtraW: 1.10, platExtraW: 1.08 },
};

function makeRng(seed = 2026) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function createSoftGlowTexture(size = 128) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const h = size * 0.5;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h - 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.68)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.14)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
      uBrightness: { value: 0.90 },
      uTime: { value: 0.0 },
      uShimmerStrength: { value: 0.045 },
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
        // Subtle atmospheric haze & living aurora/sky shimmer so foreground cartoon fighters pop 100%!
        float skyMask = smoothstep(0.55, 0.96, vUv.y);
        float wave = sin(vUv.x * 10.5 + uTime * 0.65) * cos(vUv.y * 7.5 - uTime * 0.42);
        float shimmer = 1.0 + wave * uShimmerStrength * skyMask;
        // Soft mid-band contrast softening directly behind the fighting deck
        float fightBand = smoothstep(0.18, 0.46, vUv.y) * (1.0 - smoothstep(0.58, 0.88, vUv.y));
        vec3 col = tex * uTint * uBrightness * shimmer;
        col = mix(col, col * 0.92 + vec3(0.03, 0.04, 0.07), fightBand * 0.16);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createLookDevStudioGroup() {
  const grp = new THREE.Group();
  grp.name = 'PixarLookDevStudio';
  grp.visible = false;

  const wallGeo = new THREE.PlaneGeometry(46, 28, 8, 8);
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
        vec2 c = (vUv - vec2(0.5, 0.42)) * vec2(1.22, 1.12);
        float d = clamp(length(c), 0.0, 1.30);
        vec3 centerCol = vec3(0.046, 0.060, 0.078);
        vec3 midCol = vec3(0.020, 0.028, 0.040);
        vec3 edgeCol = vec3(0.007, 0.011, 0.018);
        vec3 col = mix(centerCol, midCol, smoothstep(0.06, 0.56, d));
        col = mix(col, edgeCol, smoothstep(0.46, 1.06, d));
        float floorBand = smoothstep(0.50, 0.06, vUv.y) * (1.0 - smoothstep(0.32, 0.95, abs(vUv.x - 0.5) * 1.45));
        col += vec3(0.022, 0.028, 0.036) * floorBand;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.set(0, 2.0, -7.2);
  grp.add(wall);

  const sheenTex = createSoftGlowTexture(256);
  const sheenFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 1.8),
    new THREE.MeshBasicMaterial({
      map: sheenTex,
      color: '#7da6cf',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  sheenFloor.position.set(0, 0.02, -0.15);
  grp.add(sheenFloor);

  return grp;
}

function createAmbientParticles(count, bounds, colorHex, size, speedY, driftX, glowTex, seed = 99) {
  const rng = makeRng(seed);
  const pos = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3 + 0] = bounds.minX + rng() * (bounds.maxX - bounds.minX);
    pos[i * 3 + 1] = bounds.minY + rng() * (bounds.maxY - bounds.minY);
    pos[i * 3 + 2] = bounds.minZ + rng() * (bounds.maxZ - bounds.minZ);
    vel[i * 3 + 0] = (rng() - 0.5) * driftX;
    vel[i * 3 + 1] = speedY * (0.65 + rng() * 0.7);
    vel[i * 3 + 2] = rng() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: colorHex,
    map: glowTex,
    size,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.renderOrder = 35;

  function update(dt, t) {
    for (let i = 0; i < count; i++) {
      let x = pos[i * 3 + 0] + (vel[i * 3 + 0] + Math.sin(t * 1.4 + vel[i * 3 + 2]) * 0.35) * dt;
      let y = pos[i * 3 + 1] + vel[i * 3 + 1] * dt;
      if (speedY < 0 && y < bounds.minY) y = bounds.maxY;
      if (speedY > 0 && y > bounds.maxY) y = bounds.minY;
      if (x < bounds.minX) x = bounds.maxX;
      if (x > bounds.maxX) x = bounds.minX;
      pos[i * 3 + 0] = x;
      pos[i * 3 + 1] = y;
    }
    geo.attributes.position.needsUpdate = true;
  }

  return { points, update, dispose: () => { geo.dispose(); mat.dispose(); } };
}

function createUpdraftRibbonMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0.0 },
      uIntensity: { value: 0.22 },
      uColorA: { value: new THREE.Color('#fda4af') },
      uColorB: { value: new THREE.Color('#fef08a') },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.x += sin(uv.y * 6.5 - uTime * 3.8 + position.x) * 0.24;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      void main() {
        float xFade = 1.0 - smoothstep(0.0, 0.5, abs(vUv.x - 0.5));
        float yFade = smoothstep(0.0, 0.20, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
        float streak = 0.55 + 0.45 * sin(vUv.y * 18.0 - uTime * 9.0);
        vec3 col = mix(uColorA, uColorB, vUv.y);
        gl_FragColor = vec4(col, xFade * yFade * streak * uIntensity * 0.42);
      }
    `,
  });
}

export function createStageManager(scene, renderer) {
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4) : 4;
  const texLoader = new THREE.TextureLoader();
  const glowTex = createSoftGlowTexture(128);

  const root = new THREE.Group();
  root.name = 'ActiveHolidayStage25DRoot';
  scene.add(root);

  const vistaMat = createVistaBackdropMaterial();
  const vistaMesh = new THREE.Mesh(new THREE.PlaneGeometry(92, 51.75, 4, 4), vistaMat);
  vistaMesh.name = 'PainterlyPixarVistaBackdrop';
  vistaMesh.position.set(0, 2.8, -26.0);
  vistaMesh.frustumCulled = false;
  scene.add(vistaMesh);
  const _camForward = new THREE.Vector3();

  const studioGroup = createLookDevStudioGroup();
  scene.add(studioGroup);

  const arenaMetrics = { ...DEFAULT_ARENA_METRICS };
  const backdropCache = new Map();
  const deckTexCache = new Map();
  const platTexCache = new Map();

  let currentStageId = null;
  let currentMood = 'aurora_twilight';
  let lookDevStudioActive = false;
  let activeBuilt = null;
  let activeUpdaters = [];
  let activeDisposers = [];
  let activeBouncyPads = new Map();

  function _loadTex(url) {
    return new Promise((resolve) => {
      texLoader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = maxAniso;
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

  async function preloadAll() {
    try {
      const resp = await fetch('./assets/sprites/sprites_manifest.json');
      if (resp.ok) {
        const data = await resp.json();
        if (data?.arenas) {
          for (const [k, v] of Object.entries(data.arenas)) arenaMetrics[k] = v;
        }
      }
    } catch (_) {}

    const tasks = [];
    for (const sid of STAGE_IDS) {
      const bUrl = STAGE_BACKDROP_PATHS[sid];
      const aMeta = arenaMetrics[sid] || DEFAULT_ARENA_METRICS[sid];
      tasks.push(_loadTex(bUrl).then((t) => { if (t) backdropCache.set(sid, t); }));
      tasks.push(_loadTex(aMeta.deck.path).then((t) => { if (t) deckTexCache.set(sid, t); }));
      tasks.push(_loadTex(aMeta.platform.path).then((t) => { if (t) platTexCache.set(sid, t); }));
    }
    await Promise.all(tasks);
    if (currentStageId) _rebuildActiveStage(currentStageId);
  }

  function _clearActiveStage() {
    for (const fn of activeDisposers) fn();
    activeDisposers = [];
    activeUpdaters = [];
    activeBouncyPads = new Map();
    if (activeBuilt) {
      root.remove(activeBuilt);
      activeBuilt = null;
    }
  }

  function _rebuildActiveStage(stageId) {
    _clearActiveStage();
    const stage = STAGES[stageId] || STAGES.north_pole;
    const meta = arenaMetrics[stageId] || DEFAULT_ARENA_METRICS[stageId];
    const style = STAGE_GLOW_STYLE[stageId] || STAGE_GLOW_STYLE.north_pole;

    // Bind sky vista backdrop
    const bTex = backdropCache.get(stageId);
    if (bTex) {
      vistaMat.uniforms.uMap.value = bTex;
      vistaMesh.visible = !lookDevStudioActive;
    }
    vistaMat.uniforms.uShimmerStrength.value = stageId === 'north_pole' ? 0.055 : 0.025;

    const grp = new THREE.Group();
    grp.name = `Stage25D_${stageId}`;

    // -----------------------------------------------------------------------
    // 1. Main Playable Illustrated Stage Deck (walkTopRatio locked to y = 0.0!)
    // -----------------------------------------------------------------------
    const deckW = (stage.mainDeck.maxX - stage.mainDeck.minX) * style.deckExtraW;
    const deckH = deckW / Math.max(meta.deck.aspect || 3.2, 1.0);
    const deckTex = deckTexCache.get(stageId) || null;
    const deckGeo = new THREE.PlaneGeometry(deckW, deckH);
    const deckMat = new THREE.MeshBasicMaterial({
      map: deckTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    // Shift Y so the measured walkable deck top row sits EXACTLY on y = 0.0 (mainDeck.topY)!
    const walkTop = meta.deck.walkTopRatio ?? 0.03;
    const deckCenterY = stage.mainDeck.topY - (0.5 - walkTop) * deckH + 0.06;
    deckMesh.position.set(0, deckCenterY, -0.06);
    deckMesh.renderOrder = 5;
    grp.add(deckMesh);
    activeDisposers.push(() => { deckGeo.dispose(); deckMat.dispose(); });

    // Subtle glowing edge rim highlights along main deck top
    const topStripGeo = new THREE.PlaneGeometry(stage.mainDeck.maxX - stage.mainDeck.minX, 0.07);
    const topStripMat = new THREE.MeshBasicMaterial({
      color: style.platGlow,
      transparent: true,
      opacity: 0.20,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const topStrip = new THREE.Mesh(topStripGeo, topStripMat);
    topStrip.position.set(0, stage.mainDeck.topY + 0.01, -0.02);
    topStrip.renderOrder = 6;
    grp.add(topStrip);
    activeDisposers.push(() => { topStripGeo.dispose(); topStripMat.dispose(); });

    // -----------------------------------------------------------------------
    // 2. Illustrated Floating Platforms (1:1 aligned to STAGES[id].platforms!)
    // -----------------------------------------------------------------------
    const platTex = platTexCache.get(stageId) || null;
    stage.platforms.forEach((plat, idx) => {
      const pHolder = new THREE.Group();
      const cx = 0.5 * (plat.minX + plat.maxX);
      const physW = plat.maxX - plat.minX;
      const drawW = physW * style.platExtraW;
      const drawH = drawW / Math.max(meta.platform.aspect || 3.0, 1.0);
      const pWalkTop = meta.platform.walkTopRatio ?? 0.03;

      const pGeo = new THREE.PlaneGeometry(drawW, drawH);
      const pMat = new THREE.MeshBasicMaterial({
        map: platTex,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const pMesh = new THREE.Mesh(pGeo, pMat);
      pMesh.position.set(0, -(0.5 - pWalkTop) * drawH + 0.04, 0);
      pMesh.renderOrder = 7;
      pHolder.add(pMesh);

      // Soft arcade gold/cyan under-glow aura (like the reference game & Plate 2 hover-sleighs!)
      const glowGeo = new THREE.PlaneGeometry(drawW * 1.14, drawH * 0.85);
      const glowMat = new THREE.MeshBasicMaterial({
        map: glowTex,
        color: idx === 2 ? style.altGlow : style.platGlow,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const glowMesh = new THREE.Mesh(glowGeo, glowMat);
      glowMesh.position.set(0, -drawH * 0.52, -0.04);
      glowMesh.renderOrder = 4;
      pHolder.add(glowMesh);

      pHolder.position.set(cx, plat.y, -0.04);
      grp.add(pHolder);
      activeDisposers.push(() => { pGeo.dispose(); pMat.dispose(); glowGeo.dispose(); glowMat.dispose(); });

      const baseY = plat.y;
      if (plat.bouncy) {
        const bounceObj = { group: pHolder, baseY, bounceT: 0 };
        activeBouncyPads.set(plat.id, bounceObj);
        activeUpdaters.push((dt, _sim, t) => {
          if (bounceObj.bounceT > 0) {
            bounceObj.bounceT = Math.max(0, bounceObj.bounceT - dt * 3.6);
            const spring = Math.sin(bounceObj.bounceT * Math.PI * 3.0) * bounceObj.bounceT;
            pHolder.scale.set(1 + spring * 0.14, 1 - spring * 0.24, 1);
            pHolder.position.y = baseY - spring * 0.18;
          } else {
            pHolder.scale.set(1, 1, 1);
            pHolder.position.y = baseY + Math.sin(t * 2.2 + idx * 1.4) * 0.05;
          }
          glowMat.opacity = 0.36 + 0.14 * Math.sin(t * 3.5 + idx);
        });
      } else {
        // Gentle buoyant hover drift on floating platforms!
        activeUpdaters.push((_dt, _sim, t) => {
          pHolder.position.y = baseY + Math.sin(t * 1.9 + idx * 1.7) * 0.045;
          glowMat.opacity = 0.34 + 0.12 * Math.sin(t * 2.8 + idx * 1.2);
        });
      }
    });

    // -----------------------------------------------------------------------
    // 3. Per-Stage Living Atmospheric Effects & Glows
    // -----------------------------------------------------------------------
    if (stageId === 'north_pole') {
      // Soft falling winter snowflakes + glowing warm amber lantern halos at deck corners!
      const snow = createAmbientParticles(
        130,
        { minX: -14, maxX: 14, minY: -5, maxY: 11, minZ: -3.5, maxZ: 2.5 },
        '#e8f6ff',
        0.18,
        -1.35,
        0.55,
        glowTex,
        101
      );
      grp.add(snow.points);
      activeDisposers.push(snow.dispose);

      const lanternGlows = [];
      for (const lx of [-8.0, 8.0]) {
        const lg = new THREE.Mesh(
          new THREE.PlaneGeometry(2.6, 2.6),
          new THREE.MeshBasicMaterial({
            map: glowTex,
            color: '#ffba42',
            transparent: true,
            opacity: 0.42,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        lg.position.set(lx, -1.95, 0.02);
        lg.renderOrder = 8;
        grp.add(lg);
        lanternGlows.push(lg);
        activeDisposers.push(() => { lg.geometry.dispose(); lg.material.dispose(); });
      }
      activeUpdaters.push((dt, _sim, t) => {
        snow.update(dt, t);
        lanternGlows.forEach((lg, i) => {
          lg.material.opacity = 0.36 + 0.12 * Math.sin(t * 7.2 + i * 2.3);
        });
      });
    } else if (stageId === 'emerald_cliffs') {
      // Golden sunlit canyon embers + flickering corner brazier glow halos!
      const embers = createAmbientParticles(
        90,
        { minX: -13, maxX: 13, minY: -3, maxY: 10, minZ: -2.5, maxZ: 2.0 },
        '#fcd34d',
        0.15,
        0.95,
        0.65,
        glowTex,
        202
      );
      grp.add(embers.points);
      activeDisposers.push(embers.dispose);

      const fireHalos = [];
      for (const bx of [-7.75, 7.75]) {
        const fh = new THREE.Mesh(
          new THREE.PlaneGeometry(3.2, 3.2),
          new THREE.MeshBasicMaterial({
            map: glowTex,
            color: '#ff9224',
            transparent: true,
            opacity: 0.48,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        fh.position.set(bx, 1.15, 0.02);
        fh.renderOrder = 8;
        grp.add(fh);
        fireHalos.push(fh);
        activeDisposers.push(() => { fh.geometry.dispose(); fh.material.dispose(); });
      }
      activeUpdaters.push((dt, _sim, t) => {
        embers.update(dt, t);
        fireHalos.forEach((fh, i) => {
          const s = 0.94 + 0.12 * Math.sin(t * 11.5 + i * 2.1);
          fh.scale.setScalar(s);
          fh.material.opacity = 0.38 + 0.14 * Math.sin(t * 14.0 + i);
        });
      });
    } else if (stageId === 'cottontail_orchard') {
      // Drifting pastel cherry blossom petals!
      const petals = createAmbientParticles(
        110,
        { minX: -14, maxX: 14, minY: -4, maxY: 11, minZ: -3.0, maxZ: 2.5 },
        '#fbcfe8',
        0.20,
        -0.95,
        1.15,
        glowTex,
        303
      );
      grp.add(petals.points);
      activeDisposers.push(petals.dispose);
      activeUpdaters.push((dt, _sim, t) => petals.update(dt, t));
    } else if (stageId === 'valentine_sanctuary') {
      // Floating crimson rose petals + glowing thermal updraft ribbons!
      const roses = createAmbientParticles(
        105,
        { minX: -14, maxX: 14, minY: -4, maxY: 11, minZ: -3.0, maxZ: 2.5 },
        '#fb7185',
        0.19,
        0.75,
        0.85,
        glowTex,
        404
      );
      grp.add(roses.points);
      activeDisposers.push(roses.dispose);

      const updraftMat = createUpdraftRibbonMaterial();
      const ribGeo = new THREE.PlaneGeometry(2.0, 9.2, 4, 16);
      for (const ux of [-3.6, 0.0, 3.6]) {
        const rib = new THREE.Mesh(ribGeo, updraftMat);
        rib.position.set(ux, 4.4, -0.45);
        rib.renderOrder = 3;
        grp.add(rib);
      }
      activeDisposers.push(() => { ribGeo.dispose(); updraftMat.dispose(); });
      activeUpdaters.push((dt, simState, t) => {
        roses.update(dt, t);
        updraftMat.uniforms.uTime.value = t;
        const haz = simState?.hazard;
        const targetI = haz && haz.phase === 'active' ? 1.0 : haz && haz.phase === 'warning' ? 0.45 : 0.16;
        updraftMat.uniforms.uIntensity.value += (targetI - updraftMat.uniforms.uIntensity.value) * Math.min(1, dt * 6);
      });
    }

    root.add(grp);
    activeBuilt = grp;
  }

  function loadStage(stageId) {
    const resolved = STAGES[stageId] ? stageId : 'north_pole';
    if (currentStageId === resolved && activeBuilt) return resolved;
    currentStageId = resolved;
    _rebuildActiveStage(resolved);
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
    vistaMat.uniforms.uTime.value = elapsedSec;

    // Ray-locked panoramic backdrop with gentle 2.5D parallax offset (zero gaps on 16:9 or 390x844!)
    if (camera && vistaMesh.visible) {
      camera.getWorldDirection(_camForward);
      const dist = 42.0;
      const aimX = camera.position.x * 0.84 + _camForward.x * dist;
      const aimY = camera.position.y * 0.88 + _camForward.y * dist;
      const aimZ = camera.position.z + _camForward.z * dist;
      vistaMesh.position.set(aimX, aimY + 0.35, Math.min(-22.0, aimZ));
      vistaMesh.lookAt(camera.position.x * 0.84, camera.position.y * 0.88 + 0.15, camera.position.z);

      const trueDist = vistaMesh.position.distanceTo(camera.position);
      const halfH = Math.tan(THREE.MathUtils.degToRad((camera.fov || 38) * 0.5)) * trueDist;
      const aspect = Math.max(camera.aspect || 16 / 9, 0.42);
      const needH = halfH * 2.30;
      const needW = Math.max(needH * (16 / 9), halfH * 2.30 * aspect);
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
