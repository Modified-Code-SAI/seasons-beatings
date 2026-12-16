/**
 * Season's Beatings — Pure Deterministic Smash 64/Ultimate Physics & Rollback Math
 * 100% pure ES module with ZERO DOM or Three.js dependencies.
 * Never calls Math.random() — all randomness flows from integer `rngState` stored in `WorldState`.
 */

import { PHYSICS, INPUT_BITS } from '../core/contracts.js';

// Conversion scale from our 2.5D meter/sec launch speed to classic Smash KB units
// (so hitstun = KB_units * PHYSICS.HITSTUN_MULT yields authentic 10-50f combo/launch hitstun)
export const KB_SPEED_TO_HITSTUN_UNITS = 3.0;

// Constant linear deceleration (m/s^2) applied to knockback velocity during hitstun
// Tuned so horizontal 25+ m/s launches clear ±18.5m side blast zones authentically like Smash 64!
export const KB_DECAY_MPS2 = 7.2;

// ---------------------------------------------------------------------------
// 1. Deterministic Mulberry32 PRNG (plain 32-bit unsigned integer state)
// ---------------------------------------------------------------------------

/**
 * Creates an initial 32-bit unsigned integer PRNG state from a seed.
 */
export function createRng(seed = 1337) {
  const normalized = (Number(seed) | 0) >>> 0;
  return normalized === 0 ? 0x6d2b79f5 : normalized;
}

/**
 * Advances a Mulberry32 PRNG state by one step.
 * Accepts either a plain 32-bit integer `rngState` OR a `WorldState` object containing `.rngState`.
 * Returns `{ value, nextState, rngState }` where `value` is deterministically in `[0, 1)`.
 */
