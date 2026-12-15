#!/usr/bin/env node
/**
 * Season's Beatings — Optional Zero-Dependency WebSocket Signaling & Room Relay Server
 *
 * Implements RFC 6455 WebSockets directly on Node built-ins (`node:http`, `node:crypto`)
 * so ZERO `npm install` is required! Supports:
 *   - 2-to-4 player room hosting & joining via 4-letter holiday room codes
 *   - WebRTC SDP / ICE candidate forwarding (`signal`) for direct P2P DataChannels
 *   - Automatic low-latency JSON room relay fallback (`relay`) if client NAT/ICE blocks P2P
 *   - HTTP `GET /health` endpoint for cloud load balancers
 *
 * LOCAL USAGE:
 *   node server/signaling-server.mjs
 *   # Then open the game with: ?signal=ws://localhost:8080
 *
 * 1-CLICK FREE CLOUD DEPLOY:
 *   - Render.com: New Web Service -> Connect repo -> Start Command: `node server/signaling-server.mjs`
 *                 (Render injects `PORT` automatically; use `wss://<your-app>.onrender.com`)
 *   - Railway.app: New Project -> Deploy from GitHub -> Start Command: `node server/signaling-server.mjs`
 *   - Fly.io: `fly launch --no-deploy` -> expose internal port 8080 -> `fly deploy`
 *   - Share game link: `https://<your-pages-url>/?room=NOEL&signal=wss://<your-server-host>`
 */

import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_ROOM_SIZE = 4;
const MAX_PAYLOAD_BYTES = 64 * 1024;

// ---------------------------------------------------------------------------
// Minimal RFC 6455 WebSocket Framing (Zero External Dependencies)
// ---------------------------------------------------------------------------

function encodeWsFrame(payloadBuf, opcode = 0x1) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function sendJson(client, obj) {
  if (!client || client.closed || client.socket.destroyed) return;
  try {
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    client.socket.write(encodeWsFrame(payload, 0x1));
  } catch {
    // socket closing
  }
}

function parseWsFrames(client, chunk, onMessage, onClose) {
  client.buffer = client.buffer.length ? Buffer.concat([client.buffer, chunk]) : chunk;

  while (client.buffer.length >= 2) {
    const b0 = client.buffer[0];
    const b1 = client.buffer[1];
    const opcode = b0 & 0x0f;
    const masked = Boolean(b1 & 0x80);
    let payloadLen = b1 & 0x7f;
    let offset = 2;

    if (payloadLen === 126) {
      if (client.buffer.length < 4) return;
      payloadLen = client.buffer.readUInt16BE(2);
      offset = 4;
    } else if (payloadLen === 127) {
      if (client.buffer.length < 10) return;
      payloadLen = Number(client.buffer.readBigUInt64BE(2));
      offset = 10;
    }

    if (payloadLen > MAX_PAYLOAD_BYTES) {
      client.socket.destroy();
      onClose();
      return;
    }

    const maskLen = masked ? 4 : 0;
    const totalLen = offset + maskLen + payloadLen;
    if (client.buffer.length < totalLen) return;

    let payload = Buffer.allocUnsafe(payloadLen);
    if (masked) {
      const maskKey = client.buffer.subarray(offset, offset + 4);
      const dataStart = offset + 4;
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = client.buffer[dataStart + i] ^ maskKey[i & 3];
      }
    } else {
      client.buffer.copy(payload, 0, offset, offset + payloadLen);
    }

    client.buffer = client.buffer.subarray(totalLen);

    if (opcode === 0x8) {
      // Close frame
      try { client.socket.write(encodeWsFrame(Buffer.alloc(0), 0x8)); } catch { /* ignore */ }
      client.socket.end();
      onClose();
      return;
    } else if (opcode === 0x9) {
      // Ping -> reply with Pong
      try { client.socket.write(encodeWsFrame(payload, 0xA)); } catch { /* ignore */ }
    } else if (opcode === 0x1) {
      onMessage(payload.toString('utf8'));
    }
  }
}

// ---------------------------------------------------------------------------
// Room & Signaling Relay Coordinator
// ---------------------------------------------------------------------------

