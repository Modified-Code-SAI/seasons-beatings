/**
 * Season's Beatings — Main Application Bootstrapper & Match Orchestrator
 * Unifies AAA Rendering, 4 Holiday Arenas, Draco Rigged Fighters, Deterministic 60 Hz Smash 64
 * Simulation, GGPO Rollback Netcode (PeerJS WebRTC + Optional WS Relay), 4-Phase Combat VFX,
 * Spatial Holiday Audio, Gamepad/Keyboard Controls, and Stage 4/5 Debug Telemetry Hooks.
 */

import * as THREE from 'three';
import {
  SIM_HZ,
  FIGHTERS,
  FIGHTER_IDS,
  STAGES,
  INPUT_BITS,
} from './core/contracts.js';
import { FixedTimestepEngine } from './core/aaa_gameplay_physics_audio.js';
import { createSceneDirector } from './rendering/scene_director.js';
import { createStageManager } from './world/stage_builder.js';
import { FighterVisualManager } from './animation/fighter_rig.js';
import { CombatVFXDirector } from './vfx/combat_vfx.js';
import { HolidayAudioStudio } from './core/holiday_audio.js';
import {
  createMatchState,
  stepSimulation,
  computeBotInput,
  runHeadlessEpisode,
} from './gameplay/simulation.js';
import { RollbackSession, OnlineRoomManager } from './net/rollback_netcode.js';
import { InputController } from './ui/input_controller.js';
import { createGameHUD } from './ui/game_hud.js';

const viewport = document.getElementById('game-viewport') || document.body;

// 1. Core Studio Subsystems
const sceneDirector = createSceneDirector(viewport);
const stageManager = createStageManager(sceneDirector.scene, sceneDirector.renderer);
const fighterVisuals = new FighterVisualManager(sceneDirector.scene);
const vfxDirector = new CombatVFXDirector(sceneDirector.scene);
const audioStudio = new HolidayAudioStudio();
const inputController = new InputController();
const fixedEngine = new FixedTimestepEngine({ fixedHz: SIM_HZ, maxFrameDelta: 0.05 });

// 2. Active Session State
let sessionMode = 'attract'; // 'attract' | 'local' | 'online' | 'lookdev'
let simState = null;
let rollbackSession = null;
let victoryShown = false;
let lastLocalMatchOpts = { mode: 'ffa4', fighterId: 'santa', stageId: 'north_pole', stocks: 3, hazardsOn: true };
let lookDevFrozen = false;
let elapsedSec = 0;
let lastFrameMs = performance.now();
let perfHudAccum = 0;
const simEventsBuf = [];

// World-to-screen helper for floating Smash hit damage numbers
const _projVec = new THREE.Vector3();
function worldToScreen(pos) {
  _projVec.set(pos.x, pos.y, pos.z || 0).project(sceneDirector.camera);
  return {
    x: (_projVec.x * 0.5 + 0.5) * window.innerWidth,
    y: (-_projVec.y * 0.5 + 0.5) * window.innerHeight,
  };
}

// 3. Online Rollback Room Manager (GitHub Pages PeerJS Default + Optional ?signal=wss://...)
const roomManager = new OnlineRoomManager({
  onStatus: (statusText) => {
    if (roomManager.roomCode) {
      hud.showOnlineLobby({
        roomCode: roomManager.roomCode,
        inviteUrl: roomManager.getInviteUrl(),
        isHost: roomManager.role === 'host',
        statusText,
        players: roomManager.lobbyData.players,
      });
    }
  },
  onLobbyUpdate: (lobbyData) => {
    hud.showOnlineLobby({
      roomCode: lobbyData.roomCode || roomManager.roomCode,
      inviteUrl: roomManager.getInviteUrl(),
      isHost: roomManager.role === 'host',
      statusText:
        roomManager.role === 'host'
          ? `Room ${lobbyData.roomCode} Ready (${lobbyData.players.length}/4 players) — Share link or Start!`
          : `Joined Room ${lobbyData.roomCode} (${lobbyData.players.length}/4 players) — Waiting for Host...`,
      players: lobbyData.players,
    });
  },
  onStartMatch: (matchConfig) => {
    startOnlineRollbackMatch(matchConfig);
  },
  onInputPacket: (pkt) => {
    if (rollbackSession && sessionMode === 'online') {
      rollbackSession.receiveRemoteInput(pkt);
    }
  },
});

