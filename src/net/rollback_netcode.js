/**
 * Season's Beatings — GGPO Deterministic Rollback Engine + Zero-Config Online Room Manager
 *
 * `RollbackSession`: 100% pure deterministic ES class (runs identically in Node tests and Browser!).
 * `OnlineRoomManager`: Browser multiplayer coordinator supporting:
 *   1. Default Zero-Backend GitHub Pages Mode via PeerJS WebRTC DataChannels (`reliable: false`)
 *      with public STUN servers, 4-letter holiday room codes, share-a-link `?room=CODE`, and
 *      2-to-4 player star/P2P topology.
 *   2. Optional Custom Server Mode (`?signal=wss://...`) connecting to `server/signaling-server.mjs`
 *      for WebRTC signaling + automatic WebSocket relay fallback if ICE fails.
 */

import { MAX_ROLLBACK_FRAMES, MAX_PLAYERS, FIGHTERS } from '../core/contracts.js';
import { cloneSimState, computeStateChecksum } from '../math/smash_physics.js';
import { stepSimulation, computeBotInput } from '../gameplay/simulation.js';

// ---------------------------------------------------------------------------
// 1. Pure Deterministic GGPO Rollback Engine (`RollbackSession`)
// ---------------------------------------------------------------------------

export class RollbackSession {
  constructor({
    initialState,
    localSlot = 0,
    playerSlots = null,
    inputDelay = 1,
    maxRollbackFrames = MAX_ROLLBACK_FRAMES,
    stepFn = stepSimulation,
    redundancyFrames = 4,
  }) {
    if (!initialState) {
      throw new Error('RollbackSession requires an initialState');
    }

    this.state = cloneSimState(initialState);
    this.localSlot = localSlot;
    this.inputDelay = Math.max(0, inputDelay | 0);
    this.maxRollbackFrames = Math.max(1, maxRollbackFrames | 0);
    this.stepFn = stepFn;
    this.redundancyFrames = Math.max(1, Math.min(8, redundancyFrames | 0));

    // Slots controlled by human/network inputs (other fighters with isBot=true run deterministic AI)
    if (Array.isArray(playerSlots) && playerSlots.length > 0) {
      this.playerSlots = playerSlots.slice().sort((a, b) => a - b);
    } else {
      this.playerSlots = this.state.fighters.map((f) => f.slot).sort((a, b) => a - b);
    }
    this.playerSlotSet = new Set(this.playerSlots);

    this.currentFrame = this.state.frame | 0;
    this.confirmedFrame = this.currentFrame;

    // Ring-buffer style snapshot map keyed by frame
    this.snapshots = new Map();
    this.snapshots.set(this.currentFrame, cloneSimState(this.state));

    // Per-slot authoritative confirmed inputs & predicted inputs actually used during sim
    this.confirmedInputs = new Map();
    this.predictedInputs = new Map();
    this.lastKnownInput = new Map();
    this.lastConfirmedFrameBySlot = new Map();

    for (const slot of this.playerSlots) {
      const confMap = new Map();
      const predMap = new Map();
      // Pre-seed startup input-delay frames with neutral (0) identically on every peer
      for (let f = this.currentFrame; f < this.currentFrame + this.inputDelay; f++) {
        confMap.set(f, 0);
      }
      this.confirmedInputs.set(slot, confMap);
      this.predictedInputs.set(slot, predMap);
      this.lastKnownInput.set(slot, 0);
      this.lastConfirmedFrameBySlot.set(slot, this.currentFrame + this.inputDelay - 1);
    }

    // Track confirmed checksums for zero-false-positive desync detection
    this.confirmedChecksums = new Map();
    this.confirmedChecksums.set(this.currentFrame, computeStateChecksum(this.state));

    // Track highest frame whose events have already been emitted (prevents double VFX/audio on rollback!)
    this.highestEmittedFrame = this.currentFrame - 1;

    // Telemetry
    this.rollbackCount = 0;
    this.maxRollbackDepth = 0;
    this.totalResimFrames = 0;
    this.predictionHits = 0;
    this.predictionMisses = 0;
    this.desyncDetected = false;
    this.desyncFrame = -1;
  }

  /**
   * Builds the input map for a given frame `f` using confirmed inputs where available
   * and GGPO repeat-last-known-input prediction for missing remote inputs.
   */
  _resolveFrameInputs(frame, stateForBots) {
    const inputsBySlot = {};

    for (const slot of this.playerSlots) {
      const confMap = this.confirmedInputs.get(slot);
      let bits;
      if (confMap && confMap.has(frame)) {
        bits = confMap.get(frame);
      } else {
        // GGPO prediction: repeat most recent confirmed input at or before `frame`
        bits = this._predictInputForSlot(slot, frame);
      }
      inputsBySlot[slot] = bits;
      this.predictedInputs.get(slot).set(frame, bits);
    }

    // Any extra AI-controlled fighters not in `playerSlots` compute pure deterministic bot inputs
    if (stateForBots && Array.isArray(stateForBots.fighters)) {
      for (let i = 0; i < stateForBots.fighters.length; i++) {
        const f = stateForBots.fighters[i];
        if (!this.playerSlotSet.has(f.slot) && f.isBot) {
          inputsBySlot[f.slot] = computeBotInput(stateForBots, f.slot);
        }
      }
    }

    return inputsBySlot;
  }

