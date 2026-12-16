/**
 * Season's Beatings — Deterministic 60 Hz Smash 64 / Ultimate Combat Simulation
 * 100% pure ES module with ZERO DOM or Three.js dependencies.
 * All randomness uses integer `state.rngState` via Mulberry32 (`createRng` / `nextRand`).
 */

import {
  FIXED_DT,
  INPUT_BITS,
  PHYSICS,
  FIGHTERS,
  FIGHTER_IDS,
  STAGES,
} from '../core/contracts.js';

import {
  createRng,
  nextRand,
  computeSmashKnockback,
  computeHitstunFrames,
  computeHitlagFrames,
  applyDirectionalInfluence,
  computeSdiOffset,
  KB_DECAY_MPS2,
} from '../math/smash_physics.js';

const DIR_MASK = INPUT_BITS.LEFT | INPUT_BITS.RIGHT | INPUT_BITS.UP | INPUT_BITS.DOWN;

// ---------------------------------------------------------------------------
// 1. Match & Fighter State Creation
// ---------------------------------------------------------------------------

function createFighterState(cfg, slot, spawn, stocks) {
  const fighterId = FIGHTERS[cfg.fighterId] ? cfg.fighterId : FIGHTER_IDS[slot % FIGHTER_IDS.length];
  const def = FIGHTERS[fighterId];
  return {
    slot,
    fighterId,
    name: cfg.name || def.name,
    isBot: Boolean(cfg.isBot),
    team: cfg.team !== undefined ? cfg.team : slot,

    // Spatial state (2.5D plane: Z = 0)
    x: spawn.x,
    y: spawn.y,
    z: 0,
    prevX: spawn.x,
    prevY: spawn.y,
    vx: 0,
    vy: 0,
    kbVx: 0,
    kbVy: 0,
    facing: spawn.facing || (slot % 2 === 0 ? 1 : -1),
    grounded: true,
    fastFalling: false,
    onPlatformId: null,
    dropThroughFrames: 0,

    // Damage, Ultimate Meter & Stocks
    percent: 0,
    ultimateMeter: 0,
    stocks,
    eliminated: false,
    kos: 0,
    falls: 0,
    damageDealt: 0,
    lastHitBy: -1,
    lastHitTimer: 0,

    // Fighter State Machine
    state: 'idle',
    stateFrame: 0,
    clip: 'Idle',

    // Jump & Movement Timers
    airJumpsLeft: def.maxAirJumps,
    coyoteFrames: PHYSICS.COYOTE_FRAMES,
    jumpsquatHeld: false,

    // Edge Detection & 7-Frame Input Buffer
    prevInputBits: 0,
    bufferedAction: null,
    bufferedBits: 0,
    bufferedFrames: 0,

    // Active Move Tracking
    moveKey: null,
    moveFrame: 0,
    chargeFrames: 0,
    moveHitSlots: [],
    swingEmitted: false,
    extraRecoveryFrames: 0,

    // Hitstun / Hitlag / Invuln
    hitstunFrames: 0,
    hitlagFrames: 0,
    tumble: false,
    invulnFrames: 0,
    landingLagFrames: 0,

    // Shield & 5f Perfect Parry
    shieldHp: PHYSICS.SHIELD_MAX,
    parryWindowFrames: 0,
    shieldStunFrames: 0,

    // Ledge Mechanics
    ledgeSide: 0,
    ledgeCooldown: 0,

    // Grab / Throw
    grabTargetSlot: -1,
    grabTimer: 0,

    // Respawn
    respawnTimer: 0,
  };
}

/**
 * Creates a clean, deterministic initial `WorldState` for a 2-to-4 fighter Smash match.
 */