// 4. NeoDark Smash HUD & Menu Callbacks
const hud = createGameHUD({
  onStartLocalMatch: (opts) => {
    audioStudio.unlock();
    startLocalMatch(opts);
  },
  onHostOnlineRoom: async ({ fighterId, stageId, hazardsOn }) => {
    audioStudio.unlock();
    const { signalUrl } = OnlineRoomManager.parseUrlParams();
    try {
      await roomManager.hostRoom({
        signalUrl,
        playerName: 'Host',
        fighterId,
        stageId,
        stocks: 3,
        hazardsOn,
      });
    } catch (err) {
      hud.showBanner('ONLINE BROKER OFFLINE', 1600, '#ef4444');
      console.warn('[OnlineRoom] Host failed:', err);
    }
  },
  onJoinOnlineRoom: async ({ roomCode, fighterId }) => {
    audioStudio.unlock();
    const { signalUrl } = OnlineRoomManager.parseUrlParams();
    try {
      await roomManager.joinRoom({
        roomCode,
        signalUrl,
        playerName: 'Challenger',
        fighterId,
      });
    } catch (err) {
      hud.showBanner('ROOM NOT FOUND', 1600, '#ef4444');
      console.warn('[OnlineRoom] Join failed:', err);
    }
  },
  onStartOnlineMatch: ({ stageId, hazardsOn, stocks }) => {
    audioStudio.unlock();
    // If only 1 player is in the room, add 1 AI sparring partner so host can immediately playtest online room flow too!
    const fillBotsTo = roomManager.lobbyData.players.length < 2 ? 2 : 0;
    roomManager.startMatch({ stageId, hazardsOn, stocks, fillBotsTo });
  },
  onLeaveOnlineRoom: () => {
    roomManager.disconnect();
    hud.setOnlineBadge(false);
    startAttractBrawl();
  },
  onSelectFighter: (fighterId) => {
    if (roomManager.role !== 'none') {
      roomManager.updateSelection({ fighterId });
    }
  },
  onSelectStage: (stageId) => {
    switchStageAndMood(stageId);
    if (roomManager.role === 'host') {
      roomManager.updateSelection({ stageId });
    }
  },
  onToggleHazards: (hazardsOn) => {
    if (roomManager.role === 'host') {
      roomManager.updateSelection({ hazardsOn });
    }
  },
  onQualityChange: (tier) => sceneDirector.setQualityTier(tier),
  onVolumeChange: (vol01) => audioStudio.setMasterVolume(vol01),
  onCycleMood: () => {
    const nextMood = sceneDirector.cycleMood();
    const stg = STAGES[stageManager.getCurrentStageId()] || STAGES.north_pole;
    hud.setStageLabel(stg.name, nextMood);
  },
  onRematch: () => {
    audioStudio.unlock();
    if (sessionMode === 'online' && roomManager.role === 'host') {
      const sel = hud.getSelections();
      roomManager.startMatch({ stageId: sel.stageId, hazardsOn: sel.hazardsOn, stocks: sel.stocks });
    } else {
      startLocalMatch(lastLocalMatchOpts);
    }
  },
  onReturnTitle: () => {
    if (sessionMode === 'online') {
      roomManager.disconnect();
      hud.setOnlineBadge(false);
    }
    startAttractBrawl();
  },
});

function switchStageAndMood(stageId, overrideMood = null) {
  const safeStage = STAGES[stageId] ? stageId : 'north_pole';
  stageManager.loadStage(safeStage);
  const mood = overrideMood || STAGES[safeStage].mood || 'aurora_twilight';
  sceneDirector.setMood(mood);
  hud.setStageLabel(STAGES[safeStage].name, mood);
}

function syncFighterVfxPalettes(state) {
  for (const f of state.fighters) {
    const def = FIGHTERS[f.fighterId] || FIGHTERS.santa;
    vfxDirector.setFighterPalette(f.slot, def.vfxPrimaryHex, def.vfxSecondaryHex);
  }
}

function buildLocalFightersConfig(mode, p1FighterId) {
  const others = FIGHTER_IDS.filter((id) => id !== p1FighterId);
  if (mode === '1v1') {
    return [
      { slot: 0, fighterId: p1FighterId, isBot: false, name: FIGHTERS[p1FighterId].name, team: 0 },
      { slot: 1, fighterId: others[0], isBot: true, name: `${FIGHTERS[others[0]].shortName} CPU`, team: 1 },
    ];
  }
  if (mode === 'local2p') {
    return [
      { slot: 0, fighterId: p1FighterId, isBot: false, name: 'P1', team: 0 },
      { slot: 1, fighterId: others[0], isBot: false, name: 'P2', team: 1 },
    ];
  }
  // Default 4-Player Holiday Free-For-All!
  return [
    { slot: 0, fighterId: p1FighterId, isBot: false, name: FIGHTERS[p1FighterId].name, team: 0 },
    { slot: 1, fighterId: others[0], isBot: true, name: `${FIGHTERS[others[0]].shortName} CPU`, team: 1 },
    { slot: 2, fighterId: others[1], isBot: true, name: `${FIGHTERS[others[1]].shortName} CPU`, team: 2 },
    { slot: 3, fighterId: others[2], isBot: true, name: `${FIGHTERS[others[2]].shortName} CPU`, team: 3 },
  ];
}