export function nextRand(rngState) {
  const isObj = typeof rngState === 'object' && rngState !== null;
  let a = (isObj ? rngState.rngState : rngState) >>> 0;
  a = (a + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  if (isObj) {
    rngState.rngState = a;
  }
  return { value, nextState: a, rngState: a };
}

/**
 * Convenience helper that advances `worldState.rngState` in place and returns a float in `[0, 1)`.
 */
export function randFloat(worldState) {
  return nextRand(worldState).value;
}

/**
 * Convenience helper that returns a deterministic float in `[min, max)`.
 */
export function randRange(worldState, min, max) {
  return min + (max - min) * nextRand(worldState).value;
}

// ---------------------------------------------------------------------------
// 2. Authentic Smash Percentage Knockback, Hitstun, Hitlag, DI & SDI
// ---------------------------------------------------------------------------

/**
 * Computes authentic Smash percentage-scaled launch knockback velocity (m/s).
 * Scales cleanly with victim damage %, attack damage, charge multiplier, fighter weight,
 * base knockback (bkb), knockback growth (kbg), and crouch-cancel resistance.
 */
export function computeSmashKnockback({
  victimPct = 0,
  damage = 10,
  weight = 100,
  bkb = 6.0,
  kbg = 70,
  chargeMult = 1.0,
  crouchCancel = false,
} = {}) {
  const effDamage = Math.max(0, damage * Math.max(0.1, chargeMult));
  const p = Math.max(0, victimPct) + effDamage;
  const w = Math.max(40, weight);

  // Classic Smash scaling core: ((p/10 + p*d/20) * (200 / (w + 100)) * 1.4)
  // Mapped onto our 2.5D meter-scale launch velocities (bkb ~ 5..12 m/s, kill zoom >= 26.5 m/s)
  const weightFactor = 200 / (w + 100);
  const rawScaling = ((p / 10) + (p * effDamage) / 20) * weightFactor * 1.4;
  let kb = bkb + (rawScaling * 0.118 + 1.8) * (kbg / 100);

  if (crouchCancel) {
    kb *= 0.72; // Classic Smash crouch-cancel knockback reduction (~28%)
  }

  return Number.isFinite(kb) ? Math.max(0, kb) : 0;
}

/**
 * Computes hitstun duration in 60 Hz simulation frames using `PHYSICS.HITSTUN_MULT` (0.49).
 */
export function computeHitstunFrames(knockback) {
  const safeKb = Math.max(0, Number.isFinite(knockback) ? knockback : 0);
  if (safeKb <= 0) return 0;
  return Math.max(4, Math.round(safeKb * KB_SPEED_TO_HITSTUN_UNITS * PHYSICS.HITSTUN_MULT));
}

/**
 * Computes damage-scaled hitlag / hitstop freeze frames, clamped strictly to [3, 7] frames (~42-96ms feel).
 */
export function computeHitlagFrames(damage = 8, baseHitstopFrames = 4) {
  const safeDmg = Math.max(0, Number.isFinite(damage) ? damage : 0);
  const safeBase = Math.max(1, Number.isFinite(baseHitstopFrames) ? baseHitstopFrames : 4);
  const raw = Math.round(safeBase * 0.55 + safeDmg * 0.19);
  return Math.max(3, Math.min(7, raw));
}

/**
 * Applies modern angle-bending Directional Influence (DI) up to ±18° (`PHYSICS.DI_MAX_ANGLE_RAD`).
 * Holding perpendicular to the launch vector bends trajectory maximally toward the held direction.
 */
export function applyDirectionalInfluence(launchAngleRad, inputBits = 0, facing = 1) {
  let ix = 0;
  let iy = 0;
  if (inputBits & INPUT_BITS.LEFT) ix -= 1;
  if (inputBits & INPUT_BITS.RIGHT) ix += 1;
  if (inputBits & INPUT_BITS.UP) iy += 1;
  if (inputBits & INPUT_BITS.DOWN) iy -= 1;

  if (ix === 0 && iy === 0) return launchAngleRad;

  const len = Math.hypot(ix, iy);
  const sx = ix / len;
  const sy = iy / len;

  const lx = Math.cos(launchAngleRad);
  const ly = Math.sin(launchAngleRad);

  // 2D cross product gives sin(angle from launch dir to stick dir) in [-1, 1]
  const perpSin = lx * sy - ly * sx;
  const clampedSin = Math.max(-1, Math.min(1, perpSin));

  // Suppress tiny parallel noise while keeping crisp full ±18° perpendicular bend
  const influence = Math.abs(clampedSin) < 1e-4 ? 0 : clampedSin;
  // facing parameter retained in signature for API parity; launchAngleRad already encodes world direction
  void facing;
  return launchAngleRad + influence * PHYSICS.DI_MAX_ANGLE_RAD;
}

/**
 * Computes subtle crisp Smash Directional Influence (SDI) displacement during hitlag frames.
 */
export function computeSdiOffset(inputBits = 0) {
  let ix = 0;
  let iy = 0;
  if (inputBits & INPUT_BITS.LEFT) ix -= 1;
  if (inputBits & INPUT_BITS.RIGHT) ix += 1;
  if (inputBits & INPUT_BITS.UP) iy += 1;
  if (inputBits & INPUT_BITS.DOWN) iy -= 1;

  if (ix === 0 && iy === 0) {
    return { dx: 0, dy: 0 };
  }
  const len = Math.hypot(ix, iy);
  return {
    dx: (ix / len) * PHYSICS.SDI_STEP_M,
    dy: (iy / len) * PHYSICS.SDI_STEP_M,
  };
}

// ---------------------------------------------------------------------------
// 3. Fast Deep Snapshot Cloner & 32-bit FNV-1a State Checksum for GGPO Rollback
// ---------------------------------------------------------------------------

function cloneFighter(f) {
  return {
    ...f,
    moveHitSlots: f.moveHitSlots ? f.moveHitSlots.slice() : [],
  };
}

function cloneProjectile(p) {
  return {
    ...p,
    hitSlots: p.hitSlots ? p.hitSlots.slice() : [],
  };
}

/**
 * Fast deterministic deep clone of `WorldState` for the rollback ring buffer.
 * Guarantees zero shared mutable references between snapshots.
 */
export function cloneSimState(state) {
  if (state === null || typeof state !== 'object') return state;

  // Fast path for canonical WorldState
  if (Array.isArray(state.fighters) && Array.isArray(state.projectiles)) {
    const out = {
      ...state,
      fighters: state.fighters.map(cloneFighter),
      projectiles: state.projectiles.map(cloneProjectile),
    };
    if (state.hazard && typeof state.hazard === 'object') {
      out.hazard = {
        ...state.hazard,
        hitSlots: state.hazard.hitSlots ? state.hazard.hitSlots.slice() : [],
      };
    }
    return out;
  }

  // Generic recursive deep clone fallback
  if (Array.isArray(state)) {
    return state.map(cloneSimState);
  }
  const copy = {};
  for (const key of Object.keys(state)) {
    copy[key] = cloneSimState(state[key]);
  }
  return copy;
}

// FNV-1a 32-bit mixing helpers
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function fnvMixInt(h, val) {
  const n = val | 0;
  h ^= n & 0xff;
  h = Math.imul(h, FNV_PRIME);
  h ^= (n >>> 8) & 0xff;
  h = Math.imul(h, FNV_PRIME);
  h ^= (n >>> 16) & 0xff;
  h = Math.imul(h, FNV_PRIME);
  h ^= (n >>> 24) & 0xff;
  h = Math.imul(h, FNV_PRIME);
  return h;
}

function fnvMixFloat(h, val) {
  if (!Number.isFinite(val)) return fnvMixInt(h, 0x7fffffff);
  // Quantize to 0.001 precision (eliminates -0 vs +0 ambiguity while preserving sub-mm exactness)
  const q = Math.round(val * 1000) | 0;
  return fnvMixInt(h, q);
}

function fnvMixStr(h, str) {
  if (!str) return fnvMixInt(h, 0);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i) & 0xff;
    h = Math.imul(h, FNV_PRIME);
  }
  return h;
}

