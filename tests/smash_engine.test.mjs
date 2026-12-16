import test from 'node:test';
import assert from 'node:assert/strict';

import {
  INPUT_BITS,
  PHYSICS,
  FIGHTERS,
  STAGES,
  STAGE_IDS,
} from '../src/core/contracts.js';

import {
  createRng,
  nextRand,
  computeSmashKnockback,
  computeHitstunFrames,
  computeHitlagFrames,
  applyDirectionalInfluence,
  computeSdiOffset,
  cloneSimState,
  computeStateChecksum,
} from '../src/math/smash_physics.js';

import {
  createMatchState,
  stepSimulation,
  computeBotInput,
  runHeadlessEpisode,
} from '../src/gameplay/simulation.js';

import { RollbackSession } from '../src/net/rollback_netcode.js';
import { HolidayAudioStudio } from '../src/core/holiday_audio.js';
import { createSignalingServer } from '../server/signaling-server.mjs';

// ---------------------------------------------------------------------------
// 1. Authentic Smash % Knockback Scaling
// ---------------------------------------------------------------------------
test('Authentic Smash % knockback scales with percent, weight, charge, and crouch cancel', () => {
  const santa = FIGHTERS.santa;
  const cupid = FIGHTERS.cupid;
  const fsmash = santa.moves.fsmash;

  const kb0 = computeSmashKnockback({
    victimPct: 0,
    damage: fsmash.damage,
    weight: cupid.weight,
    bkb: fsmash.bkb,
    kbg: fsmash.kbg,
  });
  const kb50 = computeSmashKnockback({
    victimPct: 50,
    damage: fsmash.damage,
    weight: cupid.weight,
    bkb: fsmash.bkb,
    kbg: fsmash.kbg,
  });
  const kb100 = computeSmashKnockback({
    victimPct: 100,
    damage: fsmash.damage,
    weight: cupid.weight,
    bkb: fsmash.bkb,
    kbg: fsmash.kbg,
  });

  assert.ok(kb0 > fsmash.bkb, 'KB at 0% should exceed base knockback');
  assert.ok(kb50 > kb0, 'Higher % must produce strictly larger knockback');
  assert.ok(kb100 > kb50, '100% must produce strictly larger knockback than 50%');
  assert.ok(kb100 >= PHYSICS.KILL_ZOOM_SPEED_THRESHOLD, 'High-% heavy Fsmash on lightweight Cupid should cross Kill-Zoom threshold');

  // Weight class check: Heavy Santa (122) flies strictly less than Featherweight Cupid (78)
  const kbOnSanta = computeSmashKnockback({
    victimPct: 80,
    damage: fsmash.damage,
    weight: santa.weight,
    bkb: fsmash.bkb,
    kbg: fsmash.kbg,
  });
  const kbOnCupid = computeSmashKnockback({
    victimPct: 80,
    damage: fsmash.damage,
    weight: cupid.weight,
    bkb: fsmash.bkb,
    kbg: fsmash.kbg,
  });
  assert.ok(kbOnSanta < kbOnCupid, `Heavy Santa (${kbOnSanta.toFixed(2)}) must fly less than Cupid (${kbOnCupid.toFixed(2)})`);

  // Charge multiplier increases KB
  const kbCharged = computeSmashKnockback({
    victimPct: 60,
    damage: fsmash.damage,
    weight: santa.weight,
    bkb: fsmash.bkb,
    kbg: fsmash.kbg,
    chargeMult: 1.35,
  });
  const kbUncharged = computeSmashKnockback({
    victimPct: 60,
    damage: fsmash.damage,
    weight: santa.weight,
    bkb: fsmash.bkb,
    kbg: fsmash.kbg,
    chargeMult: 1.0,
  });
  assert.ok(kbCharged > kbUncharged, 'Charged smash must deal greater knockback');

  // Crouch cancel reduces KB cleanly
  const kbCrouch = computeSmashKnockback({
    victimPct: 60,
    damage: fsmash.damage,
    weight: santa.weight,
    bkb: fsmash.bkb,
    kbg: fsmash.kbg,
    crouchCancel: true,
  });
  assert.ok(kbCrouch < kbUncharged, 'Crouch cancel must reduce knockback');
});