function startAttractBrawl(stageId = 'north_pole') {
  sessionMode = 'attract';
  lookDevFrozen = false;
  rollbackSession = null;
  victoryShown = false;
  inputController.setLocal2P(false);
  sceneDirector.setLookDevCamera('gameplay');
  switchStageAndMood(stageId);

  simState = createMatchState({
    stageId,
    stocks: 99,
    hazardsOn: true,
    seed: (Date.now() & 0xffff) || 4242,
    fightersConfig: [
      { slot: 0, fighterId: 'santa', isBot: true, name: 'St. Nick', team: 0 },
      { slot: 1, fighterId: 'bunny', isBot: true, name: 'Hopper', team: 1 },
      { slot: 2, fighterId: 'leprechaun', isBot: true, name: 'Finnegan', team: 2 },
      { slot: 3, fighterId: 'cupid', isBot: true, name: 'Eros', team: 3 },
    ],
  });
  syncFighterVfxPalettes(simState);
  fighterVisuals.syncRoster(simState.fighters);
  hud.setOnlineBadge(false);
  hud.updateMatchHUD(simState, sceneDirector.camera);
}

function startLocalMatch(opts) {
  lastLocalMatchOpts = { ...opts };
  sessionMode = 'local';
  lookDevFrozen = false;
  rollbackSession = null;
  victoryShown = false;
  inputController.setLocal2P(opts.mode === 'local2p');
  sceneDirector.setLookDevCamera('gameplay');
  switchStageAndMood(opts.stageId);

  simState = createMatchState({
    stageId: opts.stageId,
    stocks: opts.stocks || 3,
    hazardsOn: opts.hazardsOn !== false,
    seed: (Date.now() & 0x7fffffff) || 1337,
    fightersConfig: buildLocalFightersConfig(opts.mode, opts.fighterId),
  });
  syncFighterVfxPalettes(simState);
  fighterVisuals.syncRoster(simState.fighters);
  hud.hideAllMenus();
  hud.setOnlineBadge(false);
  hud.showBanner('BRAWL!', 1000, '#fbbf24');
  audioStudio.setMusicIntensity(0.72);
}

function startOnlineRollbackMatch(matchConfig) {
  sessionMode = 'online';
  lookDevFrozen = false;
  victoryShown = false;
  inputController.setLocal2P(false);
  sceneDirector.setLookDevCamera('gameplay');
  switchStageAndMood(matchConfig.stageId || 'north_pole');

  const initialState = createMatchState({
    stageId: matchConfig.stageId || 'north_pole',
    stocks: matchConfig.stocks || 3,
    hazardsOn: matchConfig.hazardsOn !== false,
    seed: matchConfig.seed || 1337,
    fightersConfig: matchConfig.fightersConfig,
  });

  rollbackSession = new RollbackSession({
    initialState,
    localSlot: roomManager.localSlot,
    playerSlots: matchConfig.humanSlots || [0, 1],
    inputDelay: 1,
  });
  simState = rollbackSession.getState();
  syncFighterVfxPalettes(simState);
  fighterVisuals.syncRoster(simState.fighters);
  hud.hideAllMenus();
  hud.setOnlineBadge(true, `ROOM ${matchConfig.roomCode} · P${roomManager.localSlot + 1} · ROLLBACK`);
  hud.showBanner('ONLINE BRAWL!', 1100, '#34d399');
  audioStudio.setMusicIntensity(0.8);
}

