export const MAX_PLAYERS = 4;
export const INITIAL_DICE = 5;

export type AvatarId = 'merchant' | 'priestess' | 'captain' | 'golem';
export type CupColor = 'crimson' | 'emerald' | 'gold' | 'cobalt';
export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;

export const AVATAR_LIST: AvatarId[] = ['merchant', 'priestess', 'captain', 'golem'];
export const CUP_COLORS: CupColor[] = ['crimson', 'emerald', 'gold', 'cobalt'];

export interface RoomMember {
  id: string;
  slot: number;
  name: string;
  avatar: AvatarId;
  cupColor: CupColor;
  ready: boolean;
  isHost: boolean;
  /** True when the player's WebSocket is currently online */
  connected: boolean;
  /** Increments on each fresh connection so WebRTC peers reliably renegotiate */
  connectionSeq: number;
}

export interface RoomState {
  code: string;
  hostId: string;
  phase: 'lobby' | 'playing';
  members: RoomMember[];
}

export interface Bid {
  quantity: number;
  face: DieFace;
  playerSlot: number;
}

export type GamePhase = 'rolling' | 'bidding' | 'showdown' | 'game_over';

export interface SeatPlayerState {
  slot: number;
  id: string;
  name: string;
  avatar: AvatarId;
  cupColor: CupColor;
  isBot: boolean;
  isHost: boolean;
  /** True when a human seat temporarily lost connection and is autopiloted by a bot */
  disconnected: boolean;
  diceCount: number;
  /** Visible only for the local player during bidding, and for all players during showdown/game_over */
  dice: DieFace[];
  eliminated: boolean;
  usedPalafico: boolean;
  lastSpeech: string | null;
}

export interface ShowdownResult {
  kind: 'dudo' | 'calza';
  callerSlot: number;
  bidderSlot: number;
  bid: Bid;
  actualCount: number;
  pacoWild: boolean;
  affectedSlot: number;
  diceDelta: -1 | 1;
  summaryText: string;
}

export interface PerudoGameState {
  round: number;
  phase: GamePhase;
  isPalafico: boolean;
  palaficoOwnerSlot: number | null;
  turnSlot: number;
  currentBid: Bid | null;
  bidHistory: Bid[];
  totalDiceOnTable: number;
  players: SeatPlayerState[];
  showdown: ShowdownResult | null;
  winnerSlot: number | null;
  rollSeed: number;
  stateVersion: number;
  showdownEndsAt: number | null;
}

export type PlayerGameAction =
  | { kind: 'bid'; quantity: number; face: DieFace }
  | { kind: 'dudo' }
  | { kind: 'calza' }
  | { kind: 'next_round' }
  | { kind: 'rematch' };

// WebRTC Signaling Payloads
export type RtcSignalPayload =
  | { kind: 'offer'; sdp: string }
  | { kind: 'answer'; sdp: string }
  | { kind: 'ice'; candidate: RTCIceCandidateInit };

// P2P DataChannel Packets (over WebRTC DataChannel)
export type P2PPacket =
  | { type: 'ping'; ts: number }
  | { type: 'pong'; ts: number }
  | { type: 'game:state'; state: PerudoGameState }
  | { type: 'game:action'; action: PlayerGameAction }
  | { type: 'game:sync_request' };

// WebSocket Signaling Messages (Client -> Server)
export type ClientSignalMessage =
  | { type: 'ws:ping' }
  | { type: 'room:create'; name: string; avatar: AvatarId; playerToken?: string }
  | { type: 'room:join'; code: string; name: string; avatar: AvatarId; playerToken?: string }
  | { type: 'room:leave' }
  | { type: 'room:update_profile'; name?: string; avatar?: AvatarId; ready?: boolean }
  | { type: 'room:start' }
  | { type: 'room:return_lobby' }
  | { type: 'rtc:signal'; toId: string; signal: RtcSignalPayload }
  | { type: 'rtc:relay'; toId: string; packet: P2PPacket };

// WebSocket Signaling Messages (Server -> Client)
export type ServerSignalMessage =
  | { type: 'ws:pong' }
  | { type: 'welcome'; clientId: string }
  | { type: 'room:state'; room: RoomState; selfId?: string }
  | { type: 'room:started'; room: RoomState; selfId?: string }
  | { type: 'room:returned_lobby'; room: RoomState; selfId?: string }
  | { type: 'room:error'; message: string }
  | { type: 'rtc:signal'; fromId: string; signal: RtcSignalPayload }
  | { type: 'rtc:relay'; fromId: string; packet: P2PPacket };