// ---------------------------------------------------------------------------
// 2. Hitstun (0.49x), Hitlag Clamping (3-7f), DI (±18°), SDI & Deterministic PRNG
// ---------------------------------------------------------------------------
test('Hitstun (0.49x), hitlag clamping [3..7], DI (±18 deg), SDI, and seeded Mulberry32 PRNG', () => {
  // Deterministic Mulberry32 RNG
  let s1 = createRng(4242);
  let s2 = createRng(4242);
  for (let i = 0; i < 20; i++) {
    const r1 = nextRand(s1);
    const r2 = nextRand(s2);
    assert.equal(r1.value, r2.value);
    assert.equal(r1.nextState, r2.nextState);
    assert.ok(r1.value >= 0 && r1.value < 1);
    s1 = r1.nextState;
    s2 = r2.nextState;
  }

  // Hitstun scaling via PHYSICS.HITSTUN_MULT (0.49)
  const hsLow = computeHitstunFrames(7.5);
  const hsMid = computeHitstunFrames(16.0);
  const hsHigh = computeHitstunFrames(28.0);
  assert.ok(hsLow >= 4 && hsMid > hsLow && hsHigh > hsMid, 'Hitstun frames must scale monotonically with KB');

  // Hitlag clamping to [3, 7] frames
  assert.equal(computeHitlagFrames(1, 1), 3, 'Tiny hitlag must clamp at minimum 3 frames');
  assert.equal(computeHitlagFrames(50, 20), 7, 'Huge hitlag must clamp at maximum 7 frames');
  const midHitlag = computeHitlagFrames(11, 5);
  assert.ok(midHitlag >= 3 && midHitlag <= 7, 'Mid hitlag must remain within [3, 7]');

  // DI trajectory bend up to ±18° (PHYSICS.DI_MAX_ANGLE_RAD)
  const flatAngle = 0; // straight right
  const noDi = applyDirectionalInfluence(flatAngle, 0, 1);
  assert.equal(noDi, flatAngle);

  const upDi = applyDirectionalInfluence(flatAngle, INPUT_BITS.UP, 1);
  const downDi = applyDirectionalInfluence(flatAngle, INPUT_BITS.DOWN, 1);
  assert.ok(Math.abs((upDi - flatAngle) - PHYSICS.DI_MAX_ANGLE_RAD) < 1e-6, 'Perpendicular UP DI should bend +18°');
  assert.ok(Math.abs((downDi - flatAngle) + PHYSICS.DI_MAX_ANGLE_RAD) < 1e-6, 'Perpendicular DOWN DI should bend -18°');

  // SDI step offset
  const sdiNeutral = computeSdiOffset(0);
  assert.deepEqual(sdiNeutral, { dx: 0, dy: 0 });
  const sdiDiag = computeSdiOffset(INPUT_BITS.RIGHT | INPUT_BITS.UP);
  const sdiMag = Math.hypot(sdiDiag.dx, sdiDiag.dy);
  assert.ok(Math.abs(sdiMag - PHYSICS.SDI_STEP_M) < 1e-6, 'SDI vector magnitude must equal PHYSICS.SDI_STEP_M');
});

