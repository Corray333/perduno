import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  AVATAR_LIST,
  CUP_COLORS,
  MAX_PLAYERS,
  type AvatarId,
  type ClientSignalMessage,
  type RoomMember,
  type RoomState,
  type ServerSignalMessage,
} from './src/shared/protocol.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const EMPTY_ROOM_TTL_MS = 120_000; // Keep room alive for 2 min if everyone briefly loses signal
const LOBBY_DISCONNECT_GRACE_MS = 45_000; // Reserve lobby seat for 45s on accidental disconnect
const HOST_PLAYING_GRACE_MS = 45_000; // Allow host 45s to reconnect during a live match

interface ConnectedClient {
  socketId: string;
  /** Stable player ID inside a room (matches playerToken when provided) */
  memberId: string;
  ws: WebSocket;
  roomCode: string | null;
  missedPongs: number;
}

interface ServerRoomMember extends RoomMember {
  playerToken: string;
  socketId: string | null;
  disconnectTimer: NodeJS.Timeout | null;
}

interface ServerRoom {
  code: string;
  hostId: string;
  phase: 'lobby' | 'playing';
  members: ServerRoomMember[];
  cleanupTimer: NodeJS.Timeout | null;
  hostGraceTimer: NodeJS.Timeout | null;
}

const clientsBySocket = new Map<string, ConnectedClient>();
const rooms = new Map<string, ServerRoom>();

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomId(prefix: string): string {
  const part = Math.random().toString(36).slice(2, 10);
  const part2 = Math.random().toString(36).slice(2, 6);
  return `${prefix}_${part}${part2}`;
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 30; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `PR${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function sanitizeName(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 18);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeToken(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return cleaned.length >= 6 ? cleaned : fallback;
}

function sanitizeAvatar(avatar: string | undefined, fallback: AvatarId): AvatarId {
  if (
    avatar === 'merchant' ||
    avatar === 'priestess' ||
    avatar === 'captain' ||
    avatar === 'golem'
  ) {
    return avatar;
  }
  return fallback;
}

function sendMsg(ws: WebSocket, msg: ServerSignalMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function toRoomState(room: ServerRoom): RoomState {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    members: room.members.map((m) => ({
      id: m.id,
      slot: m.slot,
      name: m.name,
      avatar: m.avatar,
      cupColor: m.cupColor,
      ready: m.ready,
      isHost: m.isHost,
      connected: m.connected,
      connectionSeq: m.connectionSeq,
    })),
  };
}

function getMemberSocket(member: ServerRoomMember): ConnectedClient | null {
  if (!member.socketId) return null;
  return clientsBySocket.get(member.socketId) ?? null;
}

function broadcastRoom(
  room: ServerRoom,
  type: 'room:state' | 'room:started' | 'room:returned_lobby'
): void {
  const state = toRoomState(room);
  for (const member of room.members) {
    const client = getMemberSocket(member);
    if (client) {
      sendMsg(client.ws, { type, room: state, selfId: member.id });
    }
  }
}

function pickUnusedAvatar(room: ServerRoom, preferred: AvatarId): AvatarId {
  const used = new Set(room.members.map((m) => m.avatar));
  if (!used.has(preferred)) return preferred;
  const free = AVATAR_LIST.find((a) => !used.has(a));
  return free ?? preferred;
}

function findFreeSlot(room: ServerRoom): number {
  const used = new Set(room.members.map((m) => m.slot));
  for (let s = 0; s < MAX_PLAYERS; s++) {
    if (!used.has(s)) return s;
  }
  return -1;
}

function clearRoomCleanup(room: ServerRoom): void {
  if (room.cleanupTimer) {
    clearTimeout(room.cleanupTimer);
    room.cleanupTimer = null;
  }
}

function clearHostGrace(room: ServerRoom): void {
  if (room.hostGraceTimer) {
    clearTimeout(room.hostGraceTimer);
    room.hostGraceTimer = null;
  }
}

function scheduleCleanupIfEmpty(room: ServerRoom): void {
  const anyConnected = room.members.some((m) => m.connected);
  if (anyConnected) {
    clearRoomCleanup(room);
    return;
  }
  if (room.members.length === 0) {
    clearRoomCleanup(room);
    clearHostGrace(room);
    rooms.delete(room.code);
    return;
  }
  if (!room.cleanupTimer) {
    room.cleanupTimer = setTimeout(() => {
      const latest = rooms.get(room.code);
      if (!latest) return;
      if (!latest.members.some((m) => m.connected)) {
        for (const m of latest.members) {
          if (m.disconnectTimer) clearTimeout(m.disconnectTimer);
        }
        clearHostGrace(latest);
        rooms.delete(latest.code);
      }
    }, EMPTY_ROOM_TTL_MS);
  }
}

function promoteNextConnectedHost(room: ServerRoom): boolean {
  const nextHost = room.members.find((m) => m.connected) ?? room.members[0];
  if (!nextHost) return false;
  room.hostId = nextHost.id;
  for (const m of room.members) {
    m.isHost = m.id === nextHost.id;
    if (m.isHost) m.ready = true;
  }
  return true;
}

/** Permanently removes a member from a room (explicit leave or expired lobby grace period) */
function permanentlyRemoveMember(room: ServerRoom, memberId: string): void {
  const member = room.members.find((m) => m.id === memberId);
  if (!member) return;
  if (member.disconnectTimer) {
    clearTimeout(member.disconnectTimer);
    member.disconnectTimer = null;
  }

  const sock = getMemberSocket(member);
  if (sock && sock.roomCode === room.code) {
    sock.roomCode = null;
  }

  room.members = room.members.filter((m) => m.id !== memberId);

  if (room.members.length === 0) {
    clearRoomCleanup(room);
    clearHostGrace(room);
    rooms.delete(room.code);
    return;
  }

  if (room.hostId === memberId) {
    clearHostGrace(room);
    promoteNextConnectedHost(room);
    if (room.phase === 'playing') {
      room.phase = 'lobby';
      // Drop any offline players when resetting to lobby
      room.members = room.members.filter((m) => m.connected);
      if (room.members.length === 0) {
        rooms.delete(room.code);
        return;
      }
      broadcastRoom(room, 'room:returned_lobby');
      scheduleCleanupIfEmpty(room);
      return;
    }
  }

  broadcastRoom(room, 'room:state');
  scheduleCleanupIfEmpty(room);
}

/** Handles an involuntary socket drop — preserves seat so the player can seamlessly reconnect */
function handleSocketDisconnect(client: ConnectedClient): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  const member = room.members.find(
    (m) => m.socketId === client.socketId || m.id === client.memberId
  );
  if (!member) return;

  // If this member already attached a newer socket, ignore the stale close event
  if (member.socketId && member.socketId !== client.socketId) {
    return;
  }

  member.connected = false;
  member.socketId = null;

  if (member.disconnectTimer) {
    clearTimeout(member.disconnectTimer);
    member.disconnectTimer = null;
  }

  if (room.phase === 'playing') {
    // Keep non-host seats reserved for the ENTIRE match so they can rejoin at any time!
    // If the host disconnected mid-match, allow a generous grace period to recover before ending.
    if (member.isHost) {
      clearHostGrace(room);
      room.hostGraceTimer = setTimeout(() => {
        const latest = rooms.get(room.code);
        if (!latest || latest.phase !== 'playing') return;
        const host = latest.members.find((m) => m.id === latest.hostId);
        if (host && !host.connected) {
          permanentlyRemoveMember(latest, host.id);
        }
      }, HOST_PLAYING_GRACE_MS);
    }
  } else {
    // In lobby, reserve the seat for 45 seconds so accidental page reloads keep the spot
    member.disconnectTimer = setTimeout(() => {
      const latest = rooms.get(room.code);
      if (!latest || latest.phase !== 'lobby') return;
      const target = latest.members.find((m) => m.id === member.id);
      if (target && !target.connected) {
        permanentlyRemoveMember(latest, target.id);
      }
    }, LOBBY_DISCONNECT_GRACE_MS);
  }

  broadcastRoom(room, 'room:state');
  scheduleCleanupIfEmpty(room);
}

function attachClientToMember(
  client: ConnectedClient,
  room: ServerRoom,
  member: ServerRoomMember
): void {
  // Detach any lingering stale socket on this member
  if (member.socketId && member.socketId !== client.socketId) {
    const oldClient = clientsBySocket.get(member.socketId);
    if (oldClient) {
      oldClient.roomCode = null;
      try {
        oldClient.ws.close(4000, 'Reconnected from another session');
      } catch {
        // Ignore
      }
    }
  }

  if (member.disconnectTimer) {
    clearTimeout(member.disconnectTimer);
    member.disconnectTimer = null;
  }
  if (member.isHost) {
    clearHostGrace(room);
  }
  clearRoomCleanup(room);

  member.socketId = client.socketId;
  member.connected = true;
  member.connectionSeq += 1;

  client.memberId = member.id;
  client.roomCode = room.code;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, clients: clientsBySocket.size });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ exists: false });
      return;
    }
    res.json({
      exists: true,
      code: room.code,
      phase: room.phase,
      count: room.members.filter((m) => m.connected).length,
      reservedCount: room.members.length,
      maxPlayers: MAX_PLAYERS,
      hasDisconnectedSeat: room.members.some((m) => !m.connected),
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const socketId = randomId('sock');
    const client: ConnectedClient = {
      socketId,
      memberId: socketId,
      ws,
      roomCode: null,
      missedPongs: 0,
    };
    clientsBySocket.set(socketId, client);

    sendMsg(ws, { type: 'welcome', clientId: client.memberId });

    ws.on('pong', () => {
      client.missedPongs = 0;
    });

    ws.on('message', (rawData) => {
      client.missedPongs = 0;

      let msg: ClientSignalMessage;
      try {
        msg = JSON.parse(rawData.toString()) as ClientSignalMessage;
      } catch {
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'ws:ping': {
          sendMsg(ws, { type: 'ws:pong' });
          break;
        }

        case 'room:create': {
          if (client.roomCode) {
            const oldRoom = rooms.get(client.roomCode);
            if (oldRoom) permanentlyRemoveMember(oldRoom, client.memberId);
          }

          const code = generateRoomCode();
          const avatar = sanitizeAvatar(msg.avatar, 'merchant');
          const name = sanitizeName(msg.name, 'Игрок 1');
          const token = sanitizeToken(msg.playerToken, randomId('p'));

          const hostMember: ServerRoomMember = {
            id: token,
            playerToken: token,
            socketId: client.socketId,
            slot: 0,
            name,
            avatar,
            cupColor: CUP_COLORS[0],
            ready: true,
            isHost: true,
            connected: true,
            connectionSeq: 1,
            disconnectTimer: null,
          };

          const room: ServerRoom = {
            code,
            hostId: hostMember.id,
            phase: 'lobby',
            members: [hostMember],
            cleanupTimer: null,
            hostGraceTimer: null,
          };

          rooms.set(code, room);
          client.memberId = hostMember.id;
          client.roomCode = code;

          sendMsg(ws, { type: 'room:state', room: toRoomState(room), selfId: hostMember.id });
          break;
        }

        case 'room:join': {
          const code = String(msg.code || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            sendMsg(ws, {
              type: 'room:error',
              message: `Стол «${code || '???'}» не найден. Проверьте ссылку или создайте новую комнату.`,
            });
            return;
          }

          const token = sanitizeToken(msg.playerToken, randomId('p'));
          const requestedName = sanitizeName(msg.name, '');

          // 1. Exact reconnection by persistent playerToken (works in BOTH lobby and live match!)
          const existingByToken = room.members.find((m) => m.playerToken === token);
          if (existingByToken) {
            if (room.phase === 'lobby') {
              if (requestedName) existingByToken.name = requestedName;
              if (msg.avatar) {
                existingByToken.avatar = sanitizeAvatar(msg.avatar, existingByToken.avatar);
              }
            }
            attachClientToMember(client, room, existingByToken);
            broadcastRoom(room, 'room:state');
            return;
          }

          // 2. Mid-game reconnection / takeover when opened via invite link from another browser or cleared cache
          if (room.phase === 'playing') {
            // 2a. Try matching a disconnected human seat (preferring matching name, otherwise first offline seat)
            const offlineSeat =
              room.members.find(
                (m) =>
                  !m.connected &&
                  !m.isHost &&
                  requestedName &&
                  m.name.toLowerCase() === requestedName.toLowerCase()
              ) ?? room.members.find((m) => !m.connected && !m.isHost);

            if (offlineSeat) {
              offlineSeat.playerToken = token;
              if (requestedName) offlineSeat.name = requestedName;
              attachClientToMember(client, room, offlineSeat);
              broadcastRoom(room, 'room:state');
              return;
            }

            // 2b. If there is a Bot slot (fewer than MAX_PLAYERS human members), let the friend take over that Bot seat!
            const freeSlot = findFreeSlot(room);
            if (freeSlot !== -1) {
              if (client.roomCode && client.roomCode !== code) {
                const oldRoom = rooms.get(client.roomCode);
                if (oldRoom) permanentlyRemoveMember(oldRoom, client.memberId);
              }

              const avatar = pickUnusedAvatar(
                room,
                sanitizeAvatar(msg.avatar, AVATAR_LIST[freeSlot] ?? 'priestess')
              );
              const name = sanitizeName(msg.name, `Игрок ${freeSlot + 1}`);

              const newMember: ServerRoomMember = {
                id: token,
                playerToken: token,
                socketId: client.socketId,
                slot: freeSlot,
                name,
                avatar,
                cupColor: CUP_COLORS[freeSlot] ?? 'gold',
                ready: true,
                isHost: false,
                connected: true,
                connectionSeq: 1,
                disconnectTimer: null,
              };

              room.members.push(newMember);
              room.members.sort((a, b) => a.slot - b.slot);
              client.memberId = newMember.id;
              client.roomCode = code;
              clearRoomCleanup(room);

              broadcastRoom(room, 'room:state');
              return;
            }

            sendMsg(ws, {
              type: 'room:error',
              message: 'Все 4 места за этим столом уже заняты активными игроками.',
            });
            return;
          }

          // 3. Normal lobby join (reclaim disconnected lobby seat if room appears full)
          if (client.roomCode && client.roomCode !== code) {
            const oldRoom = rooms.get(client.roomCode);
            if (oldRoom) permanentlyRemoveMember(oldRoom, client.memberId);
          }

          let slot = findFreeSlot(room);
          if (slot === -1) {
            const offlineLobbyMember = room.members.find((m) => !m.connected && !m.isHost);
            if (offlineLobbyMember) {
              permanentlyRemoveMember(room, offlineLobbyMember.id);
              slot = findFreeSlot(room);
            }
          }

          if (slot === -1) {
            sendMsg(ws, {
              type: 'room:error',
              message: `За столом уже заняты все ${MAX_PLAYERS} места.`,
            });
            return;
          }

          const avatar = pickUnusedAvatar(
            room,
            sanitizeAvatar(msg.avatar, AVATAR_LIST[slot] ?? 'priestess')
          );
          const name = sanitizeName(msg.name, `Игрок ${slot + 1}`);

          const newMember: ServerRoomMember = {
            id: token,
            playerToken: token,
            socketId: client.socketId,
            slot,
            name,
            avatar,
            cupColor: CUP_COLORS[slot] ?? 'gold',
            ready: false,
            isHost: false,
            connected: true,
            connectionSeq: 1,
            disconnectTimer: null,
          };

          room.members.push(newMember);
          room.members.sort((a, b) => a.slot - b.slot);
          client.memberId = newMember.id;
          client.roomCode = code;
          clearRoomCleanup(room);

          broadcastRoom(room, 'room:state');
          break;
        }

        case 'room:leave': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (room) {
            permanentlyRemoveMember(room, client.memberId);
          } else {
            client.roomCode = null;
          }
          break;
        }

        case 'room:update_profile': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room || room.phase !== 'lobby') return;
          const member = room.members.find((m) => m.id === client.memberId);
          if (!member) return;

          if (typeof msg.name === 'string') {
            member.name = sanitizeName(msg.name, member.name);
          }
          if (typeof msg.avatar === 'string') {
            member.avatar = sanitizeAvatar(msg.avatar, member.avatar);
          }
          if (typeof msg.ready === 'boolean' && !member.isHost) {
            member.ready = msg.ready;
          }

          broadcastRoom(room, 'room:state');
          break;
        }

        case 'room:start': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.memberId) return;

          // Prune any disconnected lobby ghosts before starting
          for (const m of [...room.members]) {
            if (!m.connected && m.id !== room.hostId) {
              if (m.disconnectTimer) clearTimeout(m.disconnectTimer);
              room.members = room.members.filter((x) => x.id !== m.id);
            }
          }

          room.phase = 'playing';
          broadcastRoom(room, 'room:started');
          break;
        }

        case 'room:return_lobby': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.memberId) return;

          room.phase = 'lobby';
          // Remove players who never came back during the previous match
          room.members = room.members
            .filter((m) => m.connected)
            .map((m) => {
              m.ready = m.isHost;
              return m;
            });
          broadcastRoom(room, 'room:returned_lobby');
          break;
        }

        case 'rtc:signal': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room) return;
          const targetMember = room.members.find((m) => m.id === msg.toId);
          if (!targetMember) return;
          const targetClient = getMemberSocket(targetMember);
          if (!targetClient) return;
          sendMsg(targetClient.ws, {
            type: 'rtc:signal',
            fromId: client.memberId,
            signal: msg.signal,
          });
          break;
        }

        case 'rtc:relay': {
          if (!client.roomCode) return;
          const room = rooms.get(client.roomCode);
          if (!room) return;
          const targetMember = room.members.find((m) => m.id === msg.toId);
          if (!targetMember) return;
          const targetClient = getMemberSocket(targetMember);
          if (!targetClient) return;
          sendMsg(targetClient.ws, {
            type: 'rtc:relay',
            fromId: client.memberId,
            packet: msg.packet,
          });
          break;
        }
      }
    });

    ws.on('close', () => {
      handleSocketDisconnect(client);
      clientsBySocket.delete(socketId);
    });

    ws.on('error', () => {
      handleSocketDisconnect(client);
      clientsBySocket.delete(socketId);
    });
  });

  // Tolerant heartbeat: allows up to 3 missed pongs (~60s) so mobile background tabs don't drop prematurely
  const heartbeat = setInterval(() => {
    for (const [socketId, client] of clientsBySocket.entries()) {
      if (client.missedPongs >= 3) {
        try {
          client.ws.terminate();
        } catch {
          // Ignore
        }
        handleSocketDisconnect(client);
        clientsBySocket.delete(socketId);
        continue;
      }
      client.missedPongs += 1;
      if (client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.ping();
        } catch {
          // Ignore
        }
      }
    }
  }, 20000);

  wss.on('close', () => clearInterval(heartbeat));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Perudo] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