  _predictInputForSlot(slot, frame) {
    const confMap = this.confirmedInputs.get(slot);
    if (confMap) {
      // Walk backward up to maxRollbackFrames+4 to find the closest confirmed frame <= frame
      for (let probe = frame - 1; probe >= Math.max(0, frame - this.maxRollbackFrames - 6); probe--) {
        if (confMap.has(probe)) return confMap.get(probe);
      }
    }
    return this.lastKnownInput.get(slot) || 0;
  }

  _advanceConfirmedFrame() {
    while (this.confirmedFrame < this.currentFrame) {
      let allConfirmed = true;
      for (const slot of this.playerSlots) {
        const confMap = this.confirmedInputs.get(slot);
        if (!confMap || !confMap.has(this.confirmedFrame)) {
          allConfirmed = false;
          break;
        }
      }
      if (!allConfirmed) break;
      this.confirmedFrame += 1;
      const snap = this.snapshots.get(this.confirmedFrame);
      if (snap) {
        this.confirmedChecksums.set(this.confirmedFrame, computeStateChecksum(snap));
      }
    }
  }

  _pruneHistory() {
    const minKeep = Math.max(0, Math.min(this.confirmedFrame - 2, this.currentFrame - this.maxRollbackFrames - 8));
    if (minKeep <= 0) return;

    for (const frameKey of this.snapshots.keys()) {
      if (frameKey < minKeep) this.snapshots.delete(frameKey);
    }
    for (const frameKey of this.confirmedChecksums.keys()) {
      if (frameKey < minKeep) this.confirmedChecksums.delete(frameKey);
    }
    for (const slot of this.playerSlots) {
      const confMap = this.confirmedInputs.get(slot);
      const predMap = this.predictedInputs.get(slot);
      for (const f of confMap.keys()) {
        if (f < minKeep) confMap.delete(f);
      }
      for (const f of predMap.keys()) {
        if (f < minKeep) predMap.delete(f);
      }
    }
  }

  /**
   * Restores the deterministic snapshot at `targetFrame` and silently re-simulates forward
   * to `this.currentFrame` using the updated authoritative inputs (zero duplicate VFX/audio!).
   */
  _rollbackAndResimulate(targetFrame) {
    const minAvailable = Math.max(0, this.currentFrame - this.maxRollbackFrames);
    let startFrame = Math.max(targetFrame, minAvailable);

    // Find closest available snapshot at or before startFrame
    while (startFrame > 0 && !this.snapshots.has(startFrame)) {
      startFrame -= 1;
    }
    const snap = this.snapshots.get(startFrame);
    if (!snap) return 0;

    const endFrame = this.currentFrame;
    if (startFrame >= endFrame) return 0;

    this.state = cloneSimState(snap);

    for (let f = startFrame; f < endFrame; f++) {
      const frameInputs = this._resolveFrameInputs(f, this.state);
      // Silent re-simulation (`eventSink = null`) so rollback never double-fires audio/VFX!
      this.stepFn(this.state, frameInputs, null);
      this.snapshots.set(this.state.frame, cloneSimState(this.state));
    }

    const depth = endFrame - startFrame;
    this.rollbackCount += 1;
    if (depth > this.maxRollbackDepth) this.maxRollbackDepth = depth;
    this.totalResimFrames += depth;

    this._advanceConfirmedFrame();
    return depth;
  }

  /**
   * Advances local simulation by one 60 Hz frame, records local input (with `inputDelay`),
   * and produces a compact 4-frame-redundant packet ready to send over WebRTC DataChannel.
   */
  advanceLocalFrame(rawLocalInputBits = 0, eventSink = null) {
    const cleanBits = rawLocalInputBits & 0xffff;
    const inputFrame = this.currentFrame + this.inputDelay;

    const localConf = this.confirmedInputs.get(this.localSlot);
    if (localConf) {
      localConf.set(inputFrame, cleanBits);
    }
    this.lastKnownInput.set(this.localSlot, cleanBits);
    this.lastConfirmedFrameBySlot.set(this.localSlot, Math.max(this.lastConfirmedFrameBySlot.get(this.localSlot) || -1, inputFrame));

    // Ensure pre-step snapshot exists
    if (!this.snapshots.has(this.currentFrame)) {
      this.snapshots.set(this.currentFrame, cloneSimState(this.state));
    }

    const frameToStep = this.currentFrame;
    const frameInputs = this._resolveFrameInputs(frameToStep, this.state);

    // Emit live events only once per frontier frame (never re-fired by rollback!)
    const shouldEmit = frameToStep > this.highestEmittedFrame;
    this.stepFn(this.state, frameInputs, shouldEmit ? eventSink : null);
    if (shouldEmit) this.highestEmittedFrame = frameToStep;

    this.currentFrame = this.state.frame;
    this.snapshots.set(this.currentFrame, cloneSimState(this.state));

    this._advanceConfirmedFrame();
    this._pruneHistory();

    // Build compact redundant input bundle (4 recent 16-bit masks survive up to 3 dropped packets!)
    const packedInputs = [];
    for (let i = 0; i < this.redundancyFrames; i++) {
      const f = inputFrame - i;
      if (f < 0) break;
      packedInputs.push(localConf && localConf.has(f) ? localConf.get(f) : 0);
    }

    const currentChecksum = computeStateChecksum(this.state);
    const confirmedChecksum = this.confirmedChecksums.get(this.confirmedFrame) ?? currentChecksum;

    const packet = {
      type: 'input',
      frame: inputFrame,
      slot: this.localSlot,
      inputs: packedInputs,
      checksum: currentChecksum,
      confirmedFrame: this.confirmedFrame,
      confirmedChecksum,
    };

    return {
      frame: this.currentFrame,
      confirmedFrame: this.confirmedFrame,
      packet,
      checksum: currentChecksum,
    };
  }