// ---------------------------------------------------------------------------
// 3. Deterministic 300-Tick Match Replay
// ---------------------------------------------------------------------------
test('Deterministic 300-tick bot match produces identical checksums across independent runs', () => {
  const config = {
    stageId: 'north_pole',
    stocks: 3,
    hazardsOn: true,
    seed: 20261225,
    fightersConfig: [
      { slot: 0, fighterId: 'santa', isBot: true, name: 'St. Nick', team: 0 },
      { slot: 1, fighterId: 'bunny', isBot: true, name: 'Hopper', team: 1 },
      { slot: 2, fighterId: 'leprechaun', isBot: true, name: 'Finnegan', team: 2 },
      { slot: 3, fighterId: 'cupid', isBot: true, name: 'Eros', team: 3 },
    ],
  };

  const simA = createMatchState(config);
  const simB = createMatchState(config);

  for (let t = 0; t < 300; t++) {
    const inA = {};
    const inB = {};
    for (let s = 0; s < 4; s++) {
      inA[s] = computeBotInput(simA, s);
      inB[s] = computeBotInput(simB, s);
    }
    stepSimulation(simA, inA);
    stepSimulation(simB, inB);

    if (t === 99 || t === 199 || t === 299) {
      assert.equal(
        computeStateChecksum(simA),
        computeStateChecksum(simB),
        `Checksums diverged at tick ${t + 1}`
      );
    }
  }

  // Different seed should diverge cleanly
  const simC = createMatchState({ ...config, seed: 999999 });
  for (let t = 0; t < 180; t++) {
    const inC = {};
    for (let s = 0; s < 4; s++) inC[s] = computeBotInput(simC, s);
    stepSimulation(simC, inC);
  }
  assert.notEqual(computeStateChecksum(simA), computeStateChecksum(simC));
});

