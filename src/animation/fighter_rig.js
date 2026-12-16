/**
 * Season's Beatings — Draco .glb Rigged Fighter & Bespoke 3D Projectile Visual Manager
 * Loads headless-Blender rigged .glb fighters via GLTFLoader + DRACOLoader, clones independent
 * skeletons with SkeletonUtils.clone, drives all 14 baked NLA clips via AAAAnimationController,
 * and layers shield bubbles, landing squash-and-stretch, hit flash, charge glow, and weapon-tip tracking.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { FIGHTERS } from '../core/contracts.js';
import { AAAAnimationController, CriticallyDampedSpring } from '../core/aaa_gameplay_physics_audio.js';

const PROJECTILE_GLB_PATHS = {
  present_bomb: './assets/models/proj_present_bomb.glb',
  easter_egg: './assets/models/proj_easter_egg.glb',
  gold_coin: './assets/models/proj_gold_coin.glb',
  pot_anvil: './assets/models/proj_pot_anvil.glb',
  heart_arrow: './assets/models/proj_heart_arrow.glb',
};

const PLAYER_BADGE_COLORS = ['#E11D48', '#38BDF8', '#10B981', '#F472B6'];

/**
 * Pixar Stylized Tactile PBR Shader Enhancement (`onBeforeCompile`):
 * Adds warm velvet/subsurface shadow wrap + crisp silhouette Fresnel rim separation
 * onto every MeshStandardMaterial loaded from our headless-Blender fighter GLBs!
 */
function enhancePixarFighterMaterial(mat) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData._pixarEnhanced) return mat;
  mat.userData._pixarEnhanced = true;
  mat.envMapIntensity = 1.25;
  const isSkinOrFur = /Skin|Rosy|Fur|Velvet|Beard|Wings|Tweed|Vest|Hair/i.test(mat.name || '');
  const rimStrength = isSkinOrFur ? 0.42 : 0.28;
  const wrapStrength = isSkinOrFur ? 0.14 : 0.06;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPixarRimColor = { value: new THREE.Color('#b8e6ff') };
    shader.uniforms.uPixarWarmBounce = { value: new THREE.Color('#ffbe88') };
    shader.uniforms.uPixarRimStrength = { value: rimStrength };
    shader.uniforms.uPixarWrapStrength = { value: wrapStrength };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uPixarRimColor;
        uniform vec3 uPixarWarmBounce;
        uniform float uPixarRimStrength;
        uniform float uPixarWrapStrength;`
      )
      .replace(
        '#include <dithering_fragment>',
        `{
          vec3 pN = normalize(vNormal);
          vec3 pV = normalize(vViewPosition);
          float pNdotV = clamp(abs(dot(pN, pV)), 0.0, 1.0);
          float pRim = pow(max(1.0 - pNdotV, 0.0001), 2.8) * smoothstep(-0.35, 0.65, pN.y);
          float pWarmSide = clamp(dot(pN, normalize(vec3(0.45, 0.55, 0.70))) * 0.5 + 0.5, 0.0, 1.0);
          gl_FragColor.rgb += diffuseColor.rgb * uPixarWarmBounce * (pWarmSide * uPixarWrapStrength);
          gl_FragColor.rgb += mix(uPixarWarmBounce, uPixarRimColor, smoothstep(-0.2, 0.7, -pN.x + pN.y * 0.4)) * (pRim * uPixarRimStrength);
        }
        #include <dithering_fragment>`
      );
  };
  mat.customProgramCacheKey = () => `pixar_fighter_${isSkinOrFur ? 'soft' : 'hard'}`;
  mat.needsUpdate = true;
  return mat;
}

function createSoftShadowTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(6,10,18,0.68)');
  g.addColorStop(0.55, 'rgba(6,10,18,0.34)');
  g.addColorStop(1.0, 'rgba(6,10,18,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class FighterVisualManager {
  constructor(scene) {
    this.scene = scene;
    this.loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    this.loader.setDRACOLoader(draco);

    this.fighterCache = new Map();
    this.projectileCache = new Map();
    this.activeFighters = new Map(); // slot -> FighterActor
    this.activeProjectiles = new Map(); // projId -> { mesh, type }
    this.clipsPlayed = new Set();
    this._shadowTex = createSoftShadowTexture();
    this._tmpVecA = new THREE.Vector3();
    this._tmpVecB = new THREE.Vector3();
  }

  async preloadAll() {
    const fighterEntries = Object.values(FIGHTERS);
    const loadTasks = [];

    for (const def of fighterEntries) {
      loadTasks.push(
        this._loadGlbSafe(def.glbPath).then((gltf) => {
          if (gltf) this.fighterCache.set(def.id, gltf);
        })
      );
    }

    for (const [type, path] of Object.entries(PROJECTILE_GLB_PATHS)) {
      loadTasks.push(
        this._loadGlbSafe(path).then((gltf) => {
          if (gltf) this.projectileCache.set(type, gltf);
        })
      );
    }

    await Promise.all(loadTasks);
  }

  async _loadGlbSafe(url) {
    try {
      const gltf = await this.loader.loadAsync(url);
      gltf.scene.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.material) {
            obj.material.envMapIntensity = 1.15;
          }
        }
      });
      return gltf;
    } catch (err) {
      console.warn(`[FighterVisualManager] Failed to load ${url}:`, err);
      return null;
    }
  }

  syncRoster(simFighters) {
    // Dispose fighters no longer present or whose fighterId changed
    const wantedSlots = new Set(simFighters.map((f) => f.slot));
    for (const [slot, actor] of this.activeFighters.entries()) {
      const simF = simFighters.find((f) => f.slot === slot);
      if (!wantedSlots.has(slot) || !simF || simF.fighterId !== actor.fighterId) {
        this.scene.remove(actor.root);
        for (const m of actor.tintedMaterials || []) {
          if (m && typeof m.dispose === 'function') m.dispose();
        }
        actor.shieldMesh?.geometry?.dispose?.();
        actor.shieldMesh?.material?.dispose?.();
        actor.contactShadow?.geometry?.dispose?.();
        actor.contactShadow?.material?.dispose?.();
        actor.feetRing?.geometry?.dispose?.();
        actor.feetRing?.material?.dispose?.();
        this.activeFighters.delete(slot);
      }
    }

    for (const simF of simFighters) {
      if (this.activeFighters.has(simF.slot)) continue;
      const actor = this._createFighterActor(simF);
      this.activeFighters.set(simF.slot, actor);
      this.scene.add(actor.root);
    }
  }

  _createFighterActor(simF) {
    const def = FIGHTERS[simF.fighterId] || FIGHTERS.santa;
    const root = new THREE.Group();
    root.name = `FighterActor_${simF.slot}_${simF.fighterId}`;

    const modelHolder = new THREE.Group();
    root.add(modelHolder);

    const cached = this.fighterCache.get(simF.fighterId);
    let animCtrl = null;
    let weaponBone = null;
    const tintedMaterials = [];

    if (cached) {
      const cloned = SkeletonUtils.clone(cached.scene);
      cloned.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map((m) => enhancePixarFighterMaterial(m.clone()));
            tintedMaterials.push(...obj.material);
          } else if (obj.material) {
            obj.material = enhancePixarFighterMaterial(obj.material.clone());
            tintedMaterials.push(obj.material);
          }
        }
        if (obj.isBone && (obj.name === 'Weapon.R' || obj.name === 'Forearm.R' || obj.name === 'Hand.R')) {
          if (!weaponBone || obj.name === 'Weapon.R') weaponBone = obj;
        }
      });
      modelHolder.add(cloned);

      if (cached.animations && cached.animations.length > 0) {
        animCtrl = new AAAAnimationController(THREE, cloned, cached.animations);
        animCtrl.play('Idle', { fadeSec: 0.05 });
        this.clipsPlayed.add('Idle');
      }
    } else {
      // Emergency volumetric fallback if a GLB failed network load
      const fallbackMat = new THREE.MeshStandardMaterial({
        color: def.accentHex,
        roughness: 0.45,
        metalness: 0.15,
      });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(def.radius * 0.8, def.height * 0.45, 8, 16), fallbackMat);
      body.position.y = def.height * 0.5;
      body.castShadow = true;
      modelHolder.add(body);
      tintedMaterials.push(fallbackMat);
    }

    // Translucent Fresnel-look Shield Bubble (hidden unless shielding)
    const shieldGeo = new THREE.SphereGeometry(def.height * 0.62, 24, 18);
    const shieldMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(PLAYER_BADGE_COLORS[simF.slot % 4]),
      emissive: new THREE.Color(PLAYER_BADGE_COLORS[simF.slot % 4]),
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.34,
      roughness: 0.12,
      metalness: 0.1,
      depthWrite: false,
    });
    const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    shieldMesh.position.y = def.height * 0.52;
    shieldMesh.visible = false;
    root.add(shieldMesh);

    // Soft grounded Pixar AO contact drop-shadow disc
    const shadowGeo = new THREE.CircleGeometry(def.radius * 1.15, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x050810,
      map: this._shadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.position.y = 0.018;
    root.add(contactShadow);

    // Subtle refined P1/P2/P3/P4 slot ring on deck (hidden in Look-Dev portraits!)
    const ringGeo = new THREE.RingGeometry(def.radius * 0.88, def.radius * 0.99, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: PLAYER_BADGE_COLORS[simF.slot % 4],
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const feetRing = new THREE.Mesh(ringGeo, ringMat);
    feetRing.position.y = 0.026;
    root.add(feetRing);

    return {
      slot: simF.slot,
      fighterId: simF.fighterId,
      def,
      root,
      modelHolder,
      animCtrl,
      weaponBone,
      tintedMaterials,
      shieldMesh,
      contactShadow,
      feetRing,
      squashSpring: new CriticallyDampedSpring(1.0, 18.0),
      yawSpring: new CriticallyDampedSpring(simF.facing >= 0 ? -Math.PI * 0.5 - 0.32 : Math.PI * 0.5 + 0.32, 22.0),
      lastGrounded: true,
      lastStateKey: '',
      hitFlashTimer: 0,
      prevX: simF.x,
      prevY: simF.y,
    };
  }

  _resolveDesiredClip(simF) {
    if (simF.clip) {
      const isAction =
        simF.clip.startsWith('Attack_') ||
        simF.clip.startsWith('Special_') ||
        simF.clip === 'DoubleJump';
      return {
        clip: simF.clip,
        once: isAction,
        fade: isAction ? 0.05 : 0.1,
      };
    }
    if (simF.state === 'victory') return { clip: 'Victory', once: false, fade: 0.15 };
    if (simF.state === 'hitstun') return { clip: 'Hitstun', once: false, fade: 0.06 };
    if (simF.state === 'shield') return { clip: 'Shield', once: false, fade: 0.08 };
    if (simF.state === 'crouch') return { clip: 'Crouch', once: false, fade: 0.08 };
    if (simF.state === 'ledge') return { clip: 'Jump', once: false, fade: 0.08 };
    if (simF.state === 'air_dodge') return { clip: 'DoubleJump', once: true, fade: 0.05 };
    if (simF.state === 'attack' && simF.moveKey) {
      const def = FIGHTERS[simF.fighterId];
      const move = def?.moves?.[simF.moveKey];
      return { clip: move?.clip || 'Attack_Jab', once: true, fade: 0.05 };
    }
    if (!simF.grounded) {
      if (simF.vy > 1.5) return { clip: 'Jump', once: false, fade: 0.08 };
      return { clip: 'Fall', once: false, fade: 0.1 };
    }
    const speed = Math.abs(simF.vx);
    if (speed > 4.2) return { clip: 'Run', once: false, fade: 0.1 };
    if (speed > 0.65) return { clip: 'Walk', once: false, fade: 0.1 };
    return { clip: 'Idle', once: false, fade: 0.12 };
  }

  getWeaponTipWorldPositions(slot) {
    const actor = this.activeFighters.get(slot);
    if (!actor) return null;
    if (actor.weaponBone) {
      actor.weaponBone.getWorldPosition(this._tmpVecA);
      const facing = actor.yawSpring.value >= 0 ? 1 : -1;
      this._tmpVecB.set(
        this._tmpVecA.x + facing * 0.92,
        this._tmpVecA.y + 0.35,
        this._tmpVecA.z + 0.1
      );
      return {
        base: { x: this._tmpVecA.x, y: this._tmpVecA.y, z: this._tmpVecA.z },
        tip: { x: this._tmpVecB.x, y: this._tmpVecB.y, z: this._tmpVecB.z },
      };
    }
    const p = actor.root.position;
    const facing = actor.yawSpring.value >= 0 ? 1 : -1;
    return {
      base: { x: p.x + facing * 0.4, y: p.y + 0.95, z: p.z },
      tip: { x: p.x + facing * 1.45, y: p.y + 1.25, z: p.z },
    };
  }

  triggerHitFlash(slot, durationSec = 0.16) {
    const actor = this.activeFighters.get(slot);
    if (actor) actor.hitFlashTimer = Math.max(actor.hitFlashTimer, durationSec);
  }

  update(dt, simState, alpha = 1.0) {
    if (!simState) return;
    this.syncRoster(simState.fighters);

    for (const simF of simState.fighters) {
      const actor = this.activeFighters.get(simF.slot);
      if (!actor) continue;

      const alive = simF.stocks > 0 && simF.respawnTimer <= 0;
      actor.root.visible = alive;
      if (!alive) continue;

      // Smoothly interpolate visual position (handles 60 Hz sim on 120/144 Hz monitors!)
      const interpX = simF.prevX !== undefined ? simF.prevX + (simF.x - simF.prevX) * alpha : simF.x;
      const interpY = simF.prevY !== undefined ? simF.prevY + (simF.y - simF.prevY) * alpha : simF.y;
      actor.root.position.set(interpX, interpY, 0);

      // Facing yaw: verified glTF forward is -Z -> -Math.PI/2 faces right (+X), +Math.PI/2 faces left (-X),
      // Math.PI faces camera (+Z). Cant 18 deg toward camera (+Z) so chests & faces read heroically!
      const isHeroFace = simF.heroFaceCamera || simF.state === 'victory';
      const targetYaw = Number.isFinite(simF.customYaw)
        ? simF.customYaw
        : isHeroFace
          ? (simF.facing >= 0 ? Math.PI - 0.32 : Math.PI + 0.32)
          : (simF.facing >= 0 ? -Math.PI * 0.5 - 0.32 : Math.PI * 0.5 + 0.32);
      if (dt <= 0.0001 || simF.snapOrientation) {
        actor.yawSpring.value = targetYaw;
        actor.yawSpring.velocity = 0;
        actor.modelHolder.rotation.y = targetYaw;
      } else {
        actor.modelHolder.rotation.y = actor.yawSpring.update(targetYaw, dt);
      }

      // Tumble spin during high knockback
      if (simF.tumble && simF.state === 'hitstun') {
        actor.modelHolder.rotation.z += dt * 11.5 * -simF.facing;
      } else {
        actor.modelHolder.rotation.z *= Math.max(0, 1 - dt * 16);
      }

      // Landing / jumpsquat tactile squash-and-stretch spring
      if (!actor.lastGrounded && simF.grounded) {
        actor.squashSpring.impulse(-4.2);
      } else if (actor.lastGrounded && !simF.grounded && simF.vy > 4) {
        actor.squashSpring.impulse(3.5);
      }
      actor.lastGrounded = simF.grounded;
      const targetSquash = simF.state === 'jumpsquat' ? 0.84 : simF.state === 'crouch' ? 0.86 : 1.0;
      const sy = THREE.MathUtils.clamp(actor.squashSpring.update(targetSquash, dt), 0.72, 1.28);
      const sxz = 1.0 / Math.sqrt(sy);
      actor.modelHolder.scale.set(sxz, sy, sxz);

      // Shield bubble scaling
      const shielding = simF.state === 'shield';
      actor.shieldMesh.visible = shielding;
      if (shielding) {
        const sRatio = Math.max(0.32, (simF.shieldHp || 0) / 100);
        actor.shieldMesh.scale.setScalar(sRatio);
        actor.shieldMesh.material.opacity = 0.22 + 0.24 * sRatio;
      }
      if (actor.contactShadow) actor.contactShadow.visible = simF.grounded;
      actor.feetRing.visible = simF.grounded && !simF.heroFaceCamera && !simF.hideFeetRing;

      // Invulnerability blink & hit/charge emissive flash
      if (actor.hitFlashTimer > 0) actor.hitFlashTimer = Math.max(0, actor.hitFlashTimer - dt);
      const isInvulnBlink = simF.invulnFrames > 0 && Math.floor(simState.frame / 3) % 2 === 0;
      const isCharging = simF.state === 'attack' && simF.chargeFrames > 0;
      for (const mat of actor.tintedMaterials) {
        if (!mat || !mat.emissive) continue;
        if (actor.hitFlashTimer > 0) {
          // Crisp warm golden-amber hit-flash preserving full fighter color & silhouette (never blows out to solid white!)
          mat.emissive.setHex(0xffd28a);
          mat.emissiveIntensity = 0.24;
        } else if (isCharging) {
          mat.emissive.set(actor.def.vfxPrimaryHex);
          mat.emissiveIntensity = 0.28 + 0.22 * Math.sin(simState.frame * 0.55);
        } else if (isInvulnBlink) {
          mat.emissive.setHex(0x93c5fd);
          mat.emissiveIntensity = 0.32;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0.0;
        }
      }

      // Drive baked glTF NLA clips via AAAAnimationController!
      if (actor.animCtrl) {
        const desired = this._resolveDesiredClip(simF);
        const stateSig = `${simF.state}:${simF.moveKey || ''}:${desired.clip}:${simF.moveFrame <= 1 ? 'start' : 'cont'}`;
        if (desired.clip !== actor.animCtrl.activeName || (desired.once && simF.moveFrame <= 1 && stateSig !== actor.lastStateKey)) {
          const played = actor.animCtrl.play(desired.clip, {
            fadeSec: desired.fade,
            once: desired.once,
            timeScale: desired.clip.startsWith('Attack_') || desired.clip.startsWith('Special_') ? 1.35 : 1.0,
          });
          if (played) this.clipsPlayed.add(desired.clip);
        }
        actor.lastStateKey = stateSig;
        actor.animCtrl.update(dt, Math.abs(simF.vx), actor.def.runSpeed);
      }
    }

    // Sync bespoke 3D projectiles
    this._syncProjectiles(dt, simState.projectiles || []);
  }

  _syncProjectiles(dt, simProjectiles) {
    const aliveIds = new Set(simProjectiles.map((p) => p.id));
    for (const [id, entry] of this.activeProjectiles.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(entry.mesh);
        this.activeProjectiles.delete(id);
      }
    }

    for (const p of simProjectiles) {
      let entry = this.activeProjectiles.get(p.id);
      if (!entry) {
        const cached = this.projectileCache.get(p.type);
        let mesh;
        if (cached) {
          mesh = cached.scene.clone(true);
        } else {
          const mat = new THREE.MeshStandardMaterial({
            color: p.vfxHex || '#F59E0B',
            emissive: p.vfxHex || '#F59E0B',
            emissiveIntensity: 0.45,
            roughness: 0.3,
            metalness: 0.5,
          });
          mesh = new THREE.Mesh(new THREE.OctahedronGeometry(p.radius || 0.28, 1), mat);
        }
        this.scene.add(mesh);
        entry = { mesh, type: p.type };
        this.activeProjectiles.set(p.id, entry);
      }

      entry.mesh.position.set(p.x, p.y, 0);
      if (p.type === 'heart_arrow') {
        entry.mesh.rotation.order = 'YXZ';
        entry.mesh.rotation.y = p.vx >= 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
        entry.mesh.rotation.x = Math.atan2(p.vy, Math.max(0.01, Math.abs(p.vx)));
        entry.mesh.rotation.z = 0;
      } else if (p.type === 'gold_coin') {
        entry.mesh.rotation.y += dt * 16.0;
        entry.mesh.rotation.z += dt * 6.0;
      } else if (p.type === 'pot_anvil') {
        entry.mesh.rotation.y += dt * 3.5;
      } else {
        entry.mesh.rotation.z -= dt * 9.0 * (p.vx >= 0 ? 1 : -1);
        entry.mesh.rotation.y += dt * 4.0;
      }
    }
  }

  getClipsPlayed() {
    return Array.from(this.clipsPlayed);
  }
}