  /**
   * Ingests a remote compact input packet `{ frame, slot, inputs: [mask(f), mask(f-1), ...], checksum }`.
   * Automatically triggers rollback & fast-forward re-simulation whenever late remote input
   * diverges from the previously predicted input!
   */
  receiveRemoteInput(packet) {
    if (!packet || typeof packet.slot !== 'number' || !Array.isArray(packet.inputs)) {
      return { rolledBack: false, rollbackDepth: 0, confirmedFrame: this.confirmedFrame, desyncDetected: this.desyncDetected };
    }
    const slot = packet.slot | 0;
    if (slot === this.localSlot || !this.confirmedInputs.has(slot)) {
      return { rolledBack: false, rollbackDepth: 0, confirmedFrame: this.confirmedFrame, desyncDetected: this.desyncDetected };
    }

    const confMap = this.confirmedInputs.get(slot);
    const predMap = this.predictedInputs.get(slot);
    let earliestMispredict = Infinity;

    for (let i = 0; i < packet.inputs.length; i++) {
      const f = (packet.frame | 0) - i;
      if (f < 0) continue;
      const bits = packet.inputs[i] & 0xffff;

      if (!confMap.has(f)) {
        confMap.set(f, bits);
        const prevLatest = this.lastConfirmedFrameBySlot.get(slot) ?? -1;
        if (f >= prevLatest) {
          this.lastConfirmedFrameBySlot.set(slot, f);
          this.lastKnownInput.set(slot, bits);
        }

        // Did we already simulate frame `f` with a different predicted input?
        if (f < this.currentFrame && predMap.has(f)) {
          const usedBits = predMap.get(f);
          if (usedBits !== bits) {
            this.predictionMisses += 1;
            if (f < earliestMispredict) earliestMispredict = f;
          } else {
            this.predictionHits += 1;
          }
        }
      }
    }

    let rollbackDepth = 0;
    if (earliestMispredict !== Infinity) {
      rollbackDepth = this._rollbackAndResimulate(earliestMispredict);
    } else {
      this._advanceConfirmedFrame();
    }

    // Verify confirmed checksum parity (zero false positives)
    if (
      typeof packet.confirmedFrame === 'number' &&
      typeof packet.confirmedChecksum === 'number' &&
      packet.confirmedFrame <= this.confirmedFrame &&
      this.confirmedChecksums.has(packet.confirmedFrame)
    ) {
      const localHash = this.confirmedChecksums.get(packet.confirmedFrame);
      if (localHash !== (packet.confirmedChecksum >>> 0)) {
        this.desyncDetected = true;
        this.desyncFrame = packet.confirmedFrame;
      }
    }

    this._pruneHistory();

    return {
      rolledBack: rollbackDepth > 0,
      rollbackDepth,
      confirmedFrame: this.confirmedFrame,
      desyncDetected: this.desyncDetected,
    };
  }

  getState() {
    return this.state;
  }

  getChecksum() {
    return computeStateChecksum(this.state);
  }

  getStats() {
    return {
      frame: this.currentFrame,
      confirmedFrame: this.confirmedFrame,
      rollbackCount: this.rollbackCount,
      maxRollbackDepth: this.maxRollbackDepth,
      totalResimFrames: this.totalResimFrames,
      predictionHits: this.predictionHits,
      predictionMisses: this.predictionMisses,
      desyncDetected: this.desyncDetected,
      desyncFrame: this.desyncFrame,
    };
  }
}

// ---------------------------------------------------------------------------
// 2. Holiday Room Codes & Browser Online Room Manager (PeerJS + WS Relay)
// ---------------------------------------------------------------------------