export function createMatchState({
  stageId = 'north_pole',
  fightersConfig = null,
  stocks = 3,
  hazardsOn = true,
  seed = 1337,
  countdownFrames = 0,
} = {}) {
  const stage = STAGES[stageId] || STAGES.north_pole;
  const rawConfigs =
    Array.isArray(fightersConfig) && fightersConfig.length >= 2
      ? fightersConfig.slice(0, 4)
      : [
          { slot: 0, fighterId: 'santa', isBot: false, name: 'St. Nick', team: 0 },
          { slot: 1, fighterId: 'bunny', isBot: true, name: 'Hopper', team: 1 },
        ];

  const fighters = rawConfigs.map((cfg, idx) => {
    const slot = cfg.slot !== undefined ? cfg.slot : idx;
    const spawn = stage.spawns[idx % stage.spawns.length];
    return createFighterState(cfg, slot, spawn, Math.max(1, stocks | 0));
  });

  // Sort fighters by slot for deterministic iteration order
  fighters.sort((a, b) => a.slot - b.slot);

  return {
    frame: 0,
    seed,
    rngState: createRng(seed),
    stageId: stage.id,
    stocksPerFighter: Math.max(1, stocks | 0),
    hazardsOn: Boolean(hazardsOn),
    phase: countdownFrames > 0 ? 'countdown' : 'playing',
    phaseTimer: Math.max(0, countdownFrames | 0),
    hitstopFrames: 0,
    killZoomFrames: 0,
    killZoomTargetSlot: -1,
    nextProjectileId: 1,
    winnerSlot: -1,
    koCount: 0,
    fighters,
    projectiles: [],
    hazard: {
      type: stage.id,
      phase: 'idle',
      timer: 0,
      x: 0,
      y: stage.hazard.y,
      dir: 1,
      hitSlots: [],
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Internal Combat, Projectile, Ledge & Hazard Helpers
// ---------------------------------------------------------------------------

function makeEmitter(state, eventSink) {
  if (!eventSink) return () => {};
  if (typeof eventSink === 'function') {
    return (evt) => eventSink({ frame: state.frame, ...evt });
  }
  if (Array.isArray(eventSink)) {
    return (evt) => eventSink.push({ frame: state.frame, ...evt });
  }
  return () => {};
}

function getFighterBySlot(state, slot) {
  for (let i = 0; i < state.fighters.length; i++) {
    if (state.fighters[i].slot === slot) return state.fighters[i];
  }
  return null;
}

function isHostile(a, b) {
  if (!a || !b || a.slot === b.slot) return false;
  return a.team !== b.team;
}

function getInputForSlot(inputsBySlot, slot) {
  if (!inputsBySlot) return 0;
  const val = inputsBySlot[slot];
  return typeof val === 'number' ? (val | 0) : 0;
}

function selectMoveKey(f, action, bits) {
  const up = Boolean(bits & INPUT_BITS.UP);
  const down = Boolean(bits & INPUT_BITS.DOWN);
  const left = Boolean(bits & INPUT_BITS.LEFT);
  const right = Boolean(bits & INPUT_BITS.RIGHT);
  const horiz = left || right;

  if (action === 'special') {
    if (up) return 'specialU';
    if (down) return 'specialD';
    if (horiz) {
      f.facing = right ? 1 : -1;
      return 'specialS';
    }
    return 'specialN';
  }

  if (!f.grounded) {
    if (up) return 'uair';
    if (down) return 'dair';
    if (horiz) f.facing = right ? 1 : -1;
    return 'fair';
  }

  if (action === 'smash' || (bits & INPUT_BITS.SMASH)) {
    if (up) return 'usmash';
    if (down) return 'dsmash';
    if (horiz) f.facing = right ? 1 : -1;
    return 'fsmash';
  }

  // Ground tilts & jab
  if (up) return 'utilt';
  if (down) return 'dtilt';
  if (horiz) {
    f.facing = right ? 1 : -1;
    return 'ftilt';
  }
  return 'jab';
}

function startMove(state, f, moveKey, emit) {
  const def = FIGHTERS[f.fighterId];
  const move = def.moves[moveKey];
  if (!move) return;

  f.state = 'attack';
  f.stateFrame = 0;
  f.moveKey = moveKey;
  f.moveFrame = 0;
  f.chargeFrames = 0;
  f.moveHitSlots = [];
  f.swingEmitted = false;
  f.extraRecoveryFrames = 0;
  f.clip = move.clip || 'Attack_Jab';

  emit({
    type: 'move_start',
    slot: f.slot,
    fighterId: f.fighterId,
    moveKey,
    clip: f.clip,
    facing: f.facing,
    pos: { x: f.x + f.facing * (move.reachX || 0) * 0.45, y: f.y + (move.offsetY ?? 0.95), z: 0 },
    vfxHex: move.vfxHex || def.vfxPrimaryHex,
  });
}

function spawnProjectile(state, owner, move, emit, speedScaleX = 1.0, extraVy = 0.0, extraX = 0.0) {
  const def = FIGHTERS[owner.fighterId];
  const type = move.projectile;
  const id = state.nextProjectileId++;

  const speedX = (move.projSpeedX || 11.0) * speedScaleX * owner.facing;
  const speedY = (move.projSpeedY !== undefined ? move.projSpeedY : 2.5) + extraVy;
  const spawnX = owner.x + owner.facing * (def.radius + 0.45 + extraX);
  const spawnY = type === 'pot_anvil' ? owner.y + 0.55 : owner.y + def.height * 0.58;

  const projProfiles = {
    present_bomb: { radius: 0.44, gravity: -22.0, maxAge: 92, maxBounces: 1, aoeRadius: 2.15 },
    easter_egg: { radius: 0.38, gravity: -21.0, maxAge: 84, maxBounces: 2, aoeRadius: 0 },
    gold_coin: { radius: 0.34, gravity: -13.0, maxAge: 78, maxBounces: 2, aoeRadius: 0 },
    pot_anvil: { radius: 0.52, gravity: -34.0, maxAge: 65, maxBounces: 0, aoeRadius: 1.35 },
    heart_arrow: { radius: 0.36, gravity: -3.6, maxAge: 65, maxBounces: 0, aoeRadius: 0 },
  };
  const prof = projProfiles[type] || projProfiles.easter_egg;

  const proj = {
    id,
    type,
    ownerSlot: owner.slot,
    team: owner.team,
    fighterId: owner.fighterId,
    x: spawnX,
    y: spawnY,
    z: 0,
    vx: speedX,
    vy: speedY,
    radius: prof.radius,
    gravity: prof.gravity,
    age: 0,
    maxAge: prof.maxAge,
    bounces: 0,
    maxBounces: prof.maxBounces,
    aoeRadius: prof.aoeRadius,
    damage: move.damage,
    bkb: move.bkb,
    kbg: move.kbg,
    angleDeg: move.angleDeg,
    hitstopFrames: move.hitstopFrames || 5,
    meteor: Boolean(move.meteor),
    vfxHex: move.vfxHex || def.vfxPrimaryHex,
    reflected: false,
    hitSlots: [],
  };

  state.projectiles.push(proj);
  emit({
    type: 'projectile_spawn',
    projectileId: id,
    projectileType: type,
    slot: owner.slot,
    fighterId: owner.fighterId,
    facing: owner.facing,
    pos: { x: spawnX, y: spawnY, z: 0 },
    vfxHex: proj.vfxHex,
  });
}

/**
 * Resolves a combat hit (melee, throw, projectile, or hazard) onto a victim fighter.
 * Handles 5-frame Perfect Parry, Shield blocking, Super Armor, Crouch Cancel,
 * Smash % Knockback, DI trajectory bend, Hitlag, Tumble, and Kill-Zoom!
 */
function applyHitToVictim(state, {
  attacker = null,
  victim,
  victimInput = 0,
  damage,
  bkb,
  kbg,
  angleDeg,
  chargeMult = 1.0,
  baseHitstopFrames = 5,
  launchDirX = 1,
  vfxHex = '#F59E0B',
  isMeteor = false,
  isThrow = false,
  isHazard = false,
  isProjectile = false,
  projectileType = null,
  impactPos = null,
  emit,
}) {
  if (!victim || victim.eliminated || victim.state === 'respawn') return false;
  if (!isThrow && victim.invulnFrames > 0) return false;

  const vDef = FIGHTERS[victim.fighterId];
  const hitPos = impactPos || { x: victim.x, y: victim.y + vDef.height * 0.55, z: 0 };

  // 1. Shield & 5-Frame Perfect Parry (throws bypass shield!)
  if (!isThrow && victim.state === 'shield') {
    if (victim.parryWindowFrames > 0) {
      // PERFECT PARRY! Zero damage, zero shield drain, freezes attacker briefly!
      victim.state = 'idle';
      victim.stateFrame = 0;
      victim.clip = 'Idle';
      victim.parryWindowFrames = 0;
      victim.ultimateMeter = Math.min(100, +((victim.ultimateMeter || 0) + 18).toFixed(2));
      victim.invulnFrames = Math.max(victim.invulnFrames, 14);
      victim.shieldStunFrames = 0;

      if (attacker) {
        attacker.hitlagFrames = Math.max(attacker.hitlagFrames, 10);
        attacker.extraRecoveryFrames = (attacker.extraRecoveryFrames || 0) + 7;
      }
      state.hitstopFrames = Math.max(state.hitstopFrames, 6);

      emit({
        type: 'parry',
        defenderSlot: victim.slot,
        attackerSlot: attacker ? attacker.slot : -1,
        fighterId: victim.fighterId,
        pos: hitPos,
        vfxHex: '#FBBF24',
      });
      return true;
    }

    // Standard Shield Block
    const shieldDmg = damage * chargeMult * 1.35;
    victim.shieldHp = Math.max(0, victim.shieldHp - shieldDmg);
    victim.shieldStunFrames = Math.max(4, Math.round(damage * 0.6));
    victim.vx += launchDirX * (2.6 + damage * 0.22);
    state.hitstopFrames = Math.max(state.hitstopFrames, Math.max(3, computeHitlagFrames(damage, baseHitstopFrames) - 1));

    const shieldBreak = victim.shieldHp <= 0;
    if (shieldBreak) {
      victim.shieldHp = 35;
      victim.state = 'hitstun';
      victim.stateFrame = 0;
      victim.hitstunFrames = 72;
      victim.tumble = true;
      victim.grounded = false;
      victim.kbVx = launchDirX * 3.5;
      victim.kbVy = 11.2;
      victim.vy = 0;
      victim.clip = 'Hitstun';
    }

    emit({
      type: 'shield_hit',
      defenderSlot: victim.slot,
      attackerSlot: attacker ? attacker.slot : -1,
      fighterId: victim.fighterId,
      damage: shieldDmg,
      shieldHp: victim.shieldHp,
      shieldBreak,
      pos: hitPos,
      vfxHex: '#7DD3FC',
    });
    return true;
  }

  // 2. Super Armor check (e.g., Santa Sleigh Ram Tackle absorbs light knockback while taking damage)
  const victimMove = victim.state === 'attack' && victim.moveKey ? vDef.moves[victim.moveKey] : null;
  const hasSuperArmor =
    !isThrow &&
    Boolean(victimMove && victimMove.superArmor) &&
    victim.moveFrame >= victimMove.startup &&
    victim.moveFrame < victimMove.startup + victimMove.active;

  const effDamage = damage * chargeMult;
  const crouchCancel =
    !isThrow &&
    victim.grounded &&
    Boolean(victimInput & INPUT_BITS.DOWN) &&
    (victim.state === 'idle' || victim.state === 'run' || victim.state === 'crouch');

  const kb = computeSmashKnockback({
    victimPct: victim.percent,
    damage,
    weight: vDef.weight,
    bkb,
    kbg,
    chargeMult,
    crouchCancel,
  });

  victim.percent = Math.min(999, +(victim.percent + effDamage).toFixed(2));
  victim.ultimateMeter = Math.min(100, +((victim.ultimateMeter || 0) + effDamage * 1.45).toFixed(2));
  if (attacker) {
    attacker.damageDealt = +(attacker.damageDealt + effDamage).toFixed(2);
    if (attacker.moveKey !== 'ultimate') {
      attacker.ultimateMeter = Math.min(100, +((attacker.ultimateMeter || 0) + effDamage * 1.15).toFixed(2));
    }
    victim.lastHitBy = attacker.slot;
    victim.lastHitTimer = 360;
  }

  const hitlag = computeHitlagFrames(effDamage, baseHitstopFrames);
  state.hitstopFrames = Math.max(state.hitstopFrames, hitlag);
  victim.hitlagFrames = Math.max(victim.hitlagFrames, hitlag);
  if (attacker) attacker.hitlagFrames = Math.max(attacker.hitlagFrames, hitlag);

  if (hasSuperArmor && kb < 22.0) {
    emit({
      type: isHazard ? 'hazard_hit' : 'hit',
      attackerSlot: attacker ? attacker.slot : -1,
      victimSlot: victim.slot,
      attackerFighterId: attacker ? attacker.fighterId : null,
      victimFighterId: victim.fighterId,
      damage: effDamage,
      knockback: 0,
      launchVx: 0,
      launchVy: 0,
      hitstopFrames: hitlag,
      isKillBlow: false,
      isMeteor: false,
      superArmored: true,
      pos: hitPos,
      vfxHex,
    });
    return true;
  }

  // 3. Compute world launch angle + Directional Influence (±18°)
  const baseRad = (angleDeg * Math.PI) / 180;
  let worldRad;
  if (launchDirX >= 0) {
    worldRad = baseRad;
  } else {
    // Mirror horizontally around Y axis
    worldRad = Math.PI - baseRad;
  }
  const finalRad = applyDirectionalInfluence(worldRad, victimInput, launchDirX);
  const launchVx = Math.cos(finalRad) * kb;
  const launchVy = Math.sin(finalRad) * kb;

  // Release any grab victim was holding
  if (victim.grabTargetSlot >= 0) {
    const held = getFighterBySlot(state, victim.grabTargetSlot);
    if (held && held.state === 'grabbed') {
      held.state = 'idle';
      held.clip = 'Idle';
    }
    victim.grabTargetSlot = -1;
  }

  const hitstun = computeHitstunFrames(kb);
  victim.state = 'hitstun';
  victim.stateFrame = 0;
  victim.moveKey = null;
  victim.hitstunFrames = hitstun;
  victim.tumble = kb >= PHYSICS.TUMBLE_KB_THRESHOLD;
  victim.clip = 'Hitstun';
  victim.kbVx = launchVx;
  victim.kbVy = launchVy;
  victim.vx = 0;
  victim.vy = 0;
  victim.fastFalling = false;
  victim.ledgeSide = 0;

  if (launchVy > 1.2 || !victim.grounded) {
    victim.grounded = false;
    victim.onPlatformId = null;
  } else if (launchVy < -2.0 && victim.grounded) {
    // Ground meteor bounce! Classic Smash spike bounce off the floor
    victim.grounded = false;
    victim.onPlatformId = null;
    victim.kbVy = Math.abs(launchVy) * 0.72;
  }

  // 4. Lethal Sweetspot Kill-Zoom check
  const stage = STAGES[state.stageId] || STAGES.north_pole;
  const bz = stage.blastZones;
  const projDistX = (launchVx * Math.abs(launchVx)) / (2 * KB_DECAY_MPS2);
  const predictedX = victim.x + projDistX;
  const predictedY = victim.y + (launchVy > 0 ? (launchVy * launchVy) / (2 * (KB_DECAY_MPS2 + 12)) : 0);
  const threatensBlastZone =
    predictedX < bz.minX + 1.0 ||
    predictedX > bz.maxX - 1.0 ||
    predictedY > bz.maxY - 1.0 ||
    (isMeteor && victim.x < stage.mainDeck.minX - 0.3) ||
    (isMeteor && victim.x > stage.mainDeck.maxX + 0.3);

  const isKillBlow =
    kb >= PHYSICS.KILL_ZOOM_SPEED_THRESHOLD ||
    (threatensBlastZone && victim.percent >= 72 && kb >= 22.0);

  if (isKillBlow && state.killZoomFrames === 0) {
    state.killZoomFrames = 14;
    state.killZoomTargetSlot = victim.slot;
    emit({
      type: 'kill_zoom',
      attackerSlot: attacker ? attacker.slot : -1,
      victimSlot: victim.slot,
      knockback: kb,
      pos: hitPos,
      vfxHex,
    });
  }

  emit({
    type: isHazard ? 'hazard_hit' : 'hit',
    attackerSlot: attacker ? attacker.slot : -1,
    victimSlot: victim.slot,
    attackerFighterId: attacker ? attacker.fighterId : null,
    victimFighterId: victim.fighterId,
    damage: effDamage,
    knockback: kb,
    launchVx,
    launchVy,
    hitstopFrames: hitlag,
    isKillBlow,
    isMeteor: Boolean(isMeteor),
    isThrow: Boolean(isThrow),
    isProjectile: Boolean(isProjectile),
    projectileType,
    pos: hitPos,
    vfxHex,
  });

  return true;
}

function updateInputBuffer(f, input, pressed) {
  if (pressed & INPUT_BITS.ULTIMATE) {
    f.bufferedAction = 'ultimate';
    f.bufferedBits = input;
    f.bufferedFrames = PHYSICS.INPUT_BUFFER_FRAMES;
  } else if (pressed & INPUT_BITS.SPECIAL) {
    f.bufferedAction = 'special';
    f.bufferedBits = input;
    f.bufferedFrames = PHYSICS.INPUT_BUFFER_FRAMES;
  } else if (pressed & INPUT_BITS.SMASH) {
    f.bufferedAction = 'smash';
    f.bufferedBits = input;
    f.bufferedFrames = PHYSICS.INPUT_BUFFER_FRAMES;
  } else if (pressed & INPUT_BITS.ATTACK) {
    f.bufferedAction = 'attack';
    f.bufferedBits = input;
    f.bufferedFrames = PHYSICS.INPUT_BUFFER_FRAMES;
  } else if (pressed & INPUT_BITS.GRAB) {
    f.bufferedAction = 'grab';
    f.bufferedBits = input;
    f.bufferedFrames = PHYSICS.INPUT_BUFFER_FRAMES;
  } else if (pressed & INPUT_BITS.JUMP) {
    f.bufferedAction = 'jump';
    f.bufferedBits = input;
    f.bufferedFrames = PHYSICS.INPUT_BUFFER_FRAMES;
  } else if (f.bufferedFrames > 0) {
    f.bufferedFrames -= 1;
    if (f.bufferedFrames === 0) {
      f.bufferedAction = null;
      f.bufferedBits = 0;
    }
  }
}

function consumeBuffer(f) {
  const action = f.bufferedAction;
  const bits = f.bufferedBits;
  f.bufferedAction = null;
  f.bufferedBits = 0;
  f.bufferedFrames = 0;
  return { action, bits };
}

function canLedgeSnap(state, f, stage, input) {
  if (f.grounded || f.ledgeCooldown > 0) return 0;
  if (input & INPUT_BITS.DOWN) return 0;
  if (f.state !== 'air' && f.state !== 'helpless' && !(f.state === 'attack' && f.moveKey === 'specialU' && f.moveFrame > 3)) {
    return 0;
  }
  if (f.vy > 3.0 && f.moveKey !== 'specialU') return 0;

  const def = FIGHTERS[f.fighterId];
  const deck = stage.mainDeck;
  const handY = f.y + def.height * 0.68;
  if (Math.abs(handY - deck.topY) > PHYSICS.LEDGE_SNAP_RADIUS_Y) return 0;

  // Left ledge
  if (f.x <= deck.minX + 0.35 && Math.abs(f.x - deck.minX) <= PHYSICS.LEDGE_SNAP_RADIUS_X) {
    const occupied = state.fighters.some((o) => o.slot !== f.slot && o.state === 'ledge' && o.ledgeSide === -1);
    if (!occupied) return -1;
  }
  // Right ledge
  if (f.x >= deck.maxX - 0.35 && Math.abs(f.x - deck.maxX) <= PHYSICS.LEDGE_SNAP_RADIUS_X) {
    const occupied = state.fighters.some((o) => o.slot !== f.slot && o.state === 'ledge' && o.ledgeSide === 1);
    if (!occupied) return 1;
  }
  return 0;
}

function stepProjectiles(state, stage, inputsBySlot, emit) {
  const deck = stage.mainDeck;
  const bz = stage.blastZones;
  const surviving = [];

  for (let i = 0; i < state.projectiles.length; i++) {
    const p = state.projectiles[i];
    p.age += 1;

    const prevY = p.y;
    p.vy += p.gravity * FIXED_DT;
    p.x += p.vx * FIXED_DT;
    p.y += p.vy * FIXED_DT;

    let explodeNow = false;
    let destroyNow = false;

    // Deck bounce / collision
    const overDeck = p.x >= deck.minX && p.x <= deck.maxX;
    if (overDeck && prevY >= deck.topY - 0.15 && p.y - p.radius <= deck.topY && p.vy < 0) {
      if (p.type === 'pot_anvil') {
        // Heavy anvil shatters on stage deck with AoE shockwave!
        p.y = deck.topY + p.radius;
        explodeNow = true;
        destroyNow = true;
      } else if (p.bounces < p.maxBounces) {
        p.y = deck.topY + p.radius;
        p.bounces += 1;
        if (p.type === 'present_bomb') {
          p.vy = Math.max(4.8, Math.abs(p.vy) * 0.55);
          p.vx *= 0.72;
        } else if (p.type === 'easter_egg') {
          p.vy = Math.max(7.2, Math.abs(p.vy) * 0.78);
          p.vx *= 0.94;
        } else if (p.type === 'gold_coin') {
          p.vy = Math.max(5.8, Math.abs(p.vy) * 0.85);
          p.vx *= 1.04;
        }
      } else {
        if (p.type === 'present_bomb') explodeNow = true;
        destroyNow = true;
      }
    }

    // Soft platform bounce for easter_egg and gold_coin
    if (!destroyNow && (p.type === 'easter_egg' || p.type === 'gold_coin') && p.vy < 0 && p.bounces < p.maxBounces) {
      for (const plat of stage.platforms) {
        if (p.x >= plat.minX && p.x <= plat.maxX && prevY >= plat.y - 0.12 && p.y - p.radius <= plat.y) {
          p.y = plat.y + p.radius;
          p.bounces += 1;
          p.vy = plat.bouncy ? 11.2 : Math.max(6.2, Math.abs(p.vy) * 0.8);
          break;
        }
      }
    }

    // Direct fighter collision
    if (!destroyNow) {
      const owner = getFighterBySlot(state, p.ownerSlot);
      for (let j = 0; j < state.fighters.length; j++) {
        const v = state.fighters[j];
        if (v.eliminated || v.state === 'respawn' || v.invulnFrames > 0) continue;
        if (v.slot === p.ownerSlot) continue;
        if (!p.reflected && owner && v.team === owner.team) continue;
        if (p.hitSlots.includes(v.slot)) continue;

        const vDef = FIGHTERS[v.fighterId];
        // Active reflector protection inside projectile step so ultra-fast arrows never tunnel through reflector!
        const vMove = v.state === 'attack' && v.moveKey ? vDef.moves[v.moveKey] : null;
        if (
          vMove &&
          vMove.reflectsProjectiles &&
          v.moveFrame >= vMove.startup &&
          v.moveFrame < vMove.startup + vMove.active
        ) {
          const rdx = p.x - v.x;
          const rdy = p.y - (v.y + (vMove.offsetY ?? 0.95));
          const reflectReach = (vMove.radius || 1.5) + p.radius + 0.85;
          if (rdx * rdx + rdy * rdy <= reflectReach * reflectReach) {
            p.vx = -p.vx * 1.35;
            if (Math.abs(p.vx) < 8.0) p.vx = v.facing * 12.0;
            p.vy = Math.abs(p.vy) * 0.45 + 1.4;
            p.ownerSlot = v.slot;
            p.team = v.team;
            p.fighterId = v.fighterId;
            p.reflected = true;
            p.damage = +(p.damage * 1.35).toFixed(2);
            p.age = 0;
            p.hitSlots = [];
            p.vfxHex = vDef.vfxPrimaryHex;
            emit({
              type: 'parry',
              defenderSlot: v.slot,
              attackerSlot: p.ownerSlot,
              fighterId: v.fighterId,
              reflectedProjectile: p.type,
              pos: { x: p.x, y: p.y, z: 0 },
              vfxHex: '#F472B6',
            });
            break;
          }
        }

        const cx = v.x;
        const cy = v.y + vDef.height * 0.52;
        const dx = p.x - cx;
        const dy = p.y - cy;
        const reach = p.radius + vDef.radius + 0.25;
        if (dx * dx + dy * dy <= reach * reach) {
          p.hitSlots.push(v.slot);
          if (p.type === 'present_bomb') {
            explodeNow = true;
          } else {
            const launchDirX = p.vx >= 0 ? 1 : -1;
            applyHitToVictim(state, {
              attacker: owner,
              victim: v,
              victimInput: getInputForSlot(inputsBySlot, v.slot),
              damage: p.damage,
              bkb: p.bkb,
              kbg: p.kbg,
              angleDeg: p.angleDeg,
              baseHitstopFrames: p.hitstopFrames,
              launchDirX,
              vfxHex: p.vfxHex,
              isMeteor: p.meteor,
              isProjectile: true,
              projectileType: p.type,
              impactPos: { x: p.x, y: p.y, z: 0 },
              emit,
            });
            emit({
              type: 'projectile_hit',
              projectileId: p.id,
              projectileType: p.type,
              ownerSlot: p.ownerSlot,
              victimSlot: v.slot,
              explosion: false,
              pos: { x: p.x, y: p.y, z: 0 },
              vfxHex: p.vfxHex,
            });
          }
          destroyNow = true;
          break;
        }
      }
    }

    // Fuse expiration
    if (!destroyNow && p.age >= p.maxAge) {
      if (p.type === 'present_bomb') explodeNow = true;
      destroyNow = true;
    }

    // Out of bounds
    if (p.x < bz.minX - 2 || p.x > bz.maxX + 2 || p.y < bz.minY - 2 || p.y > bz.maxY + 2) {
      destroyNow = true;
    }

    // AoE Explosion (Present Bomb or Pot Anvil ground shatter)
    if (explodeNow && p.aoeRadius > 0) {
      const owner = getFighterBySlot(state, p.ownerSlot);
      for (let j = 0; j < state.fighters.length; j++) {
        const v = state.fighters[j];
        if (v.eliminated || v.state === 'respawn' || v.invulnFrames > 0) continue;
        if (v.slot === p.ownerSlot && !p.reflected) continue;
        if (!p.reflected && owner && v.team === owner.team) continue;
        const vDef = FIGHTERS[v.fighterId];
        const dx = v.x - p.x;
        const dy = (v.y + vDef.height * 0.5) - p.y;
        if (dx * dx + dy * dy <= (p.aoeRadius + vDef.radius) ** 2) {
          applyHitToVictim(state, {
            attacker: owner,
            victim: v,
            victimInput: getInputForSlot(inputsBySlot, v.slot),
            damage: p.damage,
            bkb: p.bkb,
            kbg: p.kbg,
            angleDeg: p.type === 'pot_anvil' ? 68 : p.angleDeg,
            baseHitstopFrames: p.hitstopFrames,
            launchDirX: dx >= 0 ? 1 : -1,
            vfxHex: p.vfxHex,
            isMeteor: false,
            isProjectile: true,
            projectileType: p.type,
            impactPos: { x: p.x, y: p.y, z: 0 },
            emit,
          });
        }
      }
      emit({
        type: 'projectile_hit',
        projectileId: p.id,
        projectileType: p.type,
        ownerSlot: p.ownerSlot,
        victimSlot: -1,
        explosion: true,
        aoeRadius: p.aoeRadius,
        pos: { x: p.x, y: p.y, z: 0 },
        vfxHex: p.vfxHex,
      });
    }

    if (!destroyNow) {
      surviving.push(p);
    }
  }

  state.projectiles = surviving;
}

function stepStageHazard(state, stage, inputsBySlot, emit) {
  if (!state.hazardsOn || !stage.hazard) return;
  const hDef = stage.hazard;
  const hz = state.hazard;
  hz.timer += 1;

  const idleDuration = Math.max(60, hDef.periodFrames - hDef.warningFrames - hDef.activeFrames);

  if (hz.phase === 'idle') {
    if (hz.timer >= idleDuration) {
      hz.phase = 'warning';
      hz.timer = 0;
      hz.hitSlots = [];
      hz.dir = nextRand(state).value < 0.5 ? 1 : -1;
      hz.x = hz.dir > 0 ? stage.blastZones.minX + 1.0 : stage.blastZones.maxX - 1.0;
      hz.y = hDef.y;
    }
  } else if (hz.phase === 'warning') {
    if (hz.timer >= hDef.warningFrames) {
      hz.phase = 'active';
      hz.timer = 0;
      hz.hitSlots = [];
    }
  } else if (hz.phase === 'active') {
    const progress = hz.timer / Math.max(1, hDef.activeFrames);

    if (stage.id === 'north_pole') {
      // Sleigh Express sweeps horizontally at y = 2.9
      const span = stage.blastZones.maxX - stage.blastZones.minX;
      hz.x = hz.dir > 0
        ? stage.blastZones.minX + progress * span
        : stage.blastZones.maxX - progress * span;
      hz.y = hDef.y;

      for (const v of state.fighters) {
        if (v.eliminated || v.state === 'respawn' || v.invulnFrames > 0) continue;
        if (hz.hitSlots.includes(v.slot)) continue;
        if (Math.abs(v.x - hz.x) < 1.85 && Math.abs((v.y + 0.85) - hz.y) < 1.2) {
          hz.hitSlots.push(v.slot);
          applyHitToVictim(state, {
            attacker: null,
            victim: v,
            victimInput: getInputForSlot(inputsBySlot, v.slot),
            damage: hDef.damage,
            bkb: hDef.bkb,
            kbg: hDef.kbg,
            angleDeg: 42,
            baseHitstopFrames: 6,
            launchDirX: hz.dir,
            vfxHex: '#F59E0B',
            isHazard: true,
            impactPos: { x: hz.x, y: hz.y, z: 0 },
            emit,
          });
        }
      }
    } else if (stage.id === 'emerald_cliffs') {
      // Rainbow Surge directional wind boost across the arena
      hz.x = 0;
      hz.y = hDef.y;
      for (const v of state.fighters) {
        if (v.eliminated || v.state === 'respawn') continue;
        if (v.y >= -0.5 && v.y <= 3.8) {
          v.vx += hz.dir * hDef.boostVx;
        }
      }
    } else if (stage.id === 'cottontail_orchard') {
      // Giant Bouncy Egg hops across main deck
      const minX = stage.mainDeck.minX - 2.0;
      const maxX = stage.mainDeck.maxX + 2.0;
      hz.x = hz.dir > 0
        ? minX + progress * (maxX - minX)
        : maxX - progress * (maxX - minX);
      hz.y = hDef.y + Math.abs(Math.sin(progress * Math.PI * 3.0)) * 2.1;

      for (const v of state.fighters) {
        if (v.eliminated || v.state === 'respawn' || v.invulnFrames > 0) continue;
        if (hz.hitSlots.includes(v.slot)) continue;
        const dx = v.x - hz.x;
        const dy = (v.y + 0.85) - hz.y;
        if (dx * dx + dy * dy < 1.65 * 1.65) {
          hz.hitSlots.push(v.slot);
          applyHitToVictim(state, {
            attacker: null,
            victim: v,
            victimInput: getInputForSlot(inputsBySlot, v.slot),
            damage: hDef.damage,
            bkb: hDef.bkb,
            kbg: hDef.kbg,
            angleDeg: 64,
            baseHitstopFrames: 5,
            launchDirX: dx >= 0 ? 1 : -1,
            vfxHex: '#38BDF8',
            isHazard: true,
            impactPos: { x: hz.x, y: hz.y, z: 0 },
            emit,
          });
        }
      }
    } else if (stage.id === 'valentine_sanctuary') {
      // Rose Thermal Updraft gently lifts fighters in the central sanctuary column
      hz.x = 0;
      hz.y = hDef.y;
      for (const v of state.fighters) {
        if (v.eliminated || v.state === 'respawn' || v.grounded) continue;
        if (Math.abs(v.x) < 5.4 && v.y > -1.5 && v.y < 8.5) {
          v.vy = Math.min(v.vy + hDef.liftVy, 12.0);
        }
      }
    }

    if (hz.timer >= hDef.activeFrames) {
      hz.phase = 'idle';
      hz.timer = 0;
      hz.hitSlots = [];
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Main Deterministic 60 Hz Simulation Step
// ---------------------------------------------------------------------------

/**
 * Steps the entire Smash 64 simulation forward by exactly one fixed 1/60s tick.
 * Pure & deterministic — zero `Math.random()`, zero DOM, zero Three.js.
 */
export function stepSimulation(state, inputsBySlot = {}, eventSink = null) {
  const emit = makeEmitter(state, eventSink);
  const stage = STAGES[state.stageId] || STAGES.north_pole;
  const deck = stage.mainDeck;
  const bz = stage.blastZones;

  state.frame += 1;

  // Phase: Countdown
  if (state.phase === 'countdown') {
    state.phaseTimer = Math.max(0, state.phaseTimer - 1);
    if (state.phaseTimer === 0) {
      state.phase = 'playing';
    }
    return state;
  }

  // Phase: Victory celebration
  if (state.phase === 'victory') {
    state.phaseTimer += 1;
    for (const f of state.fighters) {
      if (f.slot === state.winnerSlot && !f.eliminated) {
        f.clip = 'Victory';
        f.vx *= 0.82;
      }
    }
    return state;
  }

  // Dramatic Lethal Kill-Zoom Freeze
  if (state.killZoomFrames > 0) {
    state.killZoomFrames -= 1;
    // Allow subtle SDI wiggle during kill-zoom freeze
    for (const f of state.fighters) {
      if (f.eliminated) continue;
      const input = getInputForSlot(inputsBySlot, f.slot);
      const pressed = input & ~f.prevInputBits;
      updateInputBuffer(f, input, pressed);
      if (f.hitlagFrames > 0 && (pressed & DIR_MASK)) {
        const sdi = computeSdiOffset(input);
        f.x += sdi.dx * 0.5;
        f.y += sdi.dy * 0.5;
      }
      f.prevInputBits = input;
    }
    return state;
  }

  // Global Match Hitstop Freeze (42-96ms tactile punch + SDI wiggle)
  if (state.hitstopFrames > 0) {
    state.hitstopFrames -= 1;
    for (const f of state.fighters) {
      if (f.eliminated) continue;
      const input = getInputForSlot(inputsBySlot, f.slot);
      const pressed = input & ~f.prevInputBits;
      updateInputBuffer(f, input, pressed);
      if (f.hitlagFrames > 0) {
        f.hitlagFrames -= 1;
        if (pressed & DIR_MASK) {
          const sdi = computeSdiOffset(input);
          f.x += sdi.dx;
          f.y += sdi.dy;
        }
      }
      f.prevInputBits = input;
    }
    return state;
  }

  // -------------------------------------------------------------------------
  // Step each fighter's state machine & physics
  // -------------------------------------------------------------------------
  for (let idx = 0; idx < state.fighters.length; idx++) {
    const f = state.fighters[idx];
    if (f.eliminated) continue;

    const def = FIGHTERS[f.fighterId];
    const input = getInputForSlot(inputsBySlot, f.slot);
    const pressed = input & ~f.prevInputBits;

    f.prevX = f.x;
    f.prevY = f.y;
    f.stateFrame += 1;

    if (f.invulnFrames > 0) f.invulnFrames -= 1;
    if (f.ledgeCooldown > 0) f.ledgeCooldown -= 1;
    if (f.dropThroughFrames > 0) f.dropThroughFrames -= 1;
    if (f.lastHitTimer > 0) f.lastHitTimer -= 1;
    if (f.landingLagFrames > 0) f.landingLagFrames -= 1;

    // Regenerate shield when not actively shielding
    if (f.state !== 'shield') {
      f.shieldHp = Math.min(PHYSICS.SHIELD_MAX, f.shieldHp + PHYSICS.SHIELD_REGEN_PER_FRAME);
      f.parryWindowFrames = 0;
    }

    // Update 7-frame input buffer
    updateInputBuffer(f, input, pressed);

    // -----------------------------------------------------------------------
    // Respawn hover platform state
    // -----------------------------------------------------------------------
    if (f.state === 'respawn') {
      f.respawnTimer -= 1;
      f.vx = 0;
      f.vy = 0;
      f.kbVx = 0;
      f.kbVy = 0;
      f.clip = 'Idle';
      if (f.respawnTimer <= 0 || (f.stateFrame > 14 && (input & (DIR_MASK | INPUT_BITS.JUMP | INPUT_BITS.ATTACK)))) {
        f.state = 'air';
        f.stateFrame = 0;
        f.grounded = false;
        f.invulnFrames = PHYSICS.RESPAWN_INVULN_FRAMES;
      }
      f.prevInputBits = input;
      continue;
    }

    // -----------------------------------------------------------------------
    // Grabbed state (held by another fighter until thrown or released)
    // -----------------------------------------------------------------------
    if (f.state === 'grabbed') {
      f.clip = 'Hitstun';
      f.vx = 0;
      f.vy = 0;
      f.prevInputBits = input;
      continue;
    }

    // -----------------------------------------------------------------------
    // Grab / Throw state
    // -----------------------------------------------------------------------
    if (f.state === 'grab') {
      f.vx *= 0.78;
      if (f.grabTargetSlot >= 0) {
        const held = getFighterBySlot(state, f.grabTargetSlot);
        f.grabTimer -= 1;
        if (!held || held.eliminated || held.state !== 'grabbed') {
          f.grabTargetSlot = -1;
          f.state = 'idle';
          f.stateFrame = 0;
        } else {
          held.x = f.x + f.facing * 0.85;
          held.y = f.y + 0.1;
          held.facing = -f.facing;
          const throwRequested =
            f.grabTimer <= 0 ||
            (f.stateFrame >= 6 && Boolean(input & (DIR_MASK | INPUT_BITS.ATTACK | INPUT_BITS.GRAB)));
          if (throwRequested) {
            let throwAngle = 38;
            let dirX = f.facing;
            if (input & INPUT_BITS.UP) {
              throwAngle = 84;
            } else if (input & INPUT_BITS.DOWN) {
              throwAngle = 66;
            } else if ((f.facing > 0 && (input & INPUT_BITS.LEFT)) || (f.facing < 0 && (input & INPUT_BITS.RIGHT))) {
              dirX = -f.facing;
              f.facing = dirX;
              throwAngle = 36;
            }
            held.state = 'idle';
            f.grabTargetSlot = -1;
            applyHitToVictim(state, {
              attacker: f,
              victim: held,
              victimInput: getInputForSlot(inputsBySlot, held.slot),
              damage: 9.5,
              bkb: 8.8,
              kbg: 78,
              angleDeg: throwAngle,
              baseHitstopFrames: 5,
              launchDirX: dirX,
              vfxHex: def.vfxPrimaryHex,
              isThrow: true,
              emit,
            });
            f.state = 'idle';
            f.stateFrame = 0;
            f.clip = 'Attack_Heavy';
          }
        }
      } else {
        // Active grab attempt window: frames 4..7
        if (f.stateFrame === 4) {
          emit({
            type: 'move_swing',
            slot: f.slot,
            fighterId: f.fighterId,
            moveKey: 'grab',
            clip: 'Attack_Jab',
            pos: { x: f.x + f.facing * 1.1, y: f.y + 0.95, z: 0 },
            originPos: { x: f.x, y: f.y + 0.95, z: 0 },
            facing: f.facing,
            slashRadius: 1.4,
            vfxHex: def.vfxSecondaryHex,
            secondaryHex: def.vfxPrimaryHex,
            shockwave: false,
            meteor: false,
          });
        }
        if (f.stateFrame >= 4 && f.stateFrame <= 7) {
          for (const target of state.fighters) {
            if (!isHostile(f, target) || target.eliminated || target.invulnFrames > 0 || target.state === 'respawn') continue;
            const dx = (target.x - f.x) * f.facing;
            const dy = Math.abs(target.y - f.y);
            if (dx >= -0.25 && dx <= 1.65 && dy <= 1.15) {
              f.grabTargetSlot = target.slot;
              f.grabTimer = 14;
              f.stateFrame = 0;
              target.state = 'grabbed';
              target.stateFrame = 0;
              target.clip = 'Hitstun';
              target.moveKey = null;
              target.vx = 0;
              target.vy = 0;
              break;
            }
          }
        }
        if (f.stateFrame >= 19) {
          f.state = f.grounded ? 'idle' : 'air';
          f.stateFrame = 0;
        }
      }
      f.prevInputBits = input;
      continue;
    }

    // -----------------------------------------------------------------------
    // Ledge Hang & Getup Mechanics
    // -----------------------------------------------------------------------
    if (f.state === 'ledge') {
      f.vx = 0;
      f.vy = 0;
      f.kbVx = 0;
      f.kbVy = 0;
      f.clip = 'Idle';
      const inward = f.ledgeSide < 0 ? Boolean(input & INPUT_BITS.RIGHT) : Boolean(input & INPUT_BITS.LEFT);
      const canAct = f.stateFrame >= 6;
      const forceGetup = f.stateFrame >= 135;

      if (canAct && (Boolean(pressed & INPUT_BITS.JUMP) || Boolean(pressed & INPUT_BITS.UP) || f.bufferedAction === 'jump')) {
        consumeBuffer(f);
        f.state = 'air';
        f.stateFrame = 0;
        f.x = f.ledgeSide < 0 ? deck.minX + 0.35 : deck.maxX - 0.35;
        f.y = deck.topY + 0.12;
        f.vx = f.facing * 5.4;
        f.vy = def.fullHopVel * 0.96;
        f.ledgeSide = 0;
        f.ledgeCooldown = PHYSICS.LEDGE_COOLDOWN_FRAMES;
        f.clip = 'Jump';
        emit({
          type: 'jump',
          slot: f.slot,
          fighterId: f.fighterId,
          isShortHop: false,
          pos: { x: f.x, y: f.y, z: 0 },
          vfxHex: def.vfxSecondaryHex,
        });
      } else if (canAct && (Boolean(pressed & (INPUT_BITS.ATTACK | INPUT_BITS.SPECIAL)) || f.bufferedAction === 'attack')) {
        consumeBuffer(f);
        f.x = f.ledgeSide < 0 ? deck.minX + 0.75 : deck.maxX - 0.75;
        f.y = deck.topY;
        f.grounded = true;
        f.ledgeSide = 0;
        f.ledgeCooldown = PHYSICS.LEDGE_COOLDOWN_FRAMES;
        f.invulnFrames = Math.max(f.invulnFrames, 10);
        startMove(state, f, 'ftilt', emit);
      } else if ((canAct && (inward || Boolean(pressed & INPUT_BITS.SHIELD))) || forceGetup) {
        f.x = f.ledgeSide < 0 ? deck.minX + 1.3 : deck.maxX - 1.3;
        f.y = deck.topY;
        f.grounded = true;
        f.vx = f.facing * 4.2;
        f.invulnFrames = Math.max(f.invulnFrames, 14);
        f.state = 'idle';
        f.stateFrame = 0;
        f.ledgeSide = 0;
        f.ledgeCooldown = PHYSICS.LEDGE_COOLDOWN_FRAMES;
        f.clip = 'Run';
      } else if (canAct && Boolean(pressed & INPUT_BITS.DOWN)) {
        f.state = 'air';
        f.stateFrame = 0;
        f.vy = -2.2;
        f.ledgeSide = 0;
        f.ledgeCooldown = PHYSICS.LEDGE_COOLDOWN_FRAMES;
        f.clip = 'Fall';
      }

      f.prevInputBits = input;
      continue;
    }

    // -----------------------------------------------------------------------
    // Shield State (with 5-frame Perfect Parry window on entry)
    // -----------------------------------------------------------------------
    if (f.state === 'shield') {
      f.clip = 'Shield';
      f.vx *= Math.max(0, 1 - PHYSICS.GROUND_FRICTION * FIXED_DT * 0.45);
      f.shieldHp = Math.max(0, f.shieldHp - PHYSICS.SHIELD_DECAY_PER_FRAME);
      if (f.parryWindowFrames > 0) f.parryWindowFrames -= 1;

      if (f.shieldHp <= 0) {
        f.shieldHp = 35;
        f.state = 'hitstun';
        f.stateFrame = 0;
        f.hitstunFrames = 70;
        f.tumble = true;
        f.grounded = false;
        f.kbVy = 10.5;
        f.clip = 'Hitstun';
        emit({
          type: 'shield_hit',
          defenderSlot: f.slot,
          attackerSlot: -1,
          fighterId: f.fighterId,
          damage: 0,
          shieldHp: 0,
          shieldBreak: true,
          pos: { x: f.x, y: f.y + 0.95, z: 0 },
          vfxHex: '#7DD3FC',
        });
      } else if (f.shieldStunFrames > 0) {
        f.shieldStunFrames -= 1;
      } else {
        // Shield-grab or jump out of shield!
        if ((pressed & INPUT_BITS.ULTIMATE) && (f.ultimateMeter || 0) >= 100 && def.moves.ultimate) {
          f.ultimateMeter = 0;
          f.invulnFrames = Math.max(f.invulnFrames, 32);
          state.hitstopFrames = Math.max(state.hitstopFrames, 6);
          if (input & INPUT_BITS.RIGHT) f.facing = 1;
          else if (input & INPUT_BITS.LEFT) f.facing = -1;
          emit({
            type: 'ultimate_start',
            slot: f.slot,
            fighterId: f.fighterId,
            name: def.ultimateName || def.moves.ultimate.name,
            pos: { x: f.x, y: f.y + 1.15, z: 0 },
            vfxHex: def.moves.ultimate.vfxHex || def.vfxPrimaryHex,
          });
          startMove(state, f, 'ultimate', emit);
        } else if (pressed & INPUT_BITS.GRAB) {
          f.state = 'grab';
          f.stateFrame = 0;
          f.clip = 'Attack_Jab';
        } else if (pressed & INPUT_BITS.JUMP) {
          f.state = 'jumpsquat';
          f.stateFrame = 0;
          f.jumpsquatHeld = true;
          f.clip = 'Jump';
        } else if (!(input & INPUT_BITS.SHIELD)) {
          f.state = 'idle';
          f.stateFrame = 0;
          f.clip = 'Idle';
        }
      }
    }

    // -----------------------------------------------------------------------
    // 3-Frame Jumpsquat (Short-Hop vs Full-Hop differentiation!)
    // -----------------------------------------------------------------------
    else if (f.state === 'jumpsquat') {
      f.clip = 'Jump';
      if (!(input & INPUT_BITS.JUMP)) {
        f.jumpsquatHeld = false;
      }
      if (f.stateFrame >= PHYSICS.JUMPSQUAT_FRAMES) {
        const isShortHop = !f.jumpsquatHeld;
        f.vy = isShortHop ? def.shortHopVel : def.fullHopVel;
        if (input & INPUT_BITS.LEFT) {
          f.vx = Math.min(f.vx, -def.airSpeed * 0.78);
          f.facing = -1;
        } else if (input & INPUT_BITS.RIGHT) {
          f.vx = Math.max(f.vx, def.airSpeed * 0.78);
          f.facing = 1;
        }
        f.grounded = false;
        f.onPlatformId = null;
        f.coyoteFrames = 0;
        f.fastFalling = false;
        f.state = 'air';
        f.stateFrame = 0;
        f.clip = 'Jump';
        emit({
          type: 'jump',
          slot: f.slot,
          fighterId: f.fighterId,
          isShortHop,
          pos: { x: f.x, y: f.y, z: 0 },
          vfxHex: def.vfxSecondaryHex,
        });
      }
    }

    // -----------------------------------------------------------------------
    // Directional Air Dodge
    // -----------------------------------------------------------------------
    else if (f.state === 'air_dodge') {
      f.clip = 'Shield';
      f.vx *= 0.88;
      f.vy *= 0.88;
      if (f.stateFrame >= PHYSICS.AIR_DODGE_FRAMES) {
        f.state = f.grounded ? 'idle' : 'air';
        f.stateFrame = 0;
      }
    }

    // -----------------------------------------------------------------------
    // Hitstun & Tumble
    // -----------------------------------------------------------------------
    else if (f.state === 'hitstun') {
      f.clip = 'Hitstun';
      f.hitstunFrames -= 1;

      // Authentic Smash directional knockback decay:
      // Horizontal launch sails cleanly across ±18.5m side blast zones; vertical launch obeys strong gravity!
      const decelX = KB_DECAY_MPS2 * 0.62 * FIXED_DT;
      if (Math.abs(f.kbVx) <= decelX) f.kbVx = 0;
      else f.kbVx -= Math.sign(f.kbVx) * decelX;

      const decelY = KB_DECAY_MPS2 * (f.kbVy > 0 ? 1.35 : 0.45) * FIXED_DT;
      if (Math.abs(f.kbVy) <= decelY) f.kbVy = 0;
      else f.kbVy -= Math.sign(f.kbVy) * decelY;

      if (f.hitstunFrames <= 0) {
        // Carry residual launch momentum cleanly into air/ground movement
        f.vx += f.kbVx * 0.85;
        f.vy += f.kbVy * 0.72;
        f.kbVx = 0;
        f.kbVy = 0;
        f.tumble = false;
        f.state = f.grounded ? 'idle' : 'air';
        f.stateFrame = 0;
      }
    }

    // -----------------------------------------------------------------------
    // Attack Execution (Startup / Charge / Active + Whiff VFX / Recovery)
    // -----------------------------------------------------------------------
    else if (f.state === 'attack') {
      const move = def.moves[f.moveKey];
      if (!move) {
        f.state = f.grounded ? 'idle' : 'air';
        f.stateFrame = 0;
      } else {
        f.clip = move.clip || 'Attack_Jab';

        // Chargeable Smash hold (up to 40 frames -> up to 1.35x damage & KB!)
        const holdPoint = Math.max(2, Math.floor(move.startup * 0.5));
        const holdingCharge =
          move.chargeable &&
          f.grounded &&
          f.moveFrame === holdPoint &&
          f.chargeFrames < 40 &&
          Boolean(input & (INPUT_BITS.SMASH | INPUT_BITS.ATTACK));

        if (holdingCharge) {
          f.chargeFrames += 1;
        } else {
          f.moveFrame += 1;
        }

        const activeStart = move.startup;
        const activeEnd = move.startup + move.active;
        const totalFrames = activeEnd + move.recovery + (f.extraRecoveryFrames || 0);

        // Ground friction during ground attacks (except dash specials)
        if (f.grounded && !move.dashVx) {
          f.vx *= Math.max(0, 1 - PHYSICS.GROUND_FRICTION * FIXED_DT * 0.65);
        } else if (!f.grounded && !move.dashVx && !move.recoveryVy && !move.slamVy) {
          // Crisp Smash aerial drift during aerials
          const wishX = (input & INPUT_BITS.RIGHT ? 1 : 0) - (input & INPUT_BITS.LEFT ? 1 : 0);
          if (wishX !== 0) {
            const targetVx = wishX * def.airSpeed * 0.85;
            f.vx += (targetVx - f.vx) * Math.min(1, def.airAccel * 0.45 * FIXED_DT);
          }
        }

        // First Active Frame -> emit `move_swing` EVEN ON WHIFF + spawn projectile / recovery burst!
        if (f.moveFrame === activeStart && !f.swingEmitted) {
          f.swingEmitted = true;
          emit({
            type: 'move_swing',
            slot: f.slot,
            fighterId: f.fighterId,
            moveKey: f.moveKey,
            clip: f.clip,
            pos: {
              x: f.x + f.facing * (move.reachX ?? 0.9),
              y: f.y + (move.offsetY ?? 0.95),
              z: 0,
            },
            originPos: { x: f.x, y: f.y + 0.95, z: 0 },
            facing: f.facing,
            slashRadius: move.slashRadius ?? 1.9,
            vfxHex: move.vfxHex || def.vfxPrimaryHex,
            secondaryHex: def.vfxSecondaryHex,
            shockwave: Boolean(move.shockwave),
            meteor: Boolean(move.meteor),
          });

          if (move.projectile) {
            const count = Math.max(1, move.multiProjectiles | 0);
            if (count <= 1) {
              spawnProjectile(state, f, move, emit);
            } else {
              for (let pi = 0; pi < count; pi++) {
                const spread = pi - (count - 1) * 0.5;
                spawnProjectile(state, f, move, emit, 1.0 + spread * 0.10, spread * 1.65, Math.abs(spread) * 0.14);
              }
            }
          }
          if (move.recoveryVy) {
            const steerX = (input & INPUT_BITS.RIGHT ? 1 : 0) - (input & INPUT_BITS.LEFT ? 1 : 0);
            if (steerX !== 0) f.facing = steerX;
            f.vy = move.recoveryVy;
            f.vx = (steerX !== 0 ? steerX : f.facing * 0.65) * (move.recoveryVx || 5.5);
            f.grounded = false;
            f.onPlatformId = null;
            f.fastFalling = false;
          }
          if (move.slamVy) {
            f.vy = f.grounded ? 6.2 : move.slamVy;
            f.grounded = false;
            f.onPlatformId = null;
            f.vx *= 0.2;
          }
        }

        // Active Hitbox Window
        if (f.moveFrame >= activeStart && f.moveFrame < activeEnd) {
          if (move.dashVx) {
            f.vx = f.facing * move.dashVx;
          }
          if (move.slamVy && f.moveFrame > activeStart + 2 && !f.grounded) {
            f.vy = Math.min(f.vy, move.slamVy);
          }

          // Cupid's Charm Ring Reflector reverses incoming enemy projectiles!
          if (move.reflectsProjectiles) {
            const rx = f.x;
            const ry = f.y + (move.offsetY ?? 0.95);
            const reflectR = (move.radius || 1.5) + 0.85;
            for (const p of state.projectiles) {
              if (p.ownerSlot === f.slot) continue;
              const dx = p.x - rx;
              const dy = p.y - ry;
              if (dx * dx + dy * dy <= (reflectR + p.radius) ** 2) {
                p.vx = -p.vx * 1.35;
                if (Math.abs(p.vx) < 8.0) p.vx = f.facing * 12.0;
                p.vy = Math.abs(p.vy) * 0.45 + 1.4;
                p.ownerSlot = f.slot;
                p.team = f.team;
                p.fighterId = f.fighterId;
                p.reflected = true;
                p.damage = +(p.damage * 1.35).toFixed(2);
                p.age = 0;
                p.hitSlots = [];
                p.vfxHex = def.vfxPrimaryHex;
                emit({
                  type: 'parry',
                  defenderSlot: f.slot,
                  attackerSlot: -1,
                  fighterId: f.fighterId,
                  reflectedProjectile: p.type,
                  pos: { x: p.x, y: p.y, z: 0 },
                  vfxHex: '#F472B6',
                });
              }
            }
          }

          // Melee Hitbox Overlap Check (only for non-projectile moves)
          if (!move.projectile) {
            const hx = f.x + f.facing * (move.reachX || 0);
            const hy = f.y + (move.offsetY ?? 0.95);
            const hr = move.radius || 0.72;
            const chargeMult = 1.0 + (f.chargeFrames / 40) * 0.35;

            for (const v of state.fighters) {
              if (!isHostile(f, v) || v.eliminated || v.state === 'respawn' || v.invulnFrames > 0) continue;
              if (f.moveHitSlots.includes(v.slot)) continue;

              const vDef = FIGHTERS[v.fighterId];
              const vx = v.x;
              const vy = Math.max(v.y, Math.min(hy, v.y + vDef.height));
              const dx = hx - vx;
              const dy = hy - vy;
              const combinedR = hr + vDef.radius + 0.16;
              if (dx * dx + dy * dy <= combinedR * combinedR) {
                f.moveHitSlots.push(v.slot);
                const launchDirX = move.shockwave
                  ? (v.x >= f.x ? 1 : -1)
                  : f.facing;
                applyHitToVictim(state, {
                  attacker: f,
                  victim: v,
                  victimInput: getInputForSlot(inputsBySlot, v.slot),
                  damage: move.damage,
                  bkb: move.bkb,
                  kbg: move.kbg,
                  angleDeg: move.angleDeg,
                  chargeMult,
                  baseHitstopFrames: move.hitstopFrames || 5,
                  launchDirX,
                  vfxHex: move.vfxHex || def.vfxPrimaryHex,
                  isMeteor: Boolean(move.meteor),
                  impactPos: { x: (hx + vx) * 0.5, y: (hy + vy) * 0.5, z: 0 },
                  emit,
                });
              }
            }
          }
        } else if (move.dashVx && f.moveFrame >= activeEnd) {
          // Snappy end-of-dash brake
          f.vx *= 0.8;
        }

        // End of Move
        if (f.moveFrame >= totalFrames) {
          const wasRecovery = f.moveKey === 'specialU';
          f.moveKey = null;
          f.moveFrame = 0;
          f.chargeFrames = 0;
          f.extraRecoveryFrames = 0;
          if (wasRecovery && !f.grounded) {
            f.state = 'helpless';
            f.clip = 'Fall';
          } else {
            f.state = f.grounded ? 'idle' : 'air';
          }
          f.stateFrame = 0;
        }
      }
    }

    // -----------------------------------------------------------------------
    // Actionable Locomotion States (`idle`, `run`, `air`, `helpless`)
    // -----------------------------------------------------------------------
    else {
      const wishX = (input & INPUT_BITS.RIGHT ? 1 : 0) - (input & INPUT_BITS.LEFT ? 1 : 0);
      const isHelpless = f.state === 'helpless';

      if (f.grounded) {
        f.coyoteFrames = PHYSICS.COYOTE_FRAMES;
        f.airJumpsLeft = def.maxAirJumps;
        f.fastFalling = false;

        if (wishX !== 0) {
          f.facing = wishX;
          const targetVx = wishX * def.runSpeed;
          f.vx += (targetVx - f.vx) * Math.min(1, def.groundAccel * FIXED_DT);
          f.state = 'run';
          f.clip = 'Run';
        } else if (input & INPUT_BITS.DOWN) {
          const decel = PHYSICS.GROUND_FRICTION * 1.4 * FIXED_DT;
          if (Math.abs(f.vx) <= decel) f.vx = 0;
          else f.vx -= Math.sign(f.vx) * decel;
          f.state = 'crouch';
          f.clip = 'Crouch';
        } else {
          // Snappy ground friction (zero ice-skating!)
          const decel = PHYSICS.GROUND_FRICTION * FIXED_DT;
          if (Math.abs(f.vx) <= decel) f.vx = 0;
          else f.vx -= Math.sign(f.vx) * decel;
          f.state = 'idle';
          f.clip = 'Idle';
        }

        // Drop through soft platform on Down tap
        if (f.onPlatformId && (pressed & INPUT_BITS.DOWN) && !(input & (INPUT_BITS.ATTACK | INPUT_BITS.SPECIAL))) {
          f.dropThroughFrames = 12;
          f.grounded = false;
          f.onPlatformId = null;
          f.y -= 0.08;
          f.vy = -3.4;
          f.state = 'air';
          f.stateFrame = 0;
          f.clip = 'Fall';
        }
      } else {
        // Airborne drift & fast-fall
        if (f.coyoteFrames > 0) f.coyoteFrames -= 1;

        if (wishX !== 0) {
          const targetVx = wishX * def.airSpeed * (isHelpless ? 0.72 : 1.0);
          f.vx += (targetVx - f.vx) * Math.min(1, def.airAccel * FIXED_DT);
        } else {
          f.vx *= Math.max(0, 1 - PHYSICS.AIR_DRAG * FIXED_DT);
        }

        // Fast-fall initiation on descending arc
        if (f.vy <= 0.6 && (pressed & INPUT_BITS.DOWN)) {
          f.fastFalling = true;
          f.vy = Math.min(f.vy, def.fastFallSpeed || PHYSICS.FAST_FALL_SPEED);
        }

        if (f.clip !== 'DoubleJump' || f.vy < -1.5) {
          f.clip = f.vy > 0.8 ? 'Jump' : 'Fall';
        }
      }

      // Action transitions (respecting landing lag & helpless state)
      if (!isHelpless && f.landingLagFrames === 0) {
        if (f.grounded && (input & INPUT_BITS.SHIELD)) {
          f.state = 'shield';
          f.stateFrame = 0;
          f.clip = 'Shield';
          if (pressed & INPUT_BITS.SHIELD) {
            f.parryWindowFrames = PHYSICS.PARRY_WINDOW_FRAMES;
          }
        } else if (!f.grounded && (pressed & INPUT_BITS.SHIELD)) {
          // Directional Air Dodge!
          f.state = 'air_dodge';
          f.stateFrame = 0;
          f.clip = 'Shield';
          f.invulnFrames = Math.max(f.invulnFrames, PHYSICS.AIR_DODGE_INVULN_FRAMES);
          let dx = (input & INPUT_BITS.RIGHT ? 1 : 0) - (input & INPUT_BITS.LEFT ? 1 : 0);
          let dy = (input & INPUT_BITS.UP ? 1 : 0) - (input & INPUT_BITS.DOWN ? 1 : 0);
          const len = Math.hypot(dx, dy);
          if (len > 0) {
            f.vx = (dx / len) * PHYSICS.AIR_DODGE_SPEED;
            f.vy = (dy / len) * PHYSICS.AIR_DODGE_SPEED;
          } else {
            f.vx *= 0.4;
            f.vy = Math.max(f.vy * 0.4, 0.6);
          }
        } else if (f.bufferedAction) {
          const { action, bits } = consumeBuffer(f);
          if (action === 'jump') {
            if (f.grounded || f.coyoteFrames > 0) {
              f.state = 'jumpsquat';
              f.stateFrame = 0;
              f.jumpsquatHeld = Boolean(input & INPUT_BITS.JUMP);
              f.clip = 'Jump';
            } else if (f.airJumpsLeft > 0) {
              f.airJumpsLeft -= 1;
              f.vy = def.doubleJumpVel;
              f.fastFalling = false;
              const jx = (input & INPUT_BITS.RIGHT ? 1 : 0) - (input & INPUT_BITS.LEFT ? 1 : 0);
              if (jx !== 0) {
                f.facing = jx;
                f.vx = jx * def.airSpeed * 0.88;
              }
              f.state = 'air';
              f.stateFrame = 0;
              f.clip = 'DoubleJump';
              emit({
                type: 'double_jump',
                slot: f.slot,
                fighterId: f.fighterId,
                airJumpsLeft: f.airJumpsLeft,
                pos: { x: f.x, y: f.y, z: 0 },
                vfxHex: def.vfxPrimaryHex,
              });
            }
          } else if (action === 'ultimate' && (f.ultimateMeter || 0) >= 100 && def.moves.ultimate) {
            f.ultimateMeter = 0;
            f.invulnFrames = Math.max(f.invulnFrames, 32);
            state.hitstopFrames = Math.max(state.hitstopFrames, 6);
            if (bits & INPUT_BITS.RIGHT) f.facing = 1;
            else if (bits & INPUT_BITS.LEFT) f.facing = -1;
            emit({
              type: 'ultimate_start',
              slot: f.slot,
              fighterId: f.fighterId,
              name: def.ultimateName || def.moves.ultimate.name,
              pos: { x: f.x, y: f.y + 1.15, z: 0 },
              vfxHex: def.moves.ultimate.vfxHex || def.vfxPrimaryHex,
            });
            startMove(state, f, 'ultimate', emit);
          } else if (action === 'grab' && f.grounded) {
            f.state = 'grab';
            f.stateFrame = 0;
            f.clip = 'Attack_Jab';
          } else if (action === 'special' || action === 'smash' || action === 'attack') {
            const moveKey = selectMoveKey(f, action, bits);
            startMove(state, f, moveKey, emit);
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // Gravity & Position Integration
    // -----------------------------------------------------------------------
    const totalVx = f.vx + f.kbVx;
    let totalVy = f.vy + f.kbVy;

    if (!f.grounded && f.state !== 'air_dodge') {
      const gravMult = totalVy < 0 ? PHYSICS.FALL_GRAVITY_MULT : 1.0;
      const g = PHYSICS.GRAVITY * gravMult * FIXED_DT;
      if (f.state === 'hitstun') {
        // Stronger upward pull prevents premature top-ceiling KOs while preserving crisp meteor spikes
        f.kbVy += g * (f.kbVy > 0 ? 1.18 : 0.92);
      } else {
        f.vy += g;
        const maxFall = f.fastFalling
          ? (def.fastFallSpeed || PHYSICS.FAST_FALL_SPEED)
          : (def.fallSpeed || -14.0);
        if (f.vy < maxFall && !(f.state === 'attack' && f.moveKey === 'specialD')) {
          f.vy = maxFall;
        }
      }
      totalVy = f.vy + f.kbVy;
    }

    f.x += totalVx * FIXED_DT;
    f.y += totalVy * FIXED_DT;

    // -----------------------------------------------------------------------
    // Stage Deck, Side Walls, One-Way Platforms & Bouncy Pads Collision
    // -----------------------------------------------------------------------
    const wasGrounded = f.grounded;
    let landedNow = false;

    // 1. Main solid deck top landing
    const overMainDeck = f.x >= deck.minX - def.radius * 0.35 && f.x <= deck.maxX + def.radius * 0.35;
    if (overMainDeck && f.prevY >= deck.topY - 0.2 && f.y <= deck.topY && totalVy <= 0) {
      f.y = deck.topY;
      f.vy = 0;
      f.kbVy = 0;
      f.grounded = true;
      f.onPlatformId = null;
      f.fastFalling = false;
      f.airJumpsLeft = def.maxAirJumps;
      if (!wasGrounded) landedNow = true;
    } else if (f.grounded && !f.onPlatformId && !overMainDeck) {
      // Walked off edge of main deck -> enter air with 6f coyote time!
      f.grounded = false;
      if (f.state === 'idle' || f.state === 'run' || f.state === 'crouch' || f.state === 'shield') {
        f.state = 'air';
        f.stateFrame = 0;
      }
    }

    // 2. Main deck side wall & underside collision (prevent clipping inside stage)
    if (!f.grounded && f.y + def.height > deck.bottomY && f.y < deck.topY - 0.12) {
      if (f.x + def.radius > deck.minX && f.prevX + def.radius <= deck.minX + 0.25 && f.x < 0) {
        f.x = deck.minX - def.radius;
        if (f.vx > 0) f.vx = 0;
        if (f.kbVx > 0) f.kbVx = -f.kbVx * 0.45;
      } else if (f.x - def.radius < deck.maxX && f.prevX - def.radius >= deck.maxX - 0.25 && f.x > 0) {
        f.x = deck.maxX + def.radius;
        if (f.vx < 0) f.vx = 0;
        if (f.kbVx < 0) f.kbVx = -f.kbVx * 0.45;
      }
    }
    if (!f.grounded && f.x > deck.minX && f.x < deck.maxX && f.prevY + def.height <= deck.bottomY + 0.15 && f.y + def.height > deck.bottomY && totalVy > 0) {
      f.y = deck.bottomY - def.height;
      f.vy = -Math.abs(f.vy) * 0.35;
      f.kbVy = -Math.abs(f.kbVy) * 0.4;
    }

    // 3. Soft One-Way Platforms & Cottontail Orchard Bouncy Pads
    if (!f.grounded && f.dropThroughFrames === 0 && totalVy <= 0) {
      const holdingDownThrough = Boolean(input & INPUT_BITS.DOWN) && f.state !== 'hitstun';
      for (const plat of stage.platforms) {
        const withinPlatX = f.x >= plat.minX - def.radius * 0.2 && f.x <= plat.maxX + def.radius * 0.2;
        if (withinPlatX && f.prevY >= plat.y - 0.18 && f.y <= plat.y) {
          if (plat.bouncy && !holdingDownThrough && f.state !== 'hitstun') {
            // Bouncy clover platform launches fighter skyward!
            f.y = plat.y + 0.05;
            f.vy = Math.max(def.fullHopVel * 1.18, 15.8);
            f.kbVy = 0;
            f.grounded = false;
            f.onPlatformId = null;
            f.fastFalling = false;
            f.airJumpsLeft = def.maxAirJumps;
            if (f.state === 'helpless') f.state = 'air';
            f.clip = 'Jump';
            emit({
              type: 'platform_bounce',
              slot: f.slot,
              fighterId: f.fighterId,
              platformId: plat.id,
              pos: { x: f.x, y: plat.y, z: 0 },
              vfxHex: '#34D399',
            });
            break;
          } else if (!holdingDownThrough) {
            f.y = plat.y;
            f.vy = 0;
            f.kbVy = 0;
            f.grounded = true;
            f.onPlatformId = plat.id;
            f.fastFalling = false;
            f.airJumpsLeft = def.maxAirJumps;
            if (!wasGrounded) landedNow = true;
            break;
          }
        }
      }
    } else if (f.grounded && f.onPlatformId) {
      const plat = stage.platforms.find((p) => p.id === f.onPlatformId);
      if (!plat || f.x < plat.minX - def.radius * 0.2 || f.x > plat.maxX + def.radius * 0.2) {
        f.grounded = false;
        f.onPlatformId = null;
        if (f.state === 'idle' || f.state === 'run' || f.state === 'crouch' || f.state === 'shield') {
          f.state = 'air';
          f.stateFrame = 0;
        }
      }
    }

    // Handle Landing Transitions & Aerial Landing Cancel
    if (landedNow) {
      if (f.state === 'helpless' || f.state === 'air_dodge') {
        f.state = 'idle';
        f.stateFrame = 0;
        f.landingLagFrames = 6;
      } else if (f.state === 'attack' && (f.moveKey === 'fair' || f.moveKey === 'uair' || f.moveKey === 'dair')) {
        f.moveKey = null;
        f.moveFrame = 0;
        f.state = 'idle';
        f.stateFrame = 0;
        f.landingLagFrames = 5;
      } else if (f.state === 'air') {
        f.state = 'idle';
        f.stateFrame = 0;
      }
      emit({
        type: 'land',
        slot: f.slot,
        fighterId: f.fighterId,
        pos: { x: f.x, y: f.y, z: 0 },
        vfxHex: def.vfxSecondaryHex,
      });
    }

    // 4. Ledge Snap Check
    const snapSide = canLedgeSnap(state, f, stage, input);
    if (snapSide !== 0) {
      f.state = 'ledge';
      f.stateFrame = 0;
      f.moveKey = null;
      f.ledgeSide = snapSide;
      f.facing = -snapSide;
      f.x = snapSide < 0 ? deck.minX - 0.35 : deck.maxX + 0.35;
      f.y = deck.topY - 0.92;
      f.vx = 0;
      f.vy = 0;
      f.kbVx = 0;
      f.kbVy = 0;
      f.airJumpsLeft = def.maxAirJumps;
      f.invulnFrames = Math.max(f.invulnFrames, PHYSICS.LEDGE_INVULN_FRAMES);
      f.clip = 'Idle';
      emit({
        type: 'ledge_grab',
        slot: f.slot,
        fighterId: f.fighterId,
        side: snapSide,
        pos: { x: snapSide < 0 ? deck.minX : deck.maxX, y: deck.topY, z: 0 },
        vfxHex: def.vfxSecondaryHex,
      });
    }

    // -----------------------------------------------------------------------
    // Blast Zone KO Detection (Left, Right, Bottom, and Launched Top!)
    // -----------------------------------------------------------------------
    let blastSide = null;
    if (f.x < bz.minX) blastSide = 'left';
    else if (f.x > bz.maxX) blastSide = 'right';
    else if (f.y < bz.minY) blastSide = 'bottom';
    else if (f.y > bz.maxY && (f.state === 'hitstun' || f.kbVy > 4.0)) blastSide = 'top';

    if (blastSide) {
      const koPos = { x: f.x, y: f.y, z: 0 };
      f.stocks = Math.max(0, f.stocks - 1);
      f.falls += 1;
      state.koCount += 1;

      let killerSlot = -1;
      if (f.lastHitTimer > 0 && f.lastHitBy >= 0 && f.lastHitBy !== f.slot) {
        killerSlot = f.lastHitBy;
        const killer = getFighterBySlot(state, killerSlot);
        if (killer) killer.kos += 1;
      }

      emit({
        type: 'ko',
        victimSlot: f.slot,
        attackerSlot: killerSlot,
        fighterId: f.fighterId,
        stocksLeft: f.stocks,
        blastSide,
        pos: koPos,
        vfxHex: def.vfxPrimaryHex,
      });

      if (f.stocks <= 0) {
        f.eliminated = true;
        f.state = 'eliminated';
        f.vx = 0;
        f.vy = 0;
        f.kbVx = 0;
        f.kbVy = 0;
      } else {
        // Respawn smoothly above stage center with invulnerability
        const respawnOffsetX = (nextRand(state).value - 0.5) * 4.4;
        f.x = respawnOffsetX;
        f.y = deck.topY + 4.8;
        f.prevX = f.x;
        f.prevY = f.y;
        f.vx = 0;
        f.vy = 0;
        f.kbVx = 0;
        f.kbVy = 0;
        f.percent = 0;
        f.grounded = false;
        f.onPlatformId = null;
        f.state = 'respawn';
        f.stateFrame = 0;
        f.respawnTimer = 38;
        f.invulnFrames = PHYSICS.RESPAWN_INVULN_FRAMES;
        f.airJumpsLeft = def.maxAirJumps;
        f.hitstunFrames = 0;
        f.tumble = false;
        f.moveKey = null;
        f.shieldHp = PHYSICS.SHIELD_MAX;
        f.lastHitBy = -1;
        f.lastHitTimer = 0;
        f.clip = 'Idle';
      }
    }

    f.prevInputBits = input;
  }

  // Fighter-to-fighter gentle horizontal body pushbox separation (prevents exact stacking!)
  for (let i = 0; i < state.fighters.length; i++) {
    const a = state.fighters[i];
    if (a.eliminated || a.state === 'respawn' || a.state === 'grabbed' || a.state === 'ledge') continue;
    for (let j = i + 1; j < state.fighters.length; j++) {
      const b = state.fighters[j];
      if (b.eliminated || b.state === 'respawn' || b.state === 'grabbed' || b.state === 'ledge') continue;
      if (Math.abs(a.y - b.y) > 1.35) continue;
      const minDist = (FIGHTERS[a.fighterId].radius + FIGHTERS[b.fighterId].radius) * 0.72;
      const dx = b.x - a.x;
      const absDx = Math.abs(dx);
      if (absDx < minDist) {
        const dir = absDx > 1e-4 ? Math.sign(dx) : (a.slot < b.slot ? 1 : -1);
        const push = (minDist - absDx) * 0.22;
        a.x -= dir * push;
        b.x += dir * push;
      }
    }
  }

  // Step all 5 bespoke 3D projectiles
  stepProjectiles(state, stage, inputsBySlot, emit);

  // Step stage hazard (Sleigh Express, Rainbow Surge, Giant Bouncy Egg, Rose Thermal)
  stepStageHazard(state, stage, inputsBySlot, emit);

  // Check Match Victory Condition
  const livingTeams = new Set();
  let lastAlive = null;
  for (const f of state.fighters) {
    if (!f.eliminated) {
      livingTeams.add(f.team);
      lastAlive = f;
    }
  }
  if (livingTeams.size <= 1 && state.fighters.length >= 2) {
    state.phase = 'victory';
    state.phaseTimer = 0;
    state.winnerSlot = lastAlive ? lastAlive.slot : -1;
    if (lastAlive) lastAlive.clip = 'Victory';
    emit({
      type: 'victory',
      winnerSlot: state.winnerSlot,
      fighterId: lastAlive ? lastAlive.fighterId : null,
      pos: lastAlive ? { x: lastAlive.x, y: lastAlive.y + 1.0, z: 0 } : { x: 0, y: 1, z: 0 },
    });
  }

  return state;
}

// ---------------------------------------------------------------------------
// 4. Smart Competitive Deterministic AI Bot Controller
// ---------------------------------------------------------------------------

function botNoise01(state, slot, salt) {
  let h = (state.frame * 374761393 + (state.rngState | 0) * 668265263 + slot * 1442695041 + salt * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Pure, deterministic competitive Smash AI controller.
 * Recovers cleanly offstage, uses survival DI, shields/parries/grabs, mixes projectiles
 * and kill-confirm smashes/aerials across all directions without stalling or suiciding.
 */
export function computeBotInput(state, slotIdx) {
  const f = getFighterBySlot(state, slotIdx);
  if (!f || f.eliminated || state.phase !== 'playing') return 0;

  const stage = STAGES[state.stageId] || STAGES.north_pole;
  const deck = stage.mainDeck;
  let bits = 0;

  const prevJump = Boolean(f.prevInputBits & INPUT_BITS.JUMP);
  const prevAtk = Boolean(f.prevInputBits & INPUT_BITS.ATTACK);
  const prevSpec = Boolean(f.prevInputBits & INPUT_BITS.SPECIAL);
  const prevSmash = Boolean(f.prevInputBits & INPUT_BITS.SMASH);
  const prevGrab = Boolean(f.prevInputBits & INPUT_BITS.GRAB);
  const prevUlt = Boolean(f.prevInputBits & INPUT_BITS.ULTIMATE);

  // 1. Survival DI while in hitstun (bend inward toward stage center!)
  if (f.state === 'hitstun') {
    bits |= f.x > 0 ? INPUT_BITS.LEFT : INPUT_BITS.RIGHT;
    if (Math.abs(f.kbVx) > Math.abs(f.kbVy) && f.kbVy < 4.0) bits |= INPUT_BITS.UP;
    return bits;
  }

  // 2. Respawn drop-in promptly
  if (f.state === 'respawn') {
    if (f.stateFrame > 16) bits |= INPUT_BITS.DOWN;
    return bits;
  }

  // 3. Ledge Getup (never camp or stall on ledge!)
  if (f.state === 'ledge') {
    if (f.stateFrame >= 8) {
      const r = botNoise01(state, slotIdx, 11);
      if (r < 0.42 && !prevJump) bits |= INPUT_BITS.JUMP;
      else if (r < 0.72 && !prevAtk) bits |= INPUT_BITS.ATTACK;
      else bits |= f.ledgeSide < 0 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT;
    }
    return bits;
  }

  // 4. Active Grab -> immediately throw in varied direction (up/forward/back)
  if (f.state === 'grab' && f.grabTargetSlot >= 0 && f.stateFrame >= 7) {
    const r = botNoise01(state, slotIdx, 19);
    if (r < 0.38) bits |= INPUT_BITS.UP;
    else if (r < 0.7) bits |= f.x >= 0 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT;
    else bits |= f.x >= 0 ? INPUT_BITS.LEFT : INPUT_BITS.RIGHT;
    if (!prevAtk) bits |= INPUT_BITS.ATTACK;
    return bits;
  }

  // 5. Top-Priority Offstage Recovery (prevents repeated edge suicides!)
  const offstageLeft = f.x < deck.minX + 0.15;
  const offstageRight = f.x > deck.maxX - 0.15;
  const belowDeck = f.y < deck.topY - 0.25;

  if (offstageLeft || offstageRight || belowDeck) {
    bits |= f.x < 0 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT;
    if (!f.grounded && f.vy < 1.2) {
      if (f.airJumpsLeft > 0 && !prevJump) {
        bits |= INPUT_BITS.JUMP;
      } else if (f.y < deck.topY + 0.5 && f.state !== 'helpless' && !prevSpec) {
        bits |= INPUT_BITS.UP | INPUT_BITS.SPECIAL;
      }
    }
    return bits;
  }

  // 6. Find nearest active opponent (with subtle slot/phase target rotation so 4P FFA fights across entire arena!)
  let target = null;
  let bestScore = Infinity;
  const phaseShift = ((state.frame >> 7) + slotIdx) % 4;
  for (const o of state.fighters) {
    if (!isHostile(f, o) || o.eliminated || o.state === 'respawn') continue;
    const d = Math.hypot(o.x - f.x, o.y - f.y);
    // Favor weakened high-% opponents slightly for decisive stock KOs & balanced arena spread
    const score = d - Math.min(2.8, o.percent * 0.025) + (o.slot === phaseShift ? -0.9 : 0);
    if (score < bestScore) {
      bestScore = score;
      target = o;
    }
  }
  if (!target) return 0;

  const dx = target.x - f.x;
  const dy = target.y - f.y;
  const absDx = Math.abs(dx);
  const towardBit = dx >= 0 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT;

  const rollA = botNoise01(state, slotIdx, 31);
  const rollB = botNoise01(state, slotIdx, 73);
  const rhythm = (state.frame + slotIdx * 7) % 16;

  // Release Smash charge crisply after brief dramatic charge (6-12f)
  if (f.state === 'attack' && f.chargeFrames > 0) {
    if (f.chargeFrames < 8 && absDx < 2.4) {
      return INPUT_BITS.SMASH;
    }
    return 0;
  }

  // 7. Defensive Shield / Parry reaction against close incoming swings
  const targetThreatening =
    target.state === 'attack' &&
    absDx < 2.35 &&
    Math.abs(dy) < 1.5 &&
    ((target.facing > 0 && dx < 0) || (target.facing < 0 && dx > 0));

  if (f.grounded && targetThreatening && f.shieldHp > 35 && rollA < 0.24) {
    return INPUT_BITS.SHIELD;
  }

  // Also occasionally shield/air-dodge incoming projectiles
  for (const p of state.projectiles) {
    if (p.ownerSlot === f.slot || p.team === f.team) continue;
    const pdx = p.x - f.x;
    const pdy = p.y - (f.y + 0.9);
    const approaching = pdx * p.vx < 0;
    if (approaching && Math.abs(pdx) < 2.2 && Math.abs(pdy) < 1.2) {
      if (f.fighterId === 'cupid' && !prevSpec && rollB < 0.55) {
        return INPUT_BITS.DOWN | INPUT_BITS.SPECIAL; // Reflector!
      }
      if (f.grounded && f.shieldHp > 30 && rollB < 0.35) {
        return INPUT_BITS.SHIELD;
      }
      if (!prevJump) {
        return towardBit | INPUT_BITS.JUMP;
      }
    }
  }

  // 8. Holiday Ultimate unleash when meter hits 100% and opponent is in sight!
  if ((f.ultimateMeter || 0) >= 100 && absDx < 6.8 && Math.abs(dy) < 3.2 && !prevUlt) {
    return towardBit | INPUT_BITS.ULTIMATE;
  }

  // 8B. Close-Range Combat & Balanced 4-Way Kill Confirms (Side, Top, and Meteor Bottom!)
  if (absDx < 2.25 && Math.abs(dy) < 2.2) {
    // Punish shielding opponent with Grab!
    if (f.grounded && target.state === 'shield' && absDx < 1.5 && !prevGrab) {
      return towardBit | INPUT_BITS.GRAB;
    }

    // Target above -> Up-Smash / Up-Air / Up-Tilt (creates thrilling Top blast-zone Star KOs!)
    if (dy > 0.55) {
      if (f.grounded) {
        if (target.percent >= 48 && !prevSmash && rollA < 0.65) {
          return INPUT_BITS.UP | INPUT_BITS.SMASH;
        }
        if (!prevAtk && rollA < 0.78) {
          return INPUT_BITS.UP | INPUT_BITS.ATTACK;
        }
        if (!prevJump && rollB < 0.52) {
          return towardBit | INPUT_BITS.JUMP;
        }
      } else if (!prevAtk) {
        return towardBit | INPUT_BITS.UP | INPUT_BITS.ATTACK;
      }
    }

    // Target below while we are airborne -> Meteor Spike Dair or Pot Anvil!
    if (!f.grounded && dy < -0.45) {
      if (f.fighterId === 'leprechaun' && !prevSpec && rollA < 0.42) {
        return INPUT_BITS.DOWN | INPUT_BITS.SPECIAL;
      }
      if (!prevAtk) {
        return INPUT_BITS.DOWN | INPUT_BITS.ATTACK;
      }
    }

    // High-percent kill confirm Smashes & Aerials (balanced Left/Right/Top/Meteor kills!)
    if (target.percent >= 52) {
      if (f.grounded && !prevSmash && rollA < 0.58) {
        if (rollB < 0.52) return towardBit | INPUT_BITS.SMASH;      // Fsmash -> Left/Right KO
        if (rollB < 0.78) return INPUT_BITS.UP | INPUT_BITS.SMASH;  // Usmash -> Top Star KO
        return INPUT_BITS.DOWN | INPUT_BITS.SMASH;                  // Dsmash -> Side shockwave KO
      }
      if (!f.grounded && !prevAtk && rollA < 0.68) {
        if (rollB < 0.45) return towardBit | INPUT_BITS.ATTACK;                 // Fair -> Side KO
        if (rollB < 0.74) return towardBit | INPUT_BITS.DOWN | INPUT_BITS.ATTACK; // Dair -> Bottom Meteor!
        return towardBit | INPUT_BITS.UP | INPUT_BITS.ATTACK;                   // Uair -> Top KO
      }
      if (!prevSpec && rollA >= 0.58 && rollA < 0.76) {
        return (rollB < 0.65 ? towardBit : INPUT_BITS.DOWN) | INPUT_BITS.SPECIAL;
      }
    }

    // Neutral close-range mixups (Jab, Tilts, Aerials, Grab, Down-Special)
    if (rhythm % 3 === 0) {
      if (!f.grounded) {
        if (!prevAtk) {
          const airDir = rollB < 0.34 ? INPUT_BITS.DOWN : rollB < 0.64 ? INPUT_BITS.UP : 0;
          return towardBit | airDir | INPUT_BITS.ATTACK;
        }
      } else {
        if (rollA < 0.14 && !prevGrab && absDx < 1.45) {
          return towardBit | INPUT_BITS.GRAB;
        } else if (rollA < 0.30 && !prevAtk) {
          return INPUT_BITS.ATTACK; // Jab
        } else if (rollA < 0.48 && !prevAtk) {
          return towardBit | INPUT_BITS.ATTACK; // Ftilt
        } else if (rollA < 0.66 && !prevAtk) {
          return INPUT_BITS.UP | INPUT_BITS.ATTACK; // Utilt
        } else if (rollA < 0.78 && !prevAtk) {
          return INPUT_BITS.DOWN | INPUT_BITS.ATTACK; // Dtilt
        } else if (rollA < 0.89 && !prevSpec) {
          return INPUT_BITS.DOWN | INPUT_BITS.SPECIAL; // Down-B slam/pop/anvil/reflector
        } else if (!prevJump) {
          return towardBit | INPUT_BITS.JUMP; // Short-hop aerial approach!
        }
      }
    }

    // Face opponent while spacing
    return towardBit;
  }

  // 9. Mid & Long Range Pursuit, Platform Traversal & Signature Projectiles
  bits |= towardBit;

  // Don't carelessly run off the stage edge while chasing unless jumping back!
  const nearLeftEdge = f.x < deck.minX + 0.9 && (bits & INPUT_BITS.LEFT);
  const nearRightEdge = f.x > deck.maxX - 0.9 && (bits & INPUT_BITS.RIGHT);
  if ((nearLeftEdge || nearRightEdge) && f.grounded && target.x >= deck.minX && target.x <= deck.maxX) {
    bits &= ~(INPUT_BITS.LEFT | INPUT_BITS.RIGHT);
    bits |= f.x < 0 ? INPUT_BITS.RIGHT : INPUT_BITS.LEFT;
  }

  // Projectile & Side-B Dash Engagement at mid-range
  if (absDx >= 3.2 && absDx <= 9.5 && Math.abs(dy) < 2.4 && rhythm === 0) {
    if (rollA < 0.52 && !prevSpec) {
      return INPUT_BITS.SPECIAL; // Signature Neutral-B Projectile!
    } else if (rollA < 0.82 && !prevSpec) {
      return towardBit | INPUT_BITS.SPECIAL; // Signature Side-B Dash!
    }
  }

  // Jump up toward elevated opponent or onto platforms
  if (dy > 1.35 && !prevJump && (f.grounded || (f.airJumpsLeft > 0 && f.vy < 0.5)) && rhythm % 5 === 0) {
    bits |= INPUT_BITS.JUMP;
  } else if (f.grounded && f.onPlatformId && dy < -1.1 && rhythm % 7 === 0) {
    // Drop through platform to pursue target below
    bits = INPUT_BITS.DOWN;
  } else if (f.grounded && absDx > 2.2 && absDx < 4.5 && !prevJump && rollB < 0.08) {
    // Dynamic hop approach
    bits |= INPUT_BITS.JUMP;
  } else if (!f.grounded && f.vy < -1.0 && dy < -0.5 && f.y > deck.topY + 1.5 && rollB < 0.25) {
    // Fast-fall back to deck
    bits |= INPUT_BITS.DOWN;
  }

  return bits;
}

// ---------------------------------------------------------------------------
// 5. Headless Bot Playtest Runner (Contract for `run_bot_playtest.mjs` & Tests)
// ---------------------------------------------------------------------------

const AUDIO_EVENT_TYPES = new Set([
  'move_start',
  'move_swing',
  'hit',
  'parry',
  'shield_hit',
  'jump',
  'double_jump',
  'land',
  'ledge_grab',
  'platform_bounce',
  'projectile_spawn',
  'projectile_hit',
  'hazard_hit',
  'ultimate_start',
  'ko',
  'kill_zoom',
  'victory',
]);

/**
 * Runs a full deterministic headless bot match episode for automated stress testing & QA gates.
 */
export function runHeadlessEpisode({
  seed = 7919,
  maxTicks = 1800,
  stageId = 'north_pole',
  fighterIds = ['santa', 'bunny', 'leprechaun', 'cupid'],
  stocks = 3,
  hazardsOn = true,
} = {}) {
  const fightersConfig = fighterIds.map((fighterId, slot) => ({
    slot,
    fighterId,
    isBot: true,
    name: FIGHTERS[fighterId]?.name || fighterId,
    team: slot,
  }));

  const state = createMatchState({
    stageId,
    fightersConfig,
    stocks,
    hazardsOn,
    seed,
  });

  const clipsSet = new Set();
  const koPositions = [];
  let deathPos = null;
  let whiffVfxCount = 0;
  let hitImpactCount = 0;
  let audioEventsCount = 0;
  let nanDetected = false;
  let stalled = false;
  let totalTicks = 0;
  let victoryTailTicks = 0;

  // Stall detector: track collective displacement over rolling 180-tick window
  let stallTicks = 0;
  let prevAnchor = state.fighters.map((f) => ({ x: f.x, y: f.y }));

  const events = [];

  for (let tick = 0; tick < maxTicks; tick++) {
    events.length = 0;
    const inputsBySlot = {};
    for (let i = 0; i < state.fighters.length; i++) {
      const f = state.fighters[i];
      inputsBySlot[f.slot] = computeBotInput(state, f.slot);
    }

    stepSimulation(state, inputsBySlot, events);
    totalTicks = tick + 1;

    // Inspect events for VFX / Audio / KO telemetry
    for (let i = 0; i < events.length; i++) {
      const evt = events[i];
      if (evt.clip) clipsSet.add(evt.clip);
      if (evt.type === 'move_swing') whiffVfxCount += 1;
      if (
        evt.type === 'hit' ||
        evt.type === 'parry' ||
        evt.type === 'shield_hit' ||
        evt.type === 'projectile_hit' ||
        evt.type === 'hazard_hit'
      ) {
        hitImpactCount += 1;
      }
      if (AUDIO_EVENT_TYPES.has(evt.type)) audioEventsCount += 1;
      if (evt.type === 'ko' && evt.pos) {
        const koCoord = { x: +evt.pos.x.toFixed(2), y: +evt.pos.y.toFixed(2), z: 0 };
        koPositions.push(koCoord);
        if (!deathPos || evt.victimSlot === 0) {
          deathPos = koCoord;
        }
      }
    }

    // Collect active fighter clips & NaN check
    let activeMotion = 0;
    for (let i = 0; i < state.fighters.length; i++) {
      const f = state.fighters[i];
      if (f.clip) clipsSet.add(f.clip);
      if (
        !Number.isFinite(f.x) ||
        !Number.isFinite(f.y) ||
        !Number.isFinite(f.vx) ||
        !Number.isFinite(f.vy) ||
        !Number.isFinite(f.kbVx) ||
        !Number.isFinite(f.kbVy) ||
        !Number.isFinite(f.percent)
      ) {
        nanDetected = true;
      }
      if (!f.eliminated) {
        activeMotion += Math.hypot(f.x - prevAnchor[i].x, f.y - prevAnchor[i].y);
      }
    }
    for (let i = 0; i < state.projectiles.length; i++) {
      const p = state.projectiles[i];
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.vx) || !Number.isFinite(p.vy)) {
        nanDetected = true;
      }
    }

    if (tick % 30 === 29) {
      if (state.phase === 'playing' && activeMotion < 0.08) {
        stallTicks += 30;
        if (stallTicks >= 180) stalled = true;
      } else {
        stallTicks = 0;
      }
      prevAnchor = state.fighters.map((f) => ({ x: f.x, y: f.y }));
    }

    if (nanDetected) break;

    if (state.phase === 'victory') {
      victoryTailTicks += 1;
      if (victoryTailTicks >= 4) break;
    }
  }

  return {
    survived: !nanDetected && !stalled && !state.fighters[0].eliminated,
    nanDetected,
    stalled,
    deathPos,
    koPositions,
    winnerSlot: state.winnerSlot,
    clipsPlayed: Array.from(clipsSet),
    whiffVfxCount,
    hitImpactCount,
    audioEventsCount,
    totalTicks,
  };
}
