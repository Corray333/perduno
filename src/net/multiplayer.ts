import type {
  AvatarId,
  ClientSignalMessage,
  P2PPacket,
  RoomState,
  RtcSignalPayload,
  ServerSignalMessage,
} from '../shared/protocol';

export type PeerTransportMode = 'connecting' | 'webrtc' | 'relay';

export interface PeerLinkStatus {
  peerId: string;
  mode: PeerTransportMode;
  pingMs: number | null;
}

export interface MultiplayerCallbacks {
  onConnectionChange?: (connected: boolean) => void;
  onWelcome?: (clientId: string) => void;
  onRoomState?: (room: RoomState | null) => void;
  onMatchStart?: (room: RoomState) => void;
  onReturnLobby?: (room: RoomState) => void;
  onError?: (message: string) => void;
  onP2PPacket?: (fromId: string, packet: P2PPacket) => void;
  onPeerLinksChange?: (links: Record<string, PeerLinkStatus>) => void;
}

interface PeerConnectionEntry {
  peerId: string;
  connectionSeq: number;
  pc: RTCPeerConnection;
  channel: RTCDataChannel | null;
  pendingIce: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  mode: PeerTransportMode;
  pingMs: number | null;
  fallbackTimer: number | null;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

const PLAYER_TOKEN_KEY = 'perudo_player_token';

function loadOrCreatePlayerToken(): string {
  try {
    const existing = window.localStorage.getItem(PLAYER_TOKEN_KEY);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const generated = `pt_${Math.random().toString(36).slice(2, 10)}${Date.now()
      .toString(36)
      .slice(-5)}`;
    window.localStorage.setItem(PLAYER_TOKEN_KEY, generated);
    return generated;
  } catch {
    return `pt_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-5)}`;
  }
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  private playerToken: string;
  private clientId: string | null = null;
  private currentRoom: RoomState | null = null;
  private peers = new Map<string, PeerConnectionEntry>();

  private activeRoomCode: string | null = null;
  private lastProfile: { name: string; avatar: AvatarId } = {
    name: 'Игрок',
    avatar: 'merchant',
  };

  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private keepaliveTimer: number | null = null;
  private disposed = false;

  private boundOnOnline: () => void;
  private boundOnVisibility: () => void;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
    this.playerToken = loadOrCreatePlayerToken();

    this.boundOnOnline = () => {
      if (!this.disposed) this.ensureConnected();
    };
    this.boundOnVisibility = () => {
      if (!this.disposed && document.visibilityState === 'visible') {
        this.ensureConnected();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.boundOnOnline);
      document.addEventListener('visibilitychange', this.boundOnVisibility);
    }
  }

  public getPlayerToken(): string {
    return this.playerToken;
  }

  public getClientId(): string | null {
    return this.clientId;
  }

  public getRoom(): RoomState | null {
    return this.currentRoom;
  }