export function createSignalingServer({ port = Number(process.env.PORT) || 8080, host = '0.0.0.0' } = {}) {
  const rooms = new Map(); // roomCode -> { code, hostPeerId, clients: Map<peerId, client> }
  const allClients = new Map(); // peerId -> client
  let nextPeerSeq = 1;

  function sanitizeCode(raw) {
    return String(raw || 'NOEL').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'NOEL';
  }

  function removeClientFromRoom(client) {
    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;

    room.clients.delete(client.peerId);
    for (const peer of room.clients.values()) {
      sendJson(peer, { type: 'peer_left', peerId: client.peerId, slot: client.slot });
    }

    if (room.clients.size === 0 || room.hostPeerId === client.peerId) {
      rooms.delete(room.code);
    }
  }

  function handleClientMessage(client, rawText) {
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'host_room') {
      removeClientFromRoom(client);
      const code = sanitizeCode(msg.roomCode);
      if (rooms.has(code)) {
        sendJson(client, { type: 'error', message: `Room ${code} is already active` });
        return;
      }
      client.roomCode = code;
      client.slot = 0;
      const room = {
        code,
        hostPeerId: client.peerId,
        clients: new Map([[client.peerId, client]]),
      };
      rooms.set(code, room);
      sendJson(client, {
        type: 'room_joined',
        roomCode: code,
        slot: 0,
        peerId: client.peerId,
        hostPeerId: client.peerId,
      });
    } else if (msg.type === 'join_room') {
      removeClientFromRoom(client);
      const code = sanitizeCode(msg.roomCode);
      const room = rooms.get(code);
      if (!room) {
        sendJson(client, { type: 'error', message: `Room ${code} not found` });
        return;
      }
      if (room.clients.size >= MAX_ROOM_SIZE) {
        sendJson(client, { type: 'error', message: `Room ${code} is full (4/4)` });
        return;
      }
      const usedSlots = new Set(Array.from(room.clients.values()).map((c) => c.slot));
      let assignedSlot = 1;
      for (let s = 1; s < MAX_ROOM_SIZE; s++) {
        if (!usedSlots.has(s)) {
          assignedSlot = s;
          break;
        }
      }
      client.roomCode = code;
      client.slot = assignedSlot;
      room.clients.set(client.peerId, client);

      sendJson(client, {
        type: 'room_joined',
        roomCode: code,
        slot: assignedSlot,
        peerId: client.peerId,
        hostPeerId: room.hostPeerId,
      });

      const hostClient = room.clients.get(room.hostPeerId);
      if (hostClient) {
        sendJson(hostClient, {
          type: 'peer_joined',
          peerId: client.peerId,
          slot: assignedSlot,
          profile: msg.profile || {},
        });
      }
    } else if (msg.type === 'signal' && client.roomCode) {
      const room = rooms.get(client.roomCode);
      if (!room) return;
      const target = room.clients.get(msg.targetPeerId);
      if (target) {
        sendJson(target, {
          type: 'signal',
          fromPeerId: client.peerId,
          signal: msg.signal,
        });
      }
    } else if (msg.type === 'relay' && client.roomCode) {
      const room = rooms.get(client.roomCode);
      if (!room) return;
      const packet = {
        type: 'relay',
        fromPeerId: client.peerId,
        fromSlot: client.slot,
        payload: msg.payload,
      };
      if (msg.targetPeerId) {
        const target = room.clients.get(msg.targetPeerId);
        if (target) sendJson(target, packet);
      } else {
        for (const peer of room.clients.values()) {
          if (peer.peerId === client.peerId || peer.peerId === msg.excludePeerId) continue;
          sendJson(peer, packet);
        }
      }
    }
  }

  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.url === '/health' || req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        service: "Season's Beatings Signaling & Relay Server",
        status: 'ok',
        rooms: rooms.size,
        clients: allClients.size,
      }));
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }
    const accept = crypto
      .createHash('sha1')
      .update(key + WS_MAGIC_GUID)
      .digest('base64');

    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const peerId = `p${nextPeerSeq++}`;
    const client = {
      peerId,
      socket,
      roomCode: null,
      slot: -1,
      buffer: Buffer.alloc(0),
      closed: false,
    };
    allClients.set(peerId, client);

    const onClose = () => {
      if (client.closed) return;
      client.closed = true;
      allClients.delete(peerId);
      removeClientFromRoom(client);
    };

    socket.on('data', (chunk) => {
      parseWsFrames(client, chunk, (text) => handleClientMessage(client, text), onClose);
    });
    socket.on('close', onClose);
    socket.on('error', onClose);
  });

  return {
    server,
    rooms,
    listen: () =>
      new Promise((resolve) => {
        server.listen(port, host, () => resolve(server.address()));
      }),
    close: () =>
      new Promise((resolve) => {
        for (const c of allClients.values()) {
          try { c.socket.destroy(); } catch { /* ignore */ }
        }
        server.close(() => resolve());
      }),
  };
}

// Run standalone when invoked directly (`node server/signaling-server.mjs`)
const isDirectMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isDirectMain) {
  const port = Number(process.env.PORT) || 8080;
  const instance = createSignalingServer({ port });
  instance.listen().then(() => {
    console.log(`[Season's Beatings] Signaling & Relay Server listening on ws://0.0.0.0:${port}`);
    console.log(`[Season's Beatings] Health endpoint: http://localhost:${port}/health`);
  });
}