// ---------------------------------------------------------------------------
// 4. GGPO Rollback Re-Simulation Exactness (5-Frame Late Mispredicted Inputs!)
// ---------------------------------------------------------------------------
test('GGPO RollbackSession recovers bit-for-bit exact checksum with 5-frame delayed remote inputs', () => {
  const matchParams = {
    stageId: 'north_pole',
    stocks: 3,
    hazardsOn: true,
    seed: 55119,
    fightersConfig: [
      { slot: 0, fighterId: 'santa', isBot: false, name: 'P1', team: 0 },
      { slot: 1, fighterId: 'cupid', isBot: false, name: 'P2', team: 1 },
    ],
  };

  const TOTAL_FRAMES = 60;
  const INPUT_DELAY = 1;
  const LATENCY_FRAMES = 5;

  // Authoritative scripted input timeline for both human slots (rich movement, jumps, specials, swings!)
  const p0Timeline = [];
  const p1Timeline = [];
  for (let f = 0; f < TOTAL_FRAMES + 8; f++) {
    let i0 = 0;
    let i1 = 0;
    if (f >= 2 && f <= 16) i0 |= INPUT_BITS.RIGHT;
    if (f === 10) i0 |= INPUT_BITS.JUMP;
    if (f === 18) i0 |= INPUT_BITS.RIGHT | INPUT_BITS.ATTACK;
    if (f >= 24 && f <= 34) i0 |= INPUT_BITS.RIGHT;
    if (f === 32) i0 |= INPUT_BITS.SPECIAL; // Present Bomb!
    if (f === 44) i0 |= INPUT_BITS.RIGHT | INPUT_BITS.SMASH;

    if (f >= 4 && f <= 19) i1 |= INPUT_BITS.LEFT;
    if (f === 12) i1 |= INPUT_BITS.JUMP;
    if (f === 21) i1 |= INPUT_BITS.LEFT | INPUT_BITS.ATTACK;
    if (f === 30) i1 |= INPUT_BITS.SHIELD;
    if (f === 36) i1 |= INPUT_BITS.DOWN | INPUT_BITS.SPECIAL; // Cupid Reflector!
    if (f >= 40 && f <= 52) i1 |= INPUT_BITS.LEFT;
    if (f === 48) i1 |= INPUT_BITS.LEFT | INPUT_BITS.SPECIAL;

    p0Timeline.push(i0);
    p1Timeline.push(i1);
  }

  // 1. Ground-Truth non-delayed simulation (using exact same 1-frame inputDelay alignment)
  const truthState = createMatchState(matchParams);
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const inputs = {
      0: f < INPUT_DELAY ? 0 : p0Timeline[f - INPUT_DELAY],
      1: f < INPUT_DELAY ? 0 : p1Timeline[f - INPUT_DELAY],
    };
    stepSimulation(truthState, inputs);
  }
  const groundTruthChecksum = computeStateChecksum(truthState);

  // 2. Two networked RollbackSession peers with 5-frame one-way packet latency!
  const peer0 = new RollbackSession({
    initialState: createMatchState(matchParams),
    localSlot: 0,
    playerSlots: [0, 1],
    inputDelay: INPUT_DELAY,
  });
  const peer1 = new RollbackSession({
    initialState: createMatchState(matchParams),
    localSlot: 1,
    playerSlots: [0, 1],
    inputDelay: INPUT_DELAY,
  });

  const wire0To1 = []; // { deliverAt, packet }
  const wire1To0 = [];
  const p0Events = [];

  for (let f = 0; f < TOTAL_FRAMES; f++) {
    // Deliver packets that arrived on frame f (5 frames late!)
    while (wire1To0.length > 0 && wire1To0[0].deliverAt <= f) {
      peer0.receiveRemoteInput(wire1To0.shift().packet);
    }
    while (wire0To1.length > 0 && wire0To1[0].deliverAt <= f) {
      peer1.receiveRemoteInput(wire0To1.shift().packet);
    }

    const r0 = peer0.advanceLocalFrame(p0Timeline[f], p0Events);
    const r1 = peer1.advanceLocalFrame(p1Timeline[f]);

    wire0To1.push({ deliverAt: f + LATENCY_FRAMES, packet: r0.packet });
    wire1To0.push({ deliverAt: f + LATENCY_FRAMES, packet: r1.packet });
  }

  // Flush final in-flight packets (frames 55..59 arriving right after tick 60)
  while (wire1To0.length > 0) peer0.receiveRemoteInput(wire1To0.shift().packet);
  while (wire0To1.length > 0) peer1.receiveRemoteInput(wire0To1.shift().packet);

  const stats0 = peer0.getStats();
  const stats1 = peer1.getStats();

  assert.ok(stats0.rollbackCount > 0, 'Peer 0 must have performed rollbacks on late mispredicted inputs');
  assert.ok(stats1.rollbackCount > 0, 'Peer 1 must have performed rollbacks on late mispredicted inputs');
  assert.ok(stats0.maxRollbackDepth >= 3, `Expected multi-frame rollback depth, got ${stats0.maxRollbackDepth}`);
  assert.equal(stats0.desyncDetected, false, 'Peer 0 must report zero desyncs');
  assert.equal(stats1.desyncDetected, false, 'Peer 1 must report zero desyncs');

  assert.equal(
    peer0.getChecksum(),
    groundTruthChecksum,
    'Peer 0 post-rollback checksum MUST match non-delayed ground truth bit-for-bit!'
  );
  assert.equal(
    peer1.getChecksum(),
    groundTruthChecksum,
    'Peer 1 post-rollback checksum MUST match non-delayed ground truth bit-for-bit!'
  );
  assert.ok(p0Events.length > 0, 'Live events should still emit cleanly on frontier frames');
});

// ---------------------------------------------------------------------------
// 5. Core Mechanics: Short-Hop vs Full-Hop, Ledge Snap, Parry, Projectile Reflect, Bouncy Pad
// ---------------------------------------------------------------------------
test('Short-Hop vs Full-Hop via 3-frame jumpsquat', () => {
  const baseCfg = {
    stageId: 'north_pole',
    hazardsOn: false,
    fightersConfig: [
      { slot: 0, fighterId: 'bunny', isBot: false, team: 0 },
      { slot: 1, fighterId: 'santa', isBot: false, team: 1 },
    ],
  };

  // Short hop: press jump on frame 0, release during 3f jumpsquat
  const shortState = createMatchState(baseCfg);
  let shortApex = 0;
  for (let f = 0; f < 40; f++) {
    stepSimulation(shortState, { 0: f === 0 ? INPUT_BITS.JUMP : 0, 1: 0 });
    shortApex = Math.max(shortApex, shortState.fighters[0].y);
  }

  // Full hop: hold jump through all 3 jumpsquat frames
  const fullState = createMatchState(baseCfg);
  let fullApex = 0;
  for (let f = 0; f < 40; f++) {
    stepSimulation(fullState, { 0: f <= 5 ? INPUT_BITS.JUMP : 0, 1: 0 });
    fullApex = Math.max(fullApex, fullState.fighters[0].y);
  }

  assert.ok(shortApex > 1.0, `Short hop must leave ground (apex=${shortApex.toFixed(2)})`);
  assert.ok(fullApex > shortApex + 0.9, `Full hop (${fullApex.toFixed(2)}) must rise strictly higher than short hop (${shortApex.toFixed(2)})`);
});