/**
 * Fast 32-bit FNV-1a integer hash over all deterministic fields of `WorldState`.
 * Used by GGPO rollback netcode and unit tests to guarantee bit-for-bit simulation sync.
 */
export function computeStateChecksum(state) {
  let h = FNV_OFFSET;
  if (!state) return h >>> 0;

  h = fnvMixInt(h, state.frame | 0);
  h = fnvMixInt(h, state.rngState | 0);
  h = fnvMixStr(h, state.stageId);
  h = fnvMixStr(h, state.phase);
  h = fnvMixInt(h, state.phaseTimer | 0);
  h = fnvMixInt(h, state.hitstopFrames | 0);
  h = fnvMixInt(h, state.killZoomFrames | 0);
  h = fnvMixInt(h, state.killZoomTargetSlot | 0);
  h = fnvMixInt(h, state.nextProjectileId | 0);
  h = fnvMixInt(h, state.winnerSlot | 0);
  h = fnvMixInt(h, state.koCount | 0);

  if (Array.isArray(state.fighters)) {
    h = fnvMixInt(h, state.fighters.length);
    for (let i = 0; i < state.fighters.length; i++) {
      const f = state.fighters[i];
      h = fnvMixInt(h, f.slot | 0);
      h = fnvMixStr(h, f.fighterId);
      h = fnvMixFloat(h, f.x);
      h = fnvMixFloat(h, f.y);
      h = fnvMixFloat(h, f.vx);
      h = fnvMixFloat(h, f.vy);
      h = fnvMixFloat(h, f.kbVx);
      h = fnvMixFloat(h, f.kbVy);
      h = fnvMixInt(h, f.facing | 0);
      h = fnvMixInt(h, f.grounded ? 1 : 0);
      h = fnvMixInt(h, f.fastFalling ? 1 : 0);
      h = fnvMixStr(h, f.onPlatformId);
      h = fnvMixInt(h, f.dropThroughFrames | 0);
      h = fnvMixFloat(h, f.percent);
      h = fnvMixFloat(h, f.ultimateMeter || 0);
      h = fnvMixInt(h, f.stocks | 0);
      h = fnvMixInt(h, f.eliminated ? 1 : 0);
      h = fnvMixInt(h, f.kos | 0);
      h = fnvMixInt(h, f.falls | 0);
      h = fnvMixInt(h, f.lastHitBy | 0);
      h = fnvMixInt(h, f.lastHitTimer | 0);
      h = fnvMixStr(h, f.state);
      h = fnvMixInt(h, f.stateFrame | 0);
      h = fnvMixStr(h, f.clip);
      h = fnvMixInt(h, f.airJumpsLeft | 0);
      h = fnvMixInt(h, f.coyoteFrames | 0);
      h = fnvMixInt(h, f.jumpsquatHeld ? 1 : 0);
      h = fnvMixInt(h, f.prevInputBits | 0);
      h = fnvMixStr(h, f.bufferedAction);
      h = fnvMixInt(h, f.bufferedBits | 0);
      h = fnvMixInt(h, f.bufferedFrames | 0);
      h = fnvMixStr(h, f.moveKey);
      h = fnvMixInt(h, f.moveFrame | 0);
      h = fnvMixInt(h, f.chargeFrames | 0);
      h = fnvMixInt(h, f.swingEmitted ? 1 : 0);
      h = fnvMixInt(h, f.hitstunFrames | 0);
      h = fnvMixInt(h, f.hitlagFrames | 0);
      h = fnvMixInt(h, f.tumble ? 1 : 0);
      h = fnvMixInt(h, f.invulnFrames | 0);
      h = fnvMixFloat(h, f.shieldHp);
      h = fnvMixInt(h, f.parryWindowFrames | 0);
      h = fnvMixInt(h, f.shieldStunFrames | 0);
      h = fnvMixInt(h, f.ledgeSide | 0);
      h = fnvMixInt(h, f.ledgeCooldown | 0);
      h = fnvMixInt(h, f.grabTargetSlot | 0);
      h = fnvMixInt(h, f.grabTimer | 0);
      h = fnvMixInt(h, f.respawnTimer | 0);
      if (f.moveHitSlots) {
        h = fnvMixInt(h, f.moveHitSlots.length);
        for (let k = 0; k < f.moveHitSlots.length; k++) {
          h = fnvMixInt(h, f.moveHitSlots[k] | 0);
        }
      }
    }
  }

  if (Array.isArray(state.projectiles)) {
    h = fnvMixInt(h, state.projectiles.length);
    for (let i = 0; i < state.projectiles.length; i++) {
      const p = state.projectiles[i];
      h = fnvMixInt(h, p.id | 0);
      h = fnvMixStr(h, p.type);
      h = fnvMixInt(h, p.ownerSlot | 0);
      h = fnvMixFloat(h, p.x);
      h = fnvMixFloat(h, p.y);
      h = fnvMixFloat(h, p.vx);
      h = fnvMixFloat(h, p.vy);
      h = fnvMixInt(h, p.age | 0);
      h = fnvMixInt(h, p.maxAge | 0);
      h = fnvMixInt(h, p.bounces | 0);
      h = fnvMixInt(h, p.reflected ? 1 : 0);
    }
  }

  if (state.hazard) {
    h = fnvMixStr(h, state.hazard.phase);
    h = fnvMixInt(h, state.hazard.timer | 0);
    h = fnvMixFloat(h, state.hazard.x);
    h = fnvMixFloat(h, state.hazard.y);
    h = fnvMixInt(h, state.hazard.dir | 0);
  }

  return h >>> 0;
}