function handleCombatEvents(events) {
  if (!events || events.length === 0) return;

  vfxDirector.processEvents(events, simState);
  audioStudio.processEvents(events);

  for (let i = 0; i < events.length; i++) {
    const evt = events[i];
    switch (evt.type) {
      case 'hit': {
        fighterVisuals.triggerHitFlash(evt.victimSlot, 0.16);
        const dmg = evt.damage || 10;
        const heavy = dmg >= 14 || evt.isKillBlow || evt.isMeteor;
        // Deterministic sim already runs exact state.hitstopFrames (avoids double-hitstop & online rollback drift!)
        sceneDirector.addTrauma(heavy ? 0.42 : 0.18);
        if (sessionMode !== 'attract' && evt.pos) {
          const sp = worldToScreen(evt.pos);
          hud.spawnDamagePop(sp.x, sp.y, `${Math.round(dmg)}%${heavy ? '!' : ''}`, heavy);
        }
        if (evt.isMeteor && sessionMode !== 'attract') {
          hud.showBanner('METEOR SPIKE!', 720, '#f97316');
        }
        break;
      }
      case 'kill_zoom': {
        sceneDirector.triggerKillZoom(evt.pos, 0.58);
        hud.flashKillZoom(300);
        if (sessionMode !== 'attract') hud.showBanner('CRITICAL FINISH!', 780, '#e11d48');
        break;
      }
      case 'parry': {
        sceneDirector.addTrauma(0.24);
        if (sessionMode !== 'attract') hud.showBanner('PERFECT PARRY!', 680, '#fbbf24');
        break;
      }
      case 'platform_bounce': {
        if (evt.platformId) stageManager.triggerPlatformBounce(evt.platformId);
        break;
      }
      case 'ko': {
        sceneDirector.addTrauma(0.55);
        if (sessionMode !== 'attract') hud.showBanner('STAR KO!', 820, '#38bdf8');
        break;
      }
      case 'victory': {
        if (sessionMode !== 'attract' && !victoryShown) {
          victoryShown = true;
          hud.showBanner('GAME!', 1100, '#fbbf24');
          setTimeout(() => {
            if (simState && simState.finished && sessionMode !== 'attract') {
              hud.showVictory(simState);
            }
          }, 950);
        }
        break;
      }
      default:
        break;
    }
  }
}

function stepActiveSimulationTick() {
  if (!simState || lookDevFrozen) return;
  simEventsBuf.length = 0;

  if (sessionMode === 'online' && rollbackSession) {
    const localBits = inputController.sampleSlot(0);
    const stepRes = rollbackSession.advanceLocalFrame(localBits, simEventsBuf);
    simState = rollbackSession.getState();
    if (stepRes.packet) roomManager.sendInputPacket(stepRes.packet);
  } else {
    const inputsBySlot = {};
    for (const f of simState.fighters) {
      if (f.isBot || sessionMode === 'attract') {
        inputsBySlot[f.slot] = computeBotInput(simState, f.slot);
      } else {
        inputsBySlot[f.slot] = inputController.sampleSlot(f.slot);
      }
    }
    stepSimulation(simState, inputsBySlot, simEventsBuf);

    // Keep attract brawl looping forever with energetic clashes
    if (sessionMode === 'attract' && (simState.finished || simState.frame > 3600)) {
      startAttractBrawl(stageManager.getCurrentStageId());
      return;
    }
  }

  handleCombatEvents(simEventsBuf);

  // Dynamically scale holiday-rock music intensity with highest fighter damage %
  let maxPct = 0;
  for (const f of simState.fighters) {
    if (!f.eliminated && f.percent > maxPct) maxPct = f.percent;
  }
  audioStudio.setMusicIntensity(Math.min(1.0, 0.35 + (maxPct / 150) * 0.65));
}

// 5. Keyboard Shortcuts (`T` Lighting Mood Cycle, first-click WebAudio unlock)
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if (e.code === 'KeyT') {
    const nextMood = sceneDirector.cycleMood();
    const stg = STAGES[stageManager.getCurrentStageId()] || STAGES.north_pole;
    hud.setStageLabel(stg.name, nextMood);
  }
});
window.addEventListener('pointerdown', () => audioStudio.unlock(), { once: true });