test('Ledge Snap, Invulnerability, and Ledge Jump Getup', () => {
  const state = createMatchState({
    stageId: 'north_pole',
    hazardsOn: false,
    fightersConfig: [
      { slot: 0, fighterId: 'santa', isBot: false, team: 0 },
      { slot: 1, fighterId: 'cupid', isBot: false, team: 1 },
    ],
  });

  // Place Santa falling just outside left ledge of North Pole (-7.8, y = 0.0)
  const deck = STAGES.north_pole.mainDeck;
  const santa = state.fighters[0];
  santa.x = deck.minX - 0.55;
  santa.y = deck.topY - 0.65;
  santa.prevX = santa.x;
  santa.prevY = santa.y + 0.1;
  santa.vx = 1.5;
  santa.vy = -1.2;
  santa.grounded = false;
  santa.state = 'air';

  const events = [];
  for (let f = 0; f < 10; f++) {
    stepSimulation(state, { 0: 0, 1: 0 }, events);
    if (santa.state === 'ledge') break;
  }

  assert.equal(santa.state, 'ledge', 'Fighter falling near deck edge must snap to ledge');
  assert.equal(santa.ledgeSide, -1);
  assert.ok(santa.invulnFrames > 20, 'Ledge grab must grant ledge invulnerability frames');
  assert.ok(events.some((e) => e.type === 'ledge_grab'), 'Must emit ledge_grab event');

  // Hold briefly then press JUMP for ledge jump getup
  for (let f = 0; f < 10; f++) {
    stepSimulation(state, { 0: f === 7 ? INPUT_BITS.JUMP : 0, 1: 0 }, events);
  }
  assert.equal(santa.state, 'air', 'Ledge jump should transition cleanly into aerial getup');
  assert.ok(santa.y > deck.topY, 'Ledge jump should rise cleanly above deck surface');
});

test('Shield block and 5-frame Perfect Parry mechanics', () => {
  const mkDuel = () => {
    const s = createMatchState({
      stageId: 'north_pole',
      hazardsOn: false,
      fightersConfig: [
        { slot: 0, fighterId: 'santa', isBot: false, team: 0 },
        { slot: 1, fighterId: 'bunny', isBot: false, team: 1 },
      ],
    });
    s.fighters[0].x = -0.6;
    s.fighters[0].facing = 1;
    s.fighters[1].x = 0.6;
    s.fighters[1].facing = -1;
    return s;
  };

  // Case A: Perfect Parry — Bunny presses SHIELD right before Santa's jab (startup 5f) hits!
  const parryState = mkDuel();
  const parryEvents = [];
  for (let f = 0; f < 14; f++) {
    const p0 = f === 0 ? INPUT_BITS.ATTACK : 0; // Santa Jab hits on frame 5
    const p1 = f >= 3 ? INPUT_BITS.SHIELD : 0;  // Bunny presses Shield on frame 3 (within 5f parry window!)
    stepSimulation(parryState, { 0: p0, 1: p1 }, parryEvents);
  }
  assert.ok(parryEvents.some((e) => e.type === 'parry'), 'Timely shield within 5 frames must trigger Perfect Parry');
  assert.equal(parryState.fighters[1].percent, 0, 'Perfect Parry must take zero damage');
  assert.ok(parryState.fighters[1].shieldHp >= PHYSICS.SHIELD_MAX - 2.0, 'Perfect Parry must suffer zero hit shield drain');

  // Case B: Regular Shield Block — Bunny holds shield for 10+ frames before hit
  const blockState = mkDuel();
  const blockEvents = [];
  for (let f = 0; f < 22; f++) {
    const p0 = f === 10 ? INPUT_BITS.ATTACK : 0;
    const p1 = INPUT_BITS.SHIELD; // Held from frame 0 -> parry window expired by frame 5!
    stepSimulation(blockState, { 0: p0, 1: p1 }, blockEvents);
  }
  assert.ok(blockEvents.some((e) => e.type === 'shield_hit'), 'Sustained shield must emit shield_hit on impact');
  assert.equal(blockState.fighters[1].percent, 0, 'Shield block must prevent percent damage');
  assert.ok(blockState.fighters[1].shieldHp < PHYSICS.SHIELD_MAX - 10, 'Shield block must drain shield health');
});