const HOLIDAY_CODES = [
  'NOEL', 'GIFT', 'GOLD', 'LOVE', 'SNOW', 'BELL', 'STAR', 'TREE',
  'YULE', 'HOPE', 'MINT', 'SLED', 'WISH', 'PINE', 'GLOW', 'CANE',
  'ROSE', 'HARE', 'LUCK', 'HALO',
];

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export function generateHolidayRoomCode(seedOffset = null) {
  const idx = seedOffset !== null
    ? Math.abs(seedOffset | 0) % HOLIDAY_CODES.length
    : Math.floor(Math.random() * HOLIDAY_CODES.length);
  return HOLIDAY_CODES[idx];
}

export function sanitizeRoomCode(raw) {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return cleaned || generateHolidayRoomCode();
}

export class OnlineRoomManager {
  constructor({
    onStatus = () => {},
    onLobbyUpdate = () => {},
    onStartMatch = () => {},
    onInputPacket = () => {},
  } = {}) {
    this.onStatus = onStatus;
    this.onLobbyUpdate = onLobbyUpdate;
    this.onStartMatch = onStartMatch;
    this.onInputPacket = onInputPacket;

    this.mode = 'offline'; // 'offline' | 'peerjs' | 'ws_signal'
    this.role = 'none';    // 'none' | 'host' | 'client'
    this.connectionState = 'disconnected'; // 'disconnected' | 'connecting' | 'lobby' | 'playing' | 'error'
    this.roomCode = '';
    this.signalUrl = '';
    this.localSlot = 0;
    this.localPeerId = '';

    // PeerJS connections (slot -> DataConnection) or single host connection on client
    this.peer = null;
    this.hostConn = null;
    this.clientConns = new Map(); // slot -> { conn, peerId }

    // Optional Custom WebSocket Signaling + WebRTC + Relay Fallback
    this.ws = null;
    this.rtcPeers = new Map(); // peerId -> { pc, dc, ready }
    this.useWsRelayFallback = false;

    // Lobby State
    this.lobbyData = {
      roomCode: '',
      stageId: 'north_pole',
      stocks: 3,
      hazardsOn: true,
      players: [],
    };

    // Ping measurement
    this._pingMs = 0;
    this._pingTimer = null;
  }

  _setStatus(text, state = this.connectionState) {
    this.connectionState = state;
    this.onStatus(text, state);
  }

  getPingMs() {
    return Math.round(this._pingMs);
  }

  getInviteUrl(code = this.roomCode) {
    const cleanCode = sanitizeRoomCode(code || this.roomCode);
    if (typeof window === 'undefined' || !window.location) {
      return `?room=${cleanCode}`;
    }
    const base = `${window.location.origin}${window.location.pathname}`;
    const signalPart = this.signalUrl ? `&signal=${encodeURIComponent(this.signalUrl)}` : '';
    return `${base}?room=${encodeURIComponent(cleanCode)}${signalPart}`;
  }

  static parseUrlParams() {
    if (typeof window === 'undefined' || !window.location) {
      return { roomCode: '', signalUrl: '' };
    }
    const params = new URLSearchParams(window.location.search);
    return {
      roomCode: params.get('room') ? sanitizeRoomCode(params.get('room')) : '',
      signalUrl: params.get('signal') || '',
    };
  }

  /**
   * Hosts a 2-to-4 player online room.
   * Default (GitHub Pages zero-backend): PeerJS WebRTC DataChannel (`sb-room-<CODE>`).
   * Custom server: WebSocket signaling (`signalUrl`) with automatic relay fallback.
   */
  async hostRoom({
    roomCode = '',
    signalUrl = '',
    playerName = 'Host',
    fighterId = 'santa',
    stageId = 'north_pole',
    stocks = 3,
    hazardsOn = true,
  } = {}) {
    this.disconnect();
    this.role = 'host';
    this.localSlot = 0;
    this.roomCode = sanitizeRoomCode(roomCode || generateHolidayRoomCode());
    this.signalUrl = signalUrl || '';

    this.lobbyData = {
      roomCode: this.roomCode,
      stageId,
      stocks,
      hazardsOn,
      players: [
        {
          slot: 0,
          name: playerName || 'Host',
          fighterId: FIGHTERS[fighterId] ? fighterId : 'santa',
          isBot: false,
          ready: true,
          connected: true,
          peerId: 'host',
        },
      ],
    };

    if (this.signalUrl) {
      return this._connectCustomSignalServer({ isHost: true, playerName, fighterId });
    }
    return this._hostWithPeerJS();
  }

  /**
   * Joins an existing room by 4-letter holiday code.
   */
  async joinRoom({
    roomCode,
    signalUrl = '',
    playerName = 'Challenger',
    fighterId = 'bunny',
  } = {}) {
    this.disconnect();
    this.role = 'client';
    this.roomCode = sanitizeRoomCode(roomCode);
    this.signalUrl = signalUrl || '';
    this._pendingJoinProfile = {
      name: playerName || 'Challenger',
      fighterId: FIGHTERS[fighterId] ? fighterId : 'bunny',
    };

    if (this.signalUrl) {
      return this._connectCustomSignalServer({ isHost: false, playerName, fighterId });
    }
    return this._joinWithPeerJS();
  }