// 6. Stage 2 <-> Stage 5 Look-Dev & Automated QA Debug Interface (`window.__GAME_DEBUG__`)
function setupLookDevScene(presetId) {
  vfxDirector.clearAll();
  const cardsEl = document.querySelector('#sb-cards');
  const topEl = document.querySelector('.sb-top');
  const radarsEl = document.querySelector('#sb-radars');

  if (!presetId || presetId === 'gameplay') {
    lookDevFrozen = false;
    if (cardsEl) cardsEl.style.display = 'flex';
    if (topEl) topEl.style.display = 'flex';
    if (radarsEl) radarsEl.style.display = 'block';
    sceneDirector.setLookDevCamera('gameplay');
    if (sessionMode === 'lookdev') startAttractBrawl(stageManager.getCurrentStageId());
    return { preset: 'gameplay' };
  }

  sessionMode = 'lookdev';
  hud.hideAllMenus();

  if (presetId === 'overall_gameplay') {
    // Match Plate 1: 4 holiday fighters mid-clash on North Pole Rooftop with Smash HUD visible!
    switchStageAndMood('north_pole', 'aurora_twilight');
    if (cardsEl) cardsEl.style.display = 'flex';
    if (topEl) topEl.style.display = 'flex';
    if (radarsEl) radarsEl.style.display = 'none';
    simState = createMatchState({
      stageId: 'north_pole',
      stocks: 3,
      hazardsOn: false,
      seed: 101,
      fightersConfig: [
        { slot: 0, fighterId: 'santa', isBot: false, name: 'St. Nick', team: 0 },
        { slot: 1, fighterId: 'bunny', isBot: true, name: 'Hopper', team: 1 },
        { slot: 2, fighterId: 'leprechaun', isBot: true, name: 'Finnegan', team: 2 },
        { slot: 3, fighterId: 'cupid', isBot: true, name: 'Eros', team: 3 },
      ],
    });
    const [santa, bunny, lep, cupid] = simState.fighters;
    santa.x = -1.65; santa.y = 0.0; santa.prevX = santa.x; santa.prevY = santa.y; santa.facing = 1; santa.snapOrientation = true; santa.percent = 42; santa.clip = 'Attack_Heavy'; santa.state = 'attack';
    bunny.x = 1.65; bunny.y = 0.95; bunny.prevX = bunny.x; bunny.prevY = bunny.y; bunny.facing = -1; bunny.snapOrientation = true; bunny.grounded = false; bunny.percent = 88; bunny.clip = 'Special_Dash'; bunny.state = 'attack';
    lep.x = -4.3; lep.y = 2.55; lep.prevX = lep.x; lep.prevY = lep.y; lep.facing = 1; lep.snapOrientation = true; lep.percent = 15; lep.clip = 'Special_Cast'; lep.state = 'attack';
    cupid.x = 4.35; cupid.y = 3.25; cupid.prevX = cupid.x; cupid.prevY = cupid.y; cupid.facing = -1; cupid.snapOrientation = true; cupid.grounded = false; cupid.percent = 64; cupid.clip = 'Special_Cast'; cupid.state = 'attack';
    simState.projectiles = [
      { id: 901, type: 'gold_coin', x: -2.4, y: 3.1, vx: 6, vy: 1, radius: 0.22, vfxHex: '#FACC15' },
      { id: 902, type: 'heart_arrow', x: 2.9, y: 3.55, vx: -12, vy: -1.2, radius: 0.22, vfxHex: '#F472B6' },
    ];
    syncFighterVfxPalettes(simState);
    fighterVisuals.syncRoster(simState.fighters);
    fighterVisuals.update(0.24, simState, 1.0);
    vfxDirector.processEvents([
      { type: 'move_swing', slot: 0, fighterId: 'santa', pos: { x: -0.35, y: 1.15, z: 0.25 }, originPos: { x: -1.1, y: 1.05, z: 0.2 }, facing: 1, slashRadius: 2.35, vfxHex: '#E11D48', secondaryHex: '#7DD3FC' },
      { type: 'hit', attackerSlot: 0, victimSlot: 1, damage: 16, pos: { x: 0.15, y: 1.25, z: 0.35 }, vfxHex: '#F59E0B', isKillBlow: false },
      { type: 'projectile_spawn', projectileType: 'gold_coin', pos: { x: -3.4, y: 3.2, z: 0.1 }, vfxHex: '#FACC15' },
      { type: 'projectile_spawn', projectileType: 'heart_arrow', pos: { x: 3.4, y: 3.7, z: 0.1 }, vfxHex: '#F472B6' },
    ], simState);
    vfxDirector.update(0.05, simState);
    hud.updateMatchHUD(simState, sceneDirector.camera);
    lookDevFrozen = true;
    return sceneDirector.setLookDevCamera('overall_gameplay');
  }

  if (presetId === 'environment_vista') {
    // Match Plate 2: Wide North Pole Rooftop Workshop diorama without HUD clutter
    switchStageAndMood('north_pole', 'aurora_twilight');
    if (cardsEl) cardsEl.style.display = 'none';
    if (topEl) topEl.style.display = 'none';
    if (radarsEl) radarsEl.style.display = 'none';
    if (simState) {
      for (const f of simState.fighters) f.stocks = 0;
      simState.projectiles = [];
      fighterVisuals.update(0.016, simState, 1.0);
    }
    lookDevFrozen = true;
    return sceneDirector.setLookDevCamera('environment_vista');
  }

  if (presetId === 'environment_detail') {
    // Match Plate 3: Sunlit Golden-Hour Emerald Pot-o'-Gold Cliffs close/mid detail (puddles, braziers, rainbow)
    switchStageAndMood('emerald_cliffs', 'golden_hour');
    if (cardsEl) cardsEl.style.display = 'none';
    if (topEl) topEl.style.display = 'none';
    if (radarsEl) radarsEl.style.display = 'none';
    if (simState) {
      for (const f of simState.fighters) f.stocks = 0;
      simState.projectiles = [];
      fighterVisuals.update(0.016, simState, 1.0);
    }
    lookDevFrozen = true;
    return sceneDirector.setLookDevCamera('environment_detail');
  }

  if (presetId === 'character_hero') {
    // Match Plate 4: Crisp Hero close-up of St. Nick (Santa Claus) with Candy-Cane Warhammer
    switchStageAndMood('north_pole', 'storm_noir');
    if (cardsEl) cardsEl.style.display = 'none';
    if (topEl) topEl.style.display = 'none';
    if (radarsEl) radarsEl.style.display = 'none';
    simState = createMatchState({
      stageId: 'north_pole',
      stocks: 3,
      hazardsOn: false,
      seed: 104,
      fightersConfig: [
        { slot: 0, fighterId: 'santa', isBot: false, name: 'St. Nick', team: 0 },
        { slot: 1, fighterId: 'bunny', isBot: true, name: 'Hopper', team: 1 },
      ],
    });
    simState.fighters[0].x = 0.0; simState.fighters[0].y = 0.0; simState.fighters[0].prevX = 0; simState.fighters[0].prevY = 0;
    simState.fighters[0].facing = 1; simState.fighters[0].heroFaceCamera = true; simState.fighters[0].snapOrientation = true; simState.fighters[0].clip = 'Idle';
    simState.fighters[1].stocks = 0;
    fighterVisuals.syncRoster(simState.fighters);
    fighterVisuals.update(0.12, simState, 1.0);
    lookDevFrozen = true;
    return sceneDirector.setLookDevCamera('character_hero', { x: 0, y: 0, z: 0 });
  }

  if (presetId === 'character_action_roster') {
    // Match Plate 5: Dark-slate dramatic studio showcase of Hopper, Finnegan & Eros with crisp non-obscuring VFX!
    switchStageAndMood('north_pole', 'storm_noir');
    if (cardsEl) cardsEl.style.display = 'none';
    if (topEl) topEl.style.display = 'none';
    if (radarsEl) radarsEl.style.display = 'none';
    simState = createMatchState({
      stageId: 'north_pole',
      stocks: 3,
      hazardsOn: false,
      seed: 105,
      fightersConfig: [
        { slot: 0, fighterId: 'bunny', isBot: true, name: 'Hopper', team: 0 },
        { slot: 1, fighterId: 'leprechaun', isBot: true, name: 'Finnegan', team: 1 },
        { slot: 2, fighterId: 'cupid', isBot: true, name: 'Eros', team: 2 },
      ],
    });
    const [bunny, lep, cupid] = simState.fighters;
    bunny.x = -1.95; bunny.y = 0.0; bunny.prevX = bunny.x; bunny.prevY = bunny.y; bunny.facing = 1; bunny.heroFaceCamera = true; bunny.snapOrientation = true; bunny.clip = 'Special_Dash';
    lep.x = 0.0; lep.y = 0.0; lep.prevX = lep.x; lep.prevY = lep.y; lep.facing = 1; lep.heroFaceCamera = true; lep.snapOrientation = true; lep.clip = 'Attack_Jab';
    cupid.x = 1.95; cupid.y = 0.0; cupid.prevX = cupid.x; cupid.prevY = cupid.y; cupid.facing = -1; cupid.heroFaceCamera = true; cupid.snapOrientation = true; cupid.clip = 'Special_Cast';
    simState.projectiles = [
      { id: 910, type: 'easter_egg', x: -1.15, y: 1.55, vx: 6, vy: 2, radius: 0.24, vfxHex: '#38BDF8' },
      { id: 911, type: 'gold_coin', x: 0.72, y: 1.38, vx: 5, vy: 1, radius: 0.22, vfxHex: '#FACC15' },
      { id: 912, type: 'heart_arrow', x: 1.15, y: 1.28, vx: -10, vy: 0, radius: 0.22, vfxHex: '#F472B6' },
    ];
    syncFighterVfxPalettes(simState);
    fighterVisuals.syncRoster(simState.fighters);
    fighterVisuals.update(0.18, simState, 1.0);
    vfxDirector.processEvents([
      { type: 'move_swing', slot: 0, fighterId: 'bunny', pos: { x: -2.0, y: 0.45, z: -0.15 }, originPos: { x: -2.0, y: 0.4, z: -0.15 }, facing: 1, slashRadius: 1.55, vfxHex: '#38BDF8', secondaryHex: '#F59E0B' },
      { type: 'move_swing', slot: 1, fighterId: 'leprechaun', pos: { x: 0.1, y: 0.75, z: -0.15 }, originPos: { x: 0.0, y: 0.75, z: -0.15 }, facing: 1, slashRadius: 1.65, vfxHex: '#10B981', secondaryHex: '#FACC15' },
      { type: 'move_swing', slot: 2, fighterId: 'cupid', pos: { x: 1.85, y: 1.0, z: -0.15 }, originPos: { x: 1.95, y: 1.0, z: -0.15 }, facing: -1, slashRadius: 1.55, vfxHex: '#F472B6', secondaryHex: '#FBBF24' },
    ], simState);
    vfxDirector.update(0.04, simState);
    lookDevFrozen = true;
    return sceneDirector.setLookDevCamera('character_action_roster', { x: 0, y: 0, z: 0 });
  }

  if (presetId === 'daytime_combat') {
    // Bright sunlit daytime slash-VFX non-clipping audit (Cottontail Orchard / high_fantasy_day)
    switchStageAndMood('cottontail_orchard', 'high_fantasy_day');
    if (cardsEl) cardsEl.style.display = 'flex';
    if (topEl) topEl.style.display = 'flex';
    if (radarsEl) radarsEl.style.display = 'none';
    simState = createMatchState({
      stageId: 'cottontail_orchard',
      stocks: 3,
      hazardsOn: false,
      seed: 106,
      fightersConfig: [
        { slot: 0, fighterId: 'santa', isBot: false, name: 'St. Nick', team: 0 },
        { slot: 1, fighterId: 'bunny', isBot: true, name: 'Hopper', team: 1 },
      ],
    });
    const [santa, bunny] = simState.fighters;
    santa.x = -1.35; santa.y = 0.0; santa.prevX = santa.x; santa.prevY = santa.y; santa.facing = 1; santa.snapOrientation = true; santa.percent = 54; santa.clip = 'Attack_Heavy';
    bunny.x = 1.45; bunny.y = 0.65; bunny.prevX = bunny.x; bunny.prevY = bunny.y; bunny.facing = -1; bunny.snapOrientation = true; bunny.grounded = false; bunny.percent = 76; bunny.clip = 'Special_Dash';
    syncFighterVfxPalettes(simState);
    fighterVisuals.syncRoster(simState.fighters);
    fighterVisuals.update(0.22, simState, 1.0);
    vfxDirector.processEvents([
      { type: 'move_swing', slot: 0, fighterId: 'santa', pos: { x: -0.25, y: 1.15, z: 0.25 }, originPos: { x: -0.95, y: 1.05, z: 0.2 }, facing: 1, slashRadius: 2.35, vfxHex: '#E11D48', secondaryHex: '#7DD3FC' },
      { type: 'move_swing', slot: 1, fighterId: 'bunny', pos: { x: 0.55, y: 1.1, z: 0.25 }, originPos: { x: 1.15, y: 1.05, z: 0.2 }, facing: -1, slashRadius: 1.95, vfxHex: '#38BDF8', secondaryHex: '#F59E0B' },
    ], simState);
    vfxDirector.update(0.05, simState);
    hud.updateMatchHUD(simState, sceneDirector.camera);
    lookDevFrozen = true;
    return sceneDirector.setLookDevCamera('overall_gameplay');
  }

  return sceneDirector.setLookDevCamera(presetId);
}