test('Projectile spawning and Cupid Charm Ring Reflector reversal', () => {
  const state = createMatchState({
    stageId: 'north_pole',
    hazardsOn: false,
    fightersConfig: [
      { slot: 0, fighterId: 'leprechaun', isBot: false, team: 0 },
      { slot: 1, fighterId: 'cupid', isBot: false, team: 1 },
    ],
  });
  state.fighters[0].x = -2.2;
  state.fighters[0].facing = 1;
  state.fighters[1].x = 2.0;
  state.fighters[1].facing = -1;

  const events = [];
  let reflectedSeen = false;
  for (let f = 0; f < 30; f++) {
    const p0 = f === 0 ? INPUT_BITS.SPECIAL : 0; // Leprechaun fires gold_coin (startup 7f, speed 14.2)
    // Coin spawns at f=7 near x=-1.29 and enters Cupid's reflector radius around f=15..18 -> start specialD at f=12 (3f startup!)
    const p1 = f === 12 ? (INPUT_BITS.DOWN | INPUT_BITS.SPECIAL) : 0;
    stepSimulation(state, { 0: p0, 1: p1 }, events);
    if (state.projectiles.some((p) => p.reflected && p.ownerSlot === 1 && p.vx < 0)) {
      reflectedSeen = true;
    }
  }

  assert.ok(events.some((e) => e.type === 'projectile_spawn' && e.projectileType === 'gold_coin'), 'Must spawn gold_coin projectile');
  assert.ok(reflectedSeen, 'Cupid specialD must reflect incoming enemy projectile and reverse velocity & ownership');
});

test('Cottontail Orchard bouncy platform launches fighter and emits platform_bounce + Audio telemetry works headless', () => {
  const state = createMatchState({
    stageId: 'cottontail_orchard',
    hazardsOn: false,
    fightersConfig: [
      { slot: 0, fighterId: 'bunny', isBot: false, team: 0 },
      { slot: 1, fighterId: 'santa', isBot: false, team: 1 },
    ],
  });

  // Drop Bunny directly onto bouncy clover_left pad (minX=-6.8, maxX=-3.5, y=2.25)
  const bunny = state.fighters[0];
  bunny.x = -5.0;
  bunny.y = 2.45;
  bunny.prevY = 2.6;
  bunny.vy = -4.0;
  bunny.grounded = false;
  bunny.state = 'air';

  const audio = new HolidayAudioStudio();
  const events = [];
  for (let f = 0; f < 10; f++) {
    const frameEvents = [];
    stepSimulation(state, { 0: 0, 1: 0 }, frameEvents);
    audio.processEvents(frameEvents);
    events.push(...frameEvents);
  }

  assert.ok(events.some((e) => e.type === 'platform_bounce'), 'Bouncy clover pad must emit platform_bounce');
  assert.ok(bunny.vy > 10.0, 'Bouncy pad must launch fighter sharply upward');
  const audioTel = audio.getTelemetry();
  assert.ok(audioTel.audioEventsCount >= 1, 'HolidayAudioStudio must count triggered cues even when WebAudio is locked/headless');
  assert.equal(audioTel.unlocked, false);
  audio.dispose();
});