  // -------------------------------------------------------------------------
  // Default Mode: GitHub Pages Zero-Backend PeerJS WebRTC DataChannels
  // -------------------------------------------------------------------------

  _hostWithPeerJS(attempt = 0) {
    this.mode = 'peerjs';
    const PeerCtor = typeof window !== 'undefined' ? window.Peer : null;
    if (!PeerCtor) {
      this._setStatus('PeerJS CDN unavailable — offline mode active', 'error');
      return Promise.reject(new Error('window.Peer not loaded'));
    }

    const peerId = `sb-room-${this.roomCode}`;
    this._setStatus(`Opening holiday room ${this.roomCode}...`, 'connecting');

    return new Promise((resolve, reject) => {
      const peer = new PeerCtor(peerId, {
        debug: 0,
        config: { iceServers: DEFAULT_ICE_SERVERS },
      });
      this.peer = peer;

      peer.on('open', (id) => {
        this.localPeerId = id;
        this._setStatus(`Room ${this.roomCode} open! Share invite link.`, 'lobby');
        this.onLobbyUpdate(this._cloneLobby());
        this._startPingLoop();
        resolve({ roomCode: this.roomCode, inviteUrl: this.getInviteUrl(), slot: 0 });
      });

      peer.on('connection', (conn) => {
        this._attachHostPeerConnection(conn);
      });

      peer.on('error', (err) => {
        if (err && err.type === 'unavailable-id' && attempt < 4) {
          // Room code already active on public PeerJS broker — pick a fresh holiday code cleanly!
          peer.destroy();
          this.roomCode = `${generateHolidayRoomCode()}${(Math.floor(Math.random() * 9) + 1)}`;
          this.lobbyData.roomCode = this.roomCode;
          this._hostWithPeerJS(attempt + 1).then(resolve, reject);
          return;
        }
        this._setStatus(`Connection error: ${err?.message || err?.type || 'unknown'}`, 'error');
        reject(err);
      });
    });
  }

  _attachHostPeerConnection(conn) {
    conn.on('open', () => {
      // Assign next available slot (1..3)
      const usedSlots = new Set(this.lobbyData.players.map((p) => p.slot));
      let assignedSlot = -1;
      for (let s = 1; s < MAX_PLAYERS; s++) {
        if (!usedSlots.has(s)) {
          assignedSlot = s;
          break;
        }
      }
      if (assignedSlot === -1) {
        conn.send({ type: 'room_full' });
        setTimeout(() => conn.close(), 100);
        return;
      }

      this.clientConns.set(assignedSlot, { conn, peerId: conn.peer });
      this.lobbyData.players.push({
        slot: assignedSlot,
        name: `Player ${assignedSlot + 1}`,
        fighterId: ['santa', 'bunny', 'leprechaun', 'cupid'][assignedSlot % 4],
        isBot: false,
        ready: true,
        connected: true,
        peerId: conn.peer,
      });
      this.lobbyData.players.sort((a, b) => a.slot - b.slot);

      conn.send({ type: 'welcome', slot: assignedSlot, lobbyData: this.lobbyData });
      this._broadcastLobby();
      this._setStatus(`Player ${assignedSlot + 1} joined room ${this.roomCode}!`, 'lobby');
    });

    conn.on('data', (msg) => this._handleHostInboundMessage(msg, conn));

    conn.on('close', () => {
      for (const [slot, entry] of this.clientConns.entries()) {
        if (entry.conn === conn) {
          this.clientConns.delete(slot);
          this.lobbyData.players = this.lobbyData.players.filter((p) => p.slot !== slot);
          this._broadcastLobby();
          this._setStatus(`Player ${slot + 1} disconnected`, this.connectionState);
          break;
        }
      }
    });
  }

  _joinWithPeerJS() {
    this.mode = 'peerjs';
    const PeerCtor = typeof window !== 'undefined' ? window.Peer : null;
    if (!PeerCtor) {
      this._setStatus('PeerJS CDN unavailable — offline mode active', 'error');
      return Promise.reject(new Error('window.Peer not loaded'));
    }

    const hostPeerId = `sb-room-${this.roomCode}`;
    this._setStatus(`Joining room ${this.roomCode}...`, 'connecting');

    return new Promise((resolve, reject) => {
      const peer = new PeerCtor(undefined, {
        debug: 0,
        config: { iceServers: DEFAULT_ICE_SERVERS },
      });
      this.peer = peer;

      let settled = false;
      const timeoutId = setTimeout(() => {
        if (!settled) {
          settled = true;
          this._setStatus(`Room ${this.roomCode} timed out`, 'error');
          reject(new Error('Room join timeout'));
        }
      }, 12000);

      peer.on('open', (id) => {
        this.localPeerId = id;
        // Unreliable unordered WebRTC DataChannel for zero head-of-line blocking rollback!
        const conn = peer.connect(hostPeerId, { reliable: false, serialization: 'json' });
        this.hostConn = conn;

        conn.on('open', () => {
          conn.send({
            type: 'join_profile',
            name: this._pendingJoinProfile?.name || 'Challenger',
            fighterId: this._pendingJoinProfile?.fighterId || 'bunny',
          });
          this._startPingLoop();
        });

        conn.on('data', (msg) => {
          if (msg && msg.type === 'welcome' && !settled) {
            settled = true;
            clearTimeout(timeoutId);
            this.localSlot = msg.slot;
            this.lobbyData = msg.lobbyData || this.lobbyData;
            this._setStatus(`Connected to room ${this.roomCode} (P${this.localSlot + 1})`, 'lobby');
            this.onLobbyUpdate(this._cloneLobby());
            resolve({ roomCode: this.roomCode, slot: this.localSlot });
            return;
          }
          if (msg && msg.type === 'room_full' && !settled) {
            settled = true;
            clearTimeout(timeoutId);
            this._setStatus(`Room ${this.roomCode} is full (4/4)`, 'error');
            reject(new Error('Room full'));
            return;
          }
          this._handleClientInboundMessage(msg);
        });

        conn.on('close', () => {
          this._setStatus('Disconnected from host', 'disconnected');
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeoutId);
          this._setStatus(`Could not reach room ${this.roomCode}`, 'error');
          reject(err);
        }
      });
    });
  }