window.__GAME_DEBUG__ = {
  getState: () => ({
    sessionMode,
    stageId: stageManager.getCurrentStageId(),
    mood: sceneDirector.getCurrentMood(),
    frame: simState?.frame || 0,
    fighters: (simState?.fighters || []).map((f) => ({
      slot: f.slot,
      fighterId: f.fighterId,
      x: +f.x.toFixed(3),
      y: +f.y.toFixed(3),
      percent: +f.percent.toFixed(1),
      stocks: f.stocks,
      state: f.state,
      clip: f.clip,
    })),
    projectiles: (simState?.projectiles || []).length,
    rollbackStats: rollbackSession ? rollbackSession.getStats() : null,
  }),
  stepFixed: (ticks = 1) => {
    const prevFrozen = lookDevFrozen;
    lookDevFrozen = false;
    for (let i = 0; i < ticks; i++) stepActiveSimulationTick();
    lookDevFrozen = prevFrozen;
    fighterVisuals.update(ticks / SIM_HZ, simState, 1.0);
    return window.__GAME_DEBUG__.getState();
  },
  simulateEpisode: (seed = 7919, maxTicks = 1800) => {
    const stages = Object.keys(STAGES);
    const stageId = stages[Math.abs(seed) % stages.length];
    return runHeadlessEpisode({
      seed,
      maxTicks,
      stageId,
      stocks: 2,
      fighterIds: ['santa', 'bunny', 'leprechaun', 'cupid'],
    });
  },
  getPerfMetrics: () => {
    const timing = fixedEngine.getTimingMetrics();
    return sceneDirector.getPerfSnapshot(timing.fps, timing.p95FrameMs);
  },
  getActionTelemetry: () => {
    const vfxT = vfxDirector.getTelemetry();
    const audT = audioStudio.getTelemetry();
    return {
      clipsPlayed: fighterVisuals.getClipsPlayed(),
      whiffVfxCount: vfxT.whiffVfxCount,
      hitImpactCount: vfxT.hitImpactCount,
      audioEventsCount: audT.audioEventsCount,
      audioUnlocked: audT.unlocked,
    };
  },
  setLookDevCamera: (presetId) => setupLookDevScene(presetId),
  setStage: (stageId) => switchStageAndMood(stageId),
  setMood: (moodName) => {
    sceneDirector.setMood(moodName);
    const stg = STAGES[stageManager.getCurrentStageId()] || STAGES.north_pole;
    hud.setStageLabel(stg.name, moodName);
    return sceneDirector.getCurrentMood();
  },
  startQuickBrawl: (stageId = 'north_pole', fighterId = 'santa') => {
    startLocalMatch({ mode: 'ffa4', fighterId, stageId, stocks: 3, hazardsOn: true });
    return true;
  },
  triggerMidCombatVfx: (moodName = 'high_fantasy_day') => {
    setupLookDevScene('character_action_roster');
    if (moodName) sceneDirector.setMood(moodName);
    return true;
  },
};