  public ensureConnected(): void {
    if (this.disposed) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      // Send immediate keepalive ping to verify socket is truly alive after sleep/tab switch
      this.sendSignal({ type: 'ws:ping' });
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return;
    }
    this.connect();
  }

  public forceReconnect(): void {
    if (this.disposed) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.connect();
  }

  public connect(): void {
    if (this.disposed) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.callbacks.onConnectionChange?.(true);
      this.startPingLoops();
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      let msg: ServerSignalMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerSignalMessage;
      } catch {
        return;
      }
      this.handleServerMessage(msg);
    };

    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.callbacks.onConnectionChange?.(false);
      this.stopPingLoops();

      // Code 4000 means this user intentionally reconnected from another tab/window
      if (ev.code === 4000) {
        return;
      }

      if (!this.disposed) {
        this.reconnectTimer = window.setTimeout(() => this.connect(), 1500);
      }
    };

    ws.onerror = () => {
      // onclose triggers automatic reconnect
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.stopPingLoops();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.boundOnOnline);
      document.removeEventListener('visibilitychange', this.boundOnVisibility);
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.closeAllPeers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private sendSignal(msg: ClientSignalMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public createRoom(name: string, avatar: AvatarId): void {
    this.lastProfile = { name, avatar };
    this.sendSignal({
      type: 'room:create',
      name,
      avatar,
      playerToken: this.playerToken,
    });
  }

  public joinRoom(code: string, name: string, avatar: AvatarId): void {
    const cleanCode = code.trim().toUpperCase();
    this.lastProfile = { name, avatar };
    this.activeRoomCode = cleanCode;
    this.sendSignal({
      type: 'room:join',
      code: cleanCode,
      name,
      avatar,
      playerToken: this.playerToken,
    });
  }

  public leaveRoom(): void {
    this.activeRoomCode = null;
    this.sendSignal({ type: 'room:leave' });
    this.currentRoom = null;
    this.closeAllPeers();
    this.callbacks.onRoomState?.(null);
  }

  public updateProfile(patch: { name?: string; avatar?: AvatarId; ready?: boolean }): void {
    if (patch.name) this.lastProfile.name = patch.name;
    if (patch.avatar) this.lastProfile.avatar = patch.avatar;
    this.sendSignal({ type: 'room:update_profile', ...patch });
  }

  public startMatch(): void {
    this.sendSignal({ type: 'room:start' });
  }

  public returnToLobby(): void {
    this.sendSignal({ type: 'room:return_lobby' });
  }

  /**
   * Sends a reliable Perudo packet to a peer via direct WebRTC DataChannel.
   * Transparently falls back to WS relay while WebRTC is handshaking or if NAT blocks ICE.
   */
  public sendToPeer(peerId: string, packet: P2PPacket): void {
    const entry = this.peers.get(peerId);
    const channel = entry?.channel;

    if (channel && channel.readyState === 'open') {
      try {
        channel.send(JSON.stringify(packet));
        return;
      } catch {
        // Fall through to relay
      }
    }

    this.sendSignal({ type: 'rtc:relay', toId: peerId, packet });
  }

  public sendToHost(packet: P2PPacket): void {
    if (!this.currentRoom || !this.clientId) return;
    if (this.currentRoom.hostId === this.clientId) return;
    this.sendToPeer(this.currentRoom.hostId, packet);
  }

  private handleServerMessage(msg: ServerSignalMessage): void {
    switch (msg.type) {
      case 'ws:pong':
        break;

      case 'welcome':
        this.clientId = msg.clientId;
        this.callbacks.onWelcome?.(msg.clientId);

        // Automatically rejoin active room after an involuntary WebSocket drop!
        if (this.activeRoomCode) {
          this.sendSignal({
            type: 'room:join',
            code: this.activeRoomCode,
            name: this.lastProfile.name,
            avatar: this.lastProfile.avatar,
            playerToken: this.playerToken,
          });
        }
        break;

      case 'room:state': {
        if (msg.selfId) {
          this.clientId = msg.selfId;
          this.callbacks.onWelcome?.(msg.selfId);
        }
        this.currentRoom = msg.room;
        this.activeRoomCode = msg.room.code;
        this.reconcileWebRtcPeers(msg.room);
        this.callbacks.onRoomState?.(msg.room);

        // If we just joined/rejoined an active playing room as a non-host, immediately request sync
        if (
          msg.room.phase === 'playing' &&
          this.clientId &&
          msg.room.hostId !== this.clientId
        ) {
          this.sendToHost({ type: 'game:sync_request' });
        }
        break;
      }

      case 'room:started': {
        if (msg.selfId) {
          this.clientId = msg.selfId;
          this.callbacks.onWelcome?.(msg.selfId);
        }
        this.currentRoom = msg.room;
        this.activeRoomCode = msg.room.code;
        this.reconcileWebRtcPeers(msg.room);
        this.callbacks.onMatchStart?.(msg.room);
        break;
      }

      case 'room:returned_lobby': {
        if (msg.selfId) {
          this.clientId = msg.selfId;
          this.callbacks.onWelcome?.(msg.selfId);
        }
        this.currentRoom = msg.room;
        this.activeRoomCode = msg.room.code;
        this.reconcileWebRtcPeers(msg.room);
        this.callbacks.onReturnLobby?.(msg.room);
        break;
      }

      case 'room:error':
        // If auto-rejoin failed because room no longer exists, clear activeRoomCode
        if (!this.currentRoom) {
          this.activeRoomCode = null;
        }
        this.callbacks.onError?.(msg.message);
        break;

      case 'rtc:signal':
        void this.handleIncomingRtcSignal(msg.fromId, msg.signal);
        break;

      case 'rtc:relay':
        this.handleIncomingPacket(msg.fromId, msg.packet, true);
        break;
    }
  }

  private reconcileWebRtcPeers(room: RoomState): void {
    if (!this.clientId) return;
    const isHost = room.hostId === this.clientId;

    const desiredSeqByPeer = new Map<string, number>();
    if (isHost) {
      for (const m of room.members) {
        if (m.id !== this.clientId && m.connected) {
          desiredSeqByPeer.set(m.id, m.connectionSeq);
        }
      }
    } else {
      const host = room.members.find((m) => m.id === room.hostId);
      if (host && host.connected) {
        desiredSeqByPeer.set(host.id, host.connectionSeq);
      }
    }

    // Close peers that left, disconnected, or reconnected with a newer connectionSeq
    for (const [peerId, entry] of [...this.peers.entries()]) {
      const desiredSeq = desiredSeqByPeer.get(peerId);
      if (desiredSeq === undefined || entry.connectionSeq !== desiredSeq) {
        this.closePeer(peerId);
      }
    }

    // Host initiates a fresh WebRTC offer to any new or reconnected peer
    if (isHost) {
      for (const [peerId, seq] of desiredSeqByPeer.entries()) {
        if (!this.peers.has(peerId)) {
          void this.createOfferToPeer(peerId, seq);
        }
      }
    }

    this.notifyPeerLinks();
  }

  private createPeerEntry(peerId: string, connectionSeq: number): PeerConnectionEntry {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry: PeerConnectionEntry = {
      peerId,
      connectionSeq,
      pc,
      channel: null,
      pendingIce: [],
      remoteDescSet: false,
      mode: 'connecting',
      pingMs: null,
      fallbackTimer: null,
    };

    entry.fallbackTimer = window.setTimeout(() => {
      if (entry.mode === 'connecting') {
        entry.mode = 'relay';
        this.notifyPeerLinks();
      }
    }, 3500);

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal({
          type: 'rtc:signal',
          toId: peerId,
          signal: { kind: 'ice', candidate: ev.candidate.toJSON() },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        entry.mode = 'relay';
        this.notifyPeerLinks();
      }
    };

    pc.ondatachannel = (ev) => {
      this.attachDataChannel(entry, ev.channel);
    };

    this.peers.set(peerId, entry);
    return entry;
  }

  private attachDataChannel(entry: PeerConnectionEntry, dc: RTCDataChannel): void {
    entry.channel = dc;

    dc.onopen = () => {
      entry.mode = 'webrtc';
      if (entry.fallbackTimer !== null) {
        window.clearTimeout(entry.fallbackTimer);
        entry.fallbackTimer = null;
      }
      this.notifyPeerLinks();

      if (this.currentRoom && this.clientId && this.currentRoom.hostId !== this.clientId) {
        this.sendToHost({ type: 'game:sync_request' });
      }
    };

    dc.onclose = () => {
      entry.mode = 'relay';
      this.notifyPeerLinks();
    };

    dc.onmessage = (ev) => {
      try {
        const packet = JSON.parse(String(ev.data)) as P2PPacket;
        this.handleIncomingPacket(entry.peerId, packet, false);
      } catch {
        // Ignore malformed packets
      }
    };
  }

  private async createOfferToPeer(peerId: string, connectionSeq: number): Promise<void> {
    if (typeof RTCPeerConnection === 'undefined') return;
    const entry = this.createPeerEntry(peerId, connectionSeq);

    const dc = entry.pc.createDataChannel('perudo', { ordered: true });
    this.attachDataChannel(entry, dc);

    try {
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      if (offer.sdp) {
        this.sendSignal({
          type: 'rtc:signal',
          toId: peerId,
          signal: { kind: 'offer', sdp: offer.sdp },
        });
      }
    } catch {
      entry.mode = 'relay';
      this.notifyPeerLinks();
    }
  }

  private async handleIncomingRtcSignal(
    fromId: string,
    signal: RtcSignalPayload
  ): Promise<void> {
    if (typeof RTCPeerConnection === 'undefined') return;

    if (signal.kind === 'offer') {
      const peerMember = this.currentRoom?.members.find((m) => m.id === fromId);
      const seq = peerMember?.connectionSeq ?? 1;
      this.closePeer(fromId);
      const entry = this.createPeerEntry(fromId, seq);
      try {
        await entry.pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
        entry.remoteDescSet = true;
        await this.flushPendingIce(entry);

        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        if (answer.sdp) {
          this.sendSignal({
            type: 'rtc:signal',
            toId: fromId,
            signal: { kind: 'answer', sdp: answer.sdp },
          });
        }
      } catch {
        entry.mode = 'relay';
        this.notifyPeerLinks();
      }
    } else if (signal.kind === 'answer') {
      const entry = this.peers.get(fromId);
      if (!entry) return;
      try {
        await entry.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
        entry.remoteDescSet = true;
        await this.flushPendingIce(entry);
      } catch {
        entry.mode = 'relay';
        this.notifyPeerLinks();
      }
    } else if (signal.kind === 'ice') {
      const entry = this.peers.get(fromId);
      if (!entry) return;
      if (!entry.remoteDescSet) {
        entry.pendingIce.push(signal.candidate);
      } else {
        try {
          await entry.pc.addIceCandidate(signal.candidate);
        } catch {
          // Ignore stale ICE candidates
        }
      }
    }
  }

  private async flushPendingIce(entry: PeerConnectionEntry): Promise<void> {
    while (entry.pendingIce.length > 0) {
      const cand = entry.pendingIce.shift()!;
      try {
        await entry.pc.addIceCandidate(cand);
      } catch {
        // Ignore stale candidates
      }
    }
  }

  private handleIncomingPacket(fromId: string, packet: P2PPacket, viaRelay: boolean): void {
    const entry = this.peers.get(fromId);
    if (entry && viaRelay && entry.mode === 'connecting') {
      entry.mode = 'relay';
      this.notifyPeerLinks();
    }

    if (packet.type === 'ping') {
      this.sendToPeer(fromId, { type: 'pong', ts: packet.ts });
      return;
    }

    if (packet.type === 'pong') {
      if (entry) {
        entry.pingMs = Math.max(1, Math.round(performance.now() - packet.ts));
        this.notifyPeerLinks();
      }
      return;
    }

    this.callbacks.onP2PPacket?.(fromId, packet);
  }

  private startPingLoops(): void {
    this.stopPingLoops();

    // WebRTC peer latency ping
    this.pingTimer = window.setInterval(() => {
      const ts = performance.now();
      for (const peerId of this.peers.keys()) {
        this.sendToPeer(peerId, { type: 'ping', ts });
      }
    }, 3500);

    // Application-level WebSocket keepalive to keep mobile & proxy connections alive
    this.keepaliveTimer = window.setInterval(() => {
      this.sendSignal({ type: 'ws:ping' });
    }, 15000);
  }

  private stopPingLoops(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.keepaliveTimer !== null) {
      window.clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private closePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    if (entry.fallbackTimer !== null) {
      window.clearTimeout(entry.fallbackTimer);
    }
    try {
      entry.channel?.close();
      entry.pc.close();
    } catch {
      // Ignore
    }
    this.peers.delete(peerId);
  }

  private closeAllPeers(): void {
    for (const peerId of [...this.peers.keys()]) {
      this.closePeer(peerId);
    }
    this.notifyPeerLinks();
  }

  private notifyPeerLinks(): void {
    const map: Record<string, PeerLinkStatus> = {};
    for (const [peerId, entry] of this.peers) {
      map[peerId] = {
        peerId,
        mode: entry.mode,
        pingMs: entry.pingMs,
      };
    }
    this.callbacks.onPeerLinksChange?.(map);
  }
}