// ---------------------------------------------------------------------------
// 6. 100-Episode Headless Bot Stress Test (0 NaNs, 0 Stalls, Clip/VFX/Zone QA)
// ---------------------------------------------------------------------------
test('100-episode headless bot stress test passes all AAA QA invariants', () => {
  const EPISODES = 100;
  let nanCount = 0;
  let stallCount = 0;
  let totalWhiffVfx = 0;
  let totalHitImpacts = 0;
  let totalAudioEvents = 0;
  const allClips = new Set();
  const zoneCounts = new Map();
  let deathCount = 0;

  for (let ep = 0; ep < EPISODES; ep++) {
    const stageId = STAGE_IDS[ep % STAGE_IDS.length];
    const seed = 7919 + ep * 1013;
    const res = runHeadlessEpisode({
      seed,
      maxTicks: 1800,
      stageId,
      fighterIds: ['santa', 'bunny', 'leprechaun', 'cupid'],
      stocks: 2,
      hazardsOn: true,
    });

    if (res.nanDetected) nanCount++;
    if (res.stalled) stallCount++;
    totalWhiffVfx += res.whiffVfxCount;
    totalHitImpacts += res.hitImpactCount;
    totalAudioEvents += res.audioEventsCount;
    for (const clip of res.clipsPlayed) allClips.add(clip);

    if (res.deathPos) {
      deathCount++;
      // Spatial 6m x 6m zone binning (mirrors playtest zone-clustering anti-trap check)
      const zx = Math.floor(res.deathPos.x / 6);
      const zy = Math.floor(res.deathPos.y / 6);
      const zoneKey = `${zx},${zy}`;
      zoneCounts.set(zoneKey, (zoneCounts.get(zoneKey) || 0) + 1);
    }
  }

  let maxZoneCount = 0;
  for (const c of zoneCounts.values()) {
    if (c > maxZoneCount) maxZoneCount = c;
  }
  const maxZoneDeathShare = deathCount > 0 ? maxZoneCount / deathCount : 0;

  console.log(
    `[100-Ep Stress Summary] NaNs=${nanCount} Stalls=${stallCount} Clips=${allClips.size} (${Array.from(allClips).join(', ')}) ` +
    `WhiffVFX=${totalWhiffVfx} HitImpacts=${totalHitImpacts} AudioCues=${totalAudioEvents} ` +
    `KOs=${deathCount} MaxZoneShare=${(maxZoneDeathShare * 100).toFixed(1)}%`
  );

  assert.equal(nanCount, 0, 'Must have 0 NaNs across 100 episodes');
  assert.equal(stallCount, 0, 'Must have 0 stalls across 100 episodes');
  assert.ok(allClips.size >= 6, `Must play at least 6 distinct animation clips (got ${allClips.size})`);
  assert.ok(totalWhiffVfx > 0, 'Must emit active move_swing VFX (even on whiff)');
  assert.ok(totalHitImpacts > 0, 'Must record combat hit impacts');
  assert.ok(totalAudioEvents > 0, 'Must record combat audio events');
  assert.ok(deathCount >= 40, `Bots should produce exciting KOs across episodes (got ${deathCount}/100)`);
  assert.ok(
    maxZoneDeathShare <= 0.35,
    `No single spatial death zone may exceed 35% of deaths (got ${(maxZoneDeathShare * 100).toFixed(1)}%)`
  );
});