// 7. Main 60/120 Hz Render & Fixed-Timestep Loop
function animate(nowMs) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;
  elapsedSec += rawDt;

  const alpha = fixedEngine.step(rawDt, () => {
    stepActiveSimulationTick();
  });

  if (simState) {
    fighterVisuals.update(lookDevFrozen ? 0.0 : rawDt, simState, lookDevFrozen ? 1.0 : alpha);
    stageManager.update(rawDt, simState, elapsedSec);
    vfxDirector.update(lookDevFrozen ? 0.0 : rawDt, simState);
    sceneDirector.updateCamera(simState.fighters, rawDt, simState.stageId);
    audioStudio.updateListener(sceneDirector.camera.position);
    if (!lookDevFrozen) {
      hud.updateMatchHUD(simState, sceneDirector.camera);
    }
  }

  sceneDirector.renderFrame(elapsedSec, rawDt);
  inputController.clearFrameEdges();

  perfHudAccum += rawDt;
  if (perfHudAccum >= 0.45) {
    perfHudAccum = 0;
    const timing = fixedEngine.getTimingMetrics();
    const qt = sceneDirector.getQualityTier();
    hud.setPerfBadge(timing.fps, qt.tier, inputController.getConnectedGamepadCount());
    if (sessionMode === 'online' && rollbackSession) {
      const rs = rollbackSession.getStats();
      hud.setOnlineBadge(
        true,
        `ROOM ${roomManager.roomCode} · ${roomManager.getPingMs()}ms · RB ${rs.rollbackCount}`
      );
    }
  }
}

// 8. Boot Sequence: Preload Draco .glb Models -> Launch Attract Brawl -> Auto-Join ?room=XXXX if present!
async function boot() {
  switchStageAndMood('north_pole');
  await fighterVisuals.preloadAll();
  startAttractBrawl('north_pole');

  // Seamless Share-a-Link Online Room Auto-Join (`?room=NOEL`)!
  const { roomCode, signalUrl } = OnlineRoomManager.parseUrlParams();
  if (roomCode) {
    hud.hideAllMenus();
    roomManager.joinRoom({
      roomCode,
      signalUrl,
      playerName: 'Friend',
      fighterId: hud.getSelections().fighterId || 'bunny',
    }).catch((err) => {
      console.warn('[AutoJoin] Could not auto-join room:', err);
      hud.showTitle();
      hud.showBanner(`ROOM ${roomCode} UNAVAILABLE`, 1800, '#ef4444');
    });
  }

  requestAnimationFrame(animate);
}

boot();