  // -------------------------------------------------------------------------
  // Optional Custom Server Mode (`?signal=wss://...` -> signaling-server.mjs)
  // -------------------------------------------------------------------------

  _connectCustomSignalServer({ isHost, playerName, fighterId }) {
    this.mode = 'ws_signal';
    if (typeof WebSocket === 'undefined') {
      return Promise.reject(new Error('WebSocket unavailable'));
    }
    this._setStatus(`Connecting to signaling server for ${this.roomCode}...`, 'connecting');

    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.signalUrl);
      this.ws = ws;
      this.useWsRelayFallback = false;

      let settled = false;
      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({
          type: isHost ? 'host_room' : 'join_room',
          roomCode: this.roomCode,
          profile: { name: playerName, fighterId },
        }));
      });

      ws.addEventListener('message', (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }

        if (msg.type === 'room_joined') {
          this.localSlot = msg.slot;
          this.localPeerId = msg.peerId;
          if (!isHost && msg.hostPeerId) {
            this._initiateWebRtcToPeer(msg.hostPeerId, true);
          }
          if (msg.lobbyData) this.lobbyData = msg.lobbyData;
          this._setStatus(`Joined room ${this.roomCode} (P${this.localSlot + 1})`, 'lobby');
          this.onLobbyUpdate(this._cloneLobby());
          this._startPingLoop();
          if (!settled) {
            settled = true;
            resolve({ roomCode: this.roomCode, inviteUrl: this.getInviteUrl(), slot: this.localSlot });
          }
        } else if (msg.type === 'peer_joined' && isHost) {
          this.lobbyData.players.push({
            slot: msg.slot,
            name: msg.profile?.name || `Player ${msg.slot + 1}`,
            fighterId: FIGHTERS[msg.profile?.fighterId] ? msg.profile.fighterId : 'bunny',
            isBot: false,
            ready: true,
            connected: true,
            peerId: msg.peerId,
          });
          this.lobbyData.players.sort((a, b) => a.slot - b.slot);
          this._broadcastLobby();
        } else if (msg.type === 'peer_left' && isHost) {
          this.lobbyData.players = this.lobbyData.players.filter((p) => p.peerId !== msg.peerId);
          this.rtcPeers.delete(msg.peerId);
          this._broadcastLobby();
        } else if (msg.type === 'signal') {
          this._handleWebRtcSignal(msg);
        } else if (msg.type === 'relay' && msg.payload) {
          if (this.role === 'host') this._handleHostInboundMessage(msg.payload, null, msg.fromPeerId);
          else this._handleClientInboundMessage(msg.payload);
        } else if (msg.type === 'error') {
          this._setStatus(msg.message || 'Signaling error', 'error');
          if (!settled) {
            settled = true;
            reject(new Error(msg.message || 'Signaling error'));
          }
        }
      });

      ws.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          this._setStatus('Signaling server unreachable', 'error');
          reject(new Error('WebSocket connection error'));
        }
      });
    });
  }

  _initiateWebRtcToPeer(targetPeerId, createOffer) {
    if (typeof RTCPeerConnection === 'undefined') {
      this.useWsRelayFallback = true;
      return null;
    }
    const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
    const entry = { pc, dc: null, ready: false };
    this.rtcPeers.set(targetPeerId, entry);

    const wireDataChannel = (dc) => {
      entry.dc = dc;
      dc.onopen = () => {
        entry.ready = true;
      };
      dc.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (this.role === 'host') this._handleHostInboundMessage(payload, null, targetPeerId);
          else this._handleClientInboundMessage(payload);
        } catch {
          // ignore malformed frames
        }
      };
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.ws && this.ws.readyState === 1) {
        this.ws.send(JSON.stringify({
          type: 'signal',
          roomCode: this.roomCode,
          targetPeerId,
          signal: { candidate: ev.candidate },
        }));
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
        entry.ready = false;
        this.useWsRelayFallback = true;
      }
    };

    if (createOffer) {
      const dc = pc.createDataChannel('sb-rollback', { ordered: false, maxRetransmits: 0 });
      wireDataChannel(dc);
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer).then(() => offer))
        .then((offer) => {
          if (this.ws && this.ws.readyState === 1) {
            this.ws.send(JSON.stringify({
              type: 'signal',
              roomCode: this.roomCode,
              targetPeerId,
              signal: { sdp: offer },
            }));
          }
        })
        .catch(() => {
          this.useWsRelayFallback = true;
        });

      // Automatic relay fallback if direct ICE doesn't connect within 3.5s
      setTimeout(() => {
        if (!entry.ready) this.useWsRelayFallback = true;
      }, 3500);
    } else {
      pc.ondatachannel = (ev) => wireDataChannel(ev.channel);
    }

    return entry;
  }

  async _handleWebRtcSignal(msg) {
    const fromId = msg.fromPeerId;
    let entry = this.rtcPeers.get(fromId);
    if (!entry) {
      entry = this._initiateWebRtcToPeer(fromId, false);
      if (!entry) return;
    }
    const { pc } = entry;
    try {
      if (msg.signal?.sdp) {
        await pc.setRemoteDescription(msg.signal.sdp);
        if (msg.signal.sdp.type === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (this.ws && this.ws.readyState === 1) {
            this.ws.send(JSON.stringify({
              type: 'signal',
              roomCode: this.roomCode,
              targetPeerId: fromId,
              signal: { sdp: answer },
            }));
          }
        }
      } else if (msg.signal?.candidate) {
        await pc.addIceCandidate(msg.signal.candidate);
      }
    } catch {
      this.useWsRelayFallback = true;
    }
  }

  // -------------------------------------------------------------------------
  // Message Dispatch, Lobby Updates, Match Start & Compact Input Forwarding
  // -------------------------------------------------------------------------

  _handleHostInboundMessage(msg, senderConn, senderPeerId = null) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'input') {
      // Forward compact rollback input packet to all OTHER connected players (star topology for 3-4P)
      this._broadcastToClients(msg, senderConn, senderPeerId);
      this.onInputPacket(msg);
    } else if (msg.type === 'join_profile' || msg.type === 'update_selection') {
      const player = this.lobbyData.players.find(
        (p) => (senderConn && p.peerId === senderConn.peer) || (senderPeerId && p.peerId === senderPeerId) || p.slot === msg.slot
      );
      if (player) {
        if (msg.name) player.name = String(msg.name).slice(0, 16);
        if (msg.fighterId && FIGHTERS[msg.fighterId]) player.fighterId = msg.fighterId;
        if (typeof msg.ready === 'boolean') player.ready = msg.ready;
        this._broadcastLobby();
      }
    } else if (msg.type === 'ping') {
      const pong = { type: 'pong', t: msg.t };
      if (senderConn && senderConn.open) senderConn.send(pong);
      else this._sendWsRelay(pong, senderPeerId);
    } else if (msg.type === 'pong' && typeof msg.t === 'number') {
      const rtt = Math.max(0, this._nowMs() - msg.t);
      this._pingMs = this._pingMs === 0 ? rtt : this._pingMs * 0.7 + rtt * 0.3;
    }
  }

  _handleClientInboundMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'input') {
      this.onInputPacket(msg);
    } else if (msg.type === 'lobby' && msg.lobbyData) {
      this.lobbyData = msg.lobbyData;
      this.onLobbyUpdate(this._cloneLobby());
    } else if (msg.type === 'start_match' && msg.matchConfig) {
      this._setStatus('Match in progress!', 'playing');
      this.onStartMatch(msg.matchConfig);
    } else if (msg.type === 'ping') {
      this._sendToHost({ type: 'pong', t: msg.t });
    } else if (msg.type === 'pong' && typeof msg.t === 'number') {
      const rtt = Math.max(0, this._nowMs() - msg.t);
      this._pingMs = this._pingMs === 0 ? rtt : this._pingMs * 0.7 + rtt * 0.3;
    }
  }

  updateSelection({ fighterId, stageId, stocks, hazardsOn, ready, name } = {}) {
    if (this.role === 'host') {
      const hostPlayer = this.lobbyData.players.find((p) => p.slot === 0);
      if (hostPlayer) {
        if (fighterId && FIGHTERS[fighterId]) hostPlayer.fighterId = fighterId;
        if (name) hostPlayer.name = String(name).slice(0, 16);
        if (typeof ready === 'boolean') hostPlayer.ready = ready;
      }
      if (stageId) this.lobbyData.stageId = stageId;
      if (typeof stocks === 'number') this.lobbyData.stocks = stocks;
      if (typeof hazardsOn === 'boolean') this.lobbyData.hazardsOn = hazardsOn;
      this._broadcastLobby();
    } else if (this.role === 'client') {
      this._sendToHost({
        type: 'update_selection',
        slot: this.localSlot,
        fighterId,
        ready,
        name,
      });
    }
  }

  startMatch({
    stageId = this.lobbyData.stageId,
    stocks = this.lobbyData.stocks,
    hazardsOn = this.lobbyData.hazardsOn,
    seed = null,
    fillBotsTo = 0,
  } = {}) {
    if (this.role !== 'host') return null;

    const matchSeed = seed !== null ? (seed | 0) : ((Date.now() & 0x7fffffff) || 1337);
    const fightersConfig = this.lobbyData.players.map((p) => ({
      slot: p.slot,
      fighterId: p.fighterId,
      isBot: Boolean(p.isBot),
      name: p.name,
      team: p.slot,
    }));

    // Optionally fill extra bot slots if requested
    const botRoster = ['santa', 'bunny', 'leprechaun', 'cupid'];
    for (let s = 0; s < Math.min(MAX_PLAYERS, fillBotsTo); s++) {
      if (!fightersConfig.some((f) => f.slot === s)) {
        const fid = botRoster[s % botRoster.length];
        fightersConfig.push({
          slot: s,
          fighterId: fid,
          isBot: true,
          name: `${FIGHTERS[fid].shortName} CPU`,
          team: s,
        });
      }
    }
    fightersConfig.sort((a, b) => a.slot - b.slot);

    const matchConfig = {
      roomCode: this.roomCode,
      stageId,
      stocks,
      hazardsOn,
      seed: matchSeed,
      fightersConfig,
      humanSlots: this.lobbyData.players.map((p) => p.slot),
    };

    this._broadcastToClients({ type: 'start_match', matchConfig });
    this._setStatus('Match in progress!', 'playing');
    this.onStartMatch(matchConfig);
    return matchConfig;
  }

  sendInputPacket(pkt) {
    if (!pkt) return;
    if (this.role === 'host') {
      this._broadcastToClients(pkt);
    } else if (this.role === 'client') {
      this._sendToHost(pkt);
    }
  }

  _broadcastLobby() {
    const snap = this._cloneLobby();
    this.onLobbyUpdate(snap);
    this._broadcastToClients({ type: 'lobby', lobbyData: snap });
  }

  _broadcastToClients(payload, excludeConn = null, excludePeerId = null) {
    if (this.mode === 'peerjs') {
      for (const { conn } of this.clientConns.values()) {
        if (conn && conn.open && conn !== excludeConn) {
          conn.send(payload);
        }
      }
    } else if (this.mode === 'ws_signal') {
      let sentDirect = false;
      if (!this.useWsRelayFallback && this.rtcPeers.size > 0) {
        const raw = JSON.stringify(payload);
        sentDirect = true;
        for (const [peerId, entry] of this.rtcPeers.entries()) {
          if (peerId === excludePeerId) continue;
          if (entry.ready && entry.dc && entry.dc.readyState === 'open') {
            entry.dc.send(raw);
          } else {
            sentDirect = false;
          }
        }
      }
      if (!sentDirect) {
        this._sendWsRelay(payload, null, excludePeerId);
      }
    }
  }

  _sendToHost(payload) {
    if (this.mode === 'peerjs') {
      if (this.hostConn && this.hostConn.open) {
        this.hostConn.send(payload);
      }
    } else if (this.mode === 'ws_signal') {
      if (!this.useWsRelayFallback) {
        for (const entry of this.rtcPeers.values()) {
          if (entry.ready && entry.dc && entry.dc.readyState === 'open') {
            entry.dc.send(JSON.stringify(payload));
            return;
          }
        }
      }
      this._sendWsRelay(payload);
    }
  }

  _sendWsRelay(payload, targetPeerId = null, excludePeerId = null) {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify({
        type: 'relay',
        roomCode: this.roomCode,
        targetPeerId,
        excludePeerId,
        payload,
      }));
    }
  }

  _nowMs() {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  _startPingLoop() {
    this._stopPingLoop();
    this._pingTimer = setInterval(() => {
      const pingPkt = { type: 'ping', t: this._nowMs() };
      if (this.role === 'host') this._broadcastToClients(pingPkt);
      else if (this.role === 'client') this._sendToHost(pingPkt);
    }, 1500);
  }

  _stopPingLoop() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  }

  _cloneLobby() {
    return {
      ...this.lobbyData,
      players: this.lobbyData.players.map((p) => ({ ...p })),
    };
  }

  disconnect() {
    this._stopPingLoop();
    for (const { conn } of this.clientConns.values()) {
      try { conn.close(); } catch { /* ignore */ }
    }
    this.clientConns.clear();
    if (this.hostConn) {
      try { this.hostConn.close(); } catch { /* ignore */ }
      this.hostConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
    }
    for (const { pc } of this.rtcPeers.values()) {
      try { pc.close(); } catch { /* ignore */ }
    }
    this.rtcPeers.clear();
    if (this.ws) {
      try { this.ws.close(); } catch { /* ignore */ }
      this.ws = null;
    }
    this.mode = 'offline';
    this.role = 'none';
    this.connectionState = 'disconnected';
    this._pingMs = 0;
  }
}