// ---------------------------------------------------------------------------
// 7. Zero-Dependency Signaling & Relay Server RFC 6455 WebSocket Round-Trip
// ---------------------------------------------------------------------------
test('Optional signaling-server.mjs hosts room, joins peer, and relays rollback packets cleanly', async () => {
  const srv = createSignalingServer({ port: 0, host: '127.0.0.1' });
  const addr = await srv.listen();
  const port = addr.port;

  try {
    // 1. Check /health endpoint
    const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');

    // 2. Host + Client WebSocket room round-trip
    const openWs = () =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}`);
        ws.addEventListener('open', () => resolve(ws), { once: true });
        ws.addEventListener('error', reject, { once: true });
      });

    const nextMsg = (ws) =>
      new Promise((resolve) => {
        ws.addEventListener('message', (ev) => resolve(JSON.parse(ev.data)), { once: true });
      });

    const hostWs = await openWs();
    const hostJoinedP = nextMsg(hostWs);
    hostWs.send(JSON.stringify({ type: 'host_room', roomCode: 'NOEL' }));
    const hostJoined = await hostJoinedP;
    assert.equal(hostJoined.type, 'room_joined');
    assert.equal(hostJoined.roomCode, 'NOEL');
    assert.equal(hostJoined.slot, 0);

    const clientWs = await openWs();
    const hostNotifiedP = nextMsg(hostWs);
    const clientJoinedP = nextMsg(clientWs);
    clientWs.send(JSON.stringify({ type: 'join_room', roomCode: 'NOEL', profile: { name: 'Hopper', fighterId: 'bunny' } }));
    const [clientJoined, hostNotified] = await Promise.all([clientJoinedP, hostNotifiedP]);
    assert.equal(clientJoined.type, 'room_joined');
    assert.equal(clientJoined.slot, 1);
    assert.equal(hostNotified.type, 'peer_joined');
    assert.equal(hostNotified.slot, 1);

    // 3. Relay compact rollback input packet from client -> host
    const relayedP = nextMsg(hostWs);
    const samplePkt = { type: 'input', frame: 12, slot: 1, inputs: [34, 2, 2, 0], checksum: 123456 };
    clientWs.send(JSON.stringify({ type: 'relay', roomCode: 'NOEL', payload: samplePkt }));
    const relayed = await relayedP;
    assert.equal(relayed.type, 'relay');
    assert.deepEqual(relayed.payload, samplePkt);

    hostWs.close();
    clientWs.close();
  } finally {
    await srv.close();
  }
});

// ---------------------------------------------------------------------------
// 8. Deterministic Holiday Ultimate Meter, Activation & Multi-Projectile Barrage
// ---------------------------------------------------------------------------
test('Holiday Ultimate charges deterministically, unleashes multi-projectiles, and syncs across rollback', () => {
  const cfg = {
    stageId: 'north_pole',
    hazardsOn: false,
    seed: 7777,
    fightersConfig: [
      { slot: 0, fighterId: 'bunny', isBot: false, team: 0 },
      { slot: 1, fighterId: 'santa', isBot: false, team: 1 },
    ],
  };

  const stateA = createMatchState(cfg);
  const stateB = createMatchState(cfg);
  stateA.fighters[0].x = -1.5; stateA.fighters[1].x = 1.5;
  stateB.fighters[0].x = -1.5; stateB.fighters[1].x = 1.5;
  stateA.fighters[0].ultimateMeter = 100;
  stateB.fighters[0].ultimateMeter = 100;

  const eventsA = [];
  for (let f = 0; f < 30; f++) {
    const inp = { 0: f === 1 ? (INPUT_BITS.RIGHT | INPUT_BITS.ULTIMATE) : 0, 1: 0 };
    stepSimulation(stateA, inp, eventsA);
    stepSimulation(stateB, inp);
  }

  assert.ok(eventsA.some((e) => e.type === 'ultimate_start'), 'Expected ultimate_start event');
  assert.equal(stateA.fighters[0].ultimateMeter, 0, 'Ultimate meter must reset cleanly on activation');
  const eggCount = eventsA.filter((e) => e.type === 'projectile_spawn' && e.projectileType === 'easter_egg').length;
  assert.equal(eggCount, 5, `Hopper Hyper Egg-Splosion Blitz should fire 5 eggs, got ${eggCount}`);
  assert.equal(
    computeStateChecksum(stateA),
    computeStateChecksum(stateB),
    'Ultimate activation & barrage must produce bit-for-bit identical checksums'
  );
});
