import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GameTableView } from './components/GameTableView';
import { LobbyView, type RoomPreviewInfo } from './components/LobbyView';
import { RulesModal } from './components/RulesModal';
import { audio } from './game/audio';
import { PerudoHostEngine } from './game/hostEngine';
import { MultiplayerClient, type PeerLinkStatus } from './net/multiplayer';
import type {
  AvatarId,
  P2PPacket,
  PerudoGameState,
  PlayerGameAction,
  RoomState,
} from './shared/protocol';

const STORAGE_NAME_KEY = 'perudo_player_name';
const STORAGE_AVATAR_KEY = 'perudo_player_avatar';
const STORAGE_LAST_ROOM_KEY = 'perudo_last_room_code';

function readRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').trim().toUpperCase().slice(0, 8);
  } catch {
    return '';
  }
}

function updateUrlRoomCode(code: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API restrictions in sandboxed frames
  }
}

function loadSavedAvatar(): AvatarId {
  try {
    const saved = window.localStorage.getItem(STORAGE_AVATAR_KEY);
    if (
      saved === 'merchant' ||
      saved === 'priestess' ||
      saved === 'captain' ||
      saved === 'golem'
    ) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'merchant';
}

function loadSavedName(): string {
  try {
    return window.localStorage.getItem(STORAGE_NAME_KEY) || '';
  } catch {
    return '';
  }
}

function loadSavedLastRoom(): string {
  try {
    return (window.localStorage.getItem(STORAGE_LAST_ROOM_KEY) || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

function saveLastRoom(code: string | null): void {
  try {
    if (code) {
      window.localStorage.setItem(STORAGE_LAST_ROOM_KEY, code);
    } else {
      window.localStorage.removeItem(STORAGE_LAST_ROOM_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function App(): React.ReactElement {
  const [connected, setConnected] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [peerLinks, setPeerLinks] = useState<Record<string, PeerLinkStatus>>({});
  const [error, setError] = useState<string | null>(null);
  const [gameState, setGameState] = useState<PerudoGameState | null>(null);

  const [initialRoomCode] = useState<string>(() => readRoomCodeFromUrl());
  const [roomPreview, setRoomPreview] = useState<RoomPreviewInfo | null>(null);
  const [autoRejoining, setAutoRejoining] = useState<boolean>(false);

  const [playerName, setPlayerName] = useState<string>(() => loadSavedName());
  const [playerAvatar, setPlayerAvatar] = useState<AvatarId>(() => loadSavedAvatar());
  const [muted, setMuted] = useState<boolean>(false);
  const [rulesOpen, setRulesOpen] = useState<boolean>(false);

  const netRef = useRef<MultiplayerClient | null>(null);
  const hostEngineRef = useRef<PerudoHostEngine | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const clientIdRef = useRef<string | null>(null);
  const attemptedAutoRejoinRef = useRef<boolean>(false);
  const nameRef = useRef<string>(playerName);
  const avatarRef = useRef<AvatarId>(playerAvatar);

  nameRef.current = playerName;
  avatarRef.current = playerAvatar;

  const prevSoundStateRef = useRef<{
    rollSeed: number;
    phase: PerudoGameState['phase'] | null;
    bidCount: number;
  }>({ rollSeed: 0, phase: null, bidCount: 0 });

  const broadcastPersonalizedStates = useCallback(() => {
    const engine = hostEngineRef.current;
    const currentRoom = roomRef.current;
    const myId = clientIdRef.current;
    const net = netRef.current;
    if (!engine || !currentRoom || !myId || !net) return;

    setGameState(engine.getViewForClient(myId));

    for (const member of currentRoom.members) {
      if (member.id !== myId && member.connected) {
        net.sendToPeer(member.id, {
          type: 'game:state',
          state: engine.getViewForClient(member.id),
        });
      }
    }
  }, []);

  const disposeHostEngine = useCallback(() => {
    if (hostEngineRef.current) {
      hostEngineRef.current.dispose();
      hostEngineRef.current = null;
    }
  }, []);

  const startHostEngine = useCallback(
    (activeRoom: RoomState) => {
      disposeHostEngine();
      const engine = new PerudoHostEngine(activeRoom, () => {
        broadcastPersonalizedStates();
      });
      hostEngineRef.current = engine;
      broadcastPersonalizedStates();
    },
    [broadcastPersonalizedStates, disposeHostEngine]
  );

  // Check if invite link room or previous session room is currently active
  useEffect(() => {
    if (room) {
      setRoomPreview(null);
      return;
    }
    const candidateCode = initialRoomCode || loadSavedLastRoom();
    if (!candidateCode) return;

    let cancelled = false;
    fetch(`/api/rooms/${encodeURIComponent(candidateCode)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data && data.exists) {
          setRoomPreview({
            code: data.code,
            phase: data.phase,
            count: data.count,
            maxPlayers: data.maxPlayers,
            hasDisconnectedSeat: Boolean(data.hasDisconnectedSeat),
          });
        } else {
          setRoomPreview(null);
          if (!initialRoomCode) {
            saveLastRoom(null);
          }
        }
      })
      .catch(() => {
        // Ignore preview fetch errors
      });

    return () => {
      cancelled = true;
    };
  }, [initialRoomCode, room]);

  // Initialize WebSocket signaling + WebRTC peer client once
  useEffect(() => {
    const net = new MultiplayerClient({
      onConnectionChange: (isConn) => setConnected(isConn),
      onWelcome: (id) => {
        clientIdRef.current = id;
        setClientId(id);

        // If user reopened the exact same invite link from a previous session, auto-rejoin seamlessly!
        if (!attemptedAutoRejoinRef.current && !roomRef.current) {
          attemptedAutoRejoinRef.current = true;
          const savedRoom = loadSavedLastRoom();
          if (initialRoomCode && savedRoom && initialRoomCode === savedRoom) {
            setAutoRejoining(true);
            net.joinRoom(
              initialRoomCode,
              nameRef.current.trim() || 'Игрок',
              avatarRef.current
            );
          }
        }
      },
      onRoomState: (nextRoom) => {
        roomRef.current = nextRoom;
        setRoom(nextRoom);
        setAutoRejoining(false);
        setError(null);
        updateUrlRoomCode(nextRoom?.code ?? null);
        saveLastRoom(nextRoom?.code ?? null);

        if (!nextRoom) {
          disposeHostEngine();
          setGameState(null);
          return;
        }

        const myId = clientIdRef.current;
        const isHost = Boolean(myId && nextRoom.hostId === myId);

        if (nextRoom.phase === 'playing') {
          if (isHost) {
            if (hostEngineRef.current) {
              hostEngineRef.current.syncRoomMembers(nextRoom);
              // Always push fresh personalized state to connected peers (crucial for instant reconnect!)
              broadcastPersonalizedStates();
            } else {
              startHostEngine(nextRoom);
            }
          } else {
            // Non-host joined or rejoined mid-game: request live state immediately
            net.sendToHost({ type: 'game:sync_request' });
          }
        }
      },
      onMatchStart: (startedRoom) => {
        roomRef.current = startedRoom;
        setRoom(startedRoom);
        setAutoRejoining(false);
        setError(null);
        saveLastRoom(startedRoom.code);
        const myId = clientIdRef.current;
        if (myId && startedRoom.hostId === myId) {
          startHostEngine(startedRoom);
        } else {
          net.sendToHost({ type: 'game:sync_request' });
        }
      },
      onReturnLobby: (lobbyRoom) => {
        roomRef.current = lobbyRoom;
        setRoom(lobbyRoom);
        disposeHostEngine();
        setGameState(null);
      },
      onError: (msg) => {
        setAutoRejoining(false);
        setError(msg);
      },
      onPeerLinksChange: (links) => setPeerLinks(links),
      onP2PPacket: (fromId: string, packet: P2PPacket) => {
        const currentRoom = roomRef.current;
        const myId = clientIdRef.current;
        if (!currentRoom || !myId) return;

        const isHost = currentRoom.hostId === myId;

        if (isHost) {
          const engine = hostEngineRef.current;
          if (!engine) return;
          if (packet.type === 'game:action') {
            engine.handleAction(fromId, packet.action);
          } else if (packet.type === 'game:sync_request') {
            net.sendToPeer(fromId, {
              type: 'game:state',
              state: engine.getViewForClient(fromId),
            });
          }
        } else {
          if (packet.type === 'game:state') {
            setGameState((prev) => {
              if (prev && packet.state.stateVersion < prev.stateVersion) {
                return prev;
              }
              return packet.state;
            });
          }
        }
      },
    });

    netRef.current = net;
    net.connect();

    return () => {
      disposeHostEngine();
      net.dispose();
      netRef.current = null;
    };
  }, [broadcastPersonalizedStates, disposeHostEngine, initialRoomCode, startHostEngine]);

  // Retry sync_request if non-host is in a playing room waiting for initial snapshot
  useEffect(() => {
    if (!room || room.phase !== 'playing' || !clientId || room.hostId === clientId || gameState) {
      return;
    }
    const timer = window.setInterval(() => {
      netRef.current?.sendToHost({ type: 'game:sync_request' });
    }, 1800);
    return () => window.clearInterval(timer);
  }, [room, clientId, gameState]);

  // Trigger tactile Web Audio FX on state transitions
  useEffect(() => {
    if (!gameState) {
      prevSoundStateRef.current = { rollSeed: 0, phase: null, bidCount: 0 };
      return;
    }

    const prev = prevSoundStateRef.current;
    if (gameState.rollSeed !== prev.rollSeed) {
      audio.playDiceShake();
    } else if (
      gameState.phase === 'bidding' &&
      gameState.bidHistory.length > prev.bidCount
    ) {
      audio.playBidPlace();
    } else if (gameState.phase === 'showdown' && prev.phase !== 'showdown') {
      if (gameState.showdown?.kind === 'calza') {
        audio.playCalzaCall();
      } else {
        audio.playDudoCall();
      }
      window.setTimeout(() => {
        if (gameState.showdown?.diceDelta === 1) {
          audio.playDieGained();
        } else {
          audio.playDieLost();
        }
      }, 320);
    } else if (gameState.phase === 'game_over' && prev.phase !== 'game_over') {
      audio.playVictory();
    }

    prevSoundStateRef.current = {
      rollSeed: gameState.rollSeed,
      phase: gameState.phase,
      bidCount: gameState.bidHistory.length,
    };
  }, [gameState]);

  const handleChangeName = (nextName: string) => {
    setPlayerName(nextName);
    try {
      window.localStorage.setItem(STORAGE_NAME_KEY, nextName);
    } catch {
      // Ignore
    }
    if (room?.phase === 'lobby') {
      netRef.current?.updateProfile({ name: nextName });
    }
  };

  const handleChangeAvatar = (nextAvatar: AvatarId) => {
    setPlayerAvatar(nextAvatar);
    try {
      window.localStorage.setItem(STORAGE_AVATAR_KEY, nextAvatar);
    } catch {
      // Ignore
    }
    if (room?.phase === 'lobby') {
      netRef.current?.updateProfile({ avatar: nextAvatar });
    }
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      audio.setMuted(next);
      return next;
    });
  };

  const handleCreateRoom = () => {
    setError(null);
    netRef.current?.createRoom(playerName.trim() || 'Игрок 1', playerAvatar);
  };

  const handleJoinRoom = (code: string) => {
    setError(null);
    netRef.current?.joinRoom(code, playerName.trim() || 'Гость', playerAvatar);
  };

  const handleLeaveRoom = () => {
    disposeHostEngine();
    setGameState(null);
    saveLastRoom(null);
    netRef.current?.leaveRoom();
    updateUrlRoomCode(null);
  };

  const handleForceReconnect = () => {
    netRef.current?.forceReconnect();
  };

  const handleToggleReady = () => {
    if (!room || !clientId) return;
    const me = room.members.find((m) => m.id === clientId);
    if (!me || me.isHost) return;
    netRef.current?.updateProfile({ ready: !me.ready });
  };

  const handleStartMatch = () => {
    setError(null);
    netRef.current?.startMatch();
  };

  const handleReturnLobby = () => {
    disposeHostEngine();
    setGameState(null);
    netRef.current?.returnToLobby();
  };

  const handleSendAction = (action: PlayerGameAction) => {
    if (!room || !clientId) return;
    const isHost = room.hostId === clientId;

    if (isHost) {
      if (action.kind === 'rematch') {
        hostEngineRef.current?.rematch(room);
      } else {
        hostEngineRef.current?.handleAction(clientId, action);
      }
    } else {
      netRef.current?.sendToHost({ type: 'game:action', action });
    }
  };

  return (
    <>
      {room && room.phase === 'playing' && clientId && gameState ? (
        <GameTableView
          room={room}
          clientId={clientId}
          gameState={gameState}
          connected={connected}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenRules={() => setRulesOpen(true)}
          onSendAction={handleSendAction}
          onForceReconnect={handleForceReconnect}
          onReturnLobby={handleReturnLobby}
          onLeaveRoom={handleLeaveRoom}
        />
      ) : room && room.phase === 'playing' ? (
        <div className="min-h-screen flex items-center justify-center bg-[#0b1411] text-[#f4ede0] p-6">
          <div className="text-center rounded-2xl bg-[#131f1b] border border-[#e0a43b]/25 px-8 py-7 max-w-sm w-full">
            <p className="font-display text-2xl font-bold text-[#fbf3e4]">
              Возвращаемся за стол...
            </p>
            <p className="mt-2 text-sm text-[#a6b8ad]">
              Получаем актуальные кубики и состояние партии от хоста по WebRTC
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleForceReconnect}
                className="px-4 py-2 rounded-xl bg-[#e0a43b] hover:bg-[#eab34e] text-[#1a1308] font-bold text-xs transition-colors"
              >
                Повторить связь
              </button>
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="px-4 py-2 rounded-xl bg-[#1a2722] hover:bg-[#24362f] text-[#e6dbc7] font-semibold text-xs transition-colors"
              >
                Выйти
              </button>
            </div>
          </div>
        </div>
      ) : (
        <LobbyView
          connected={connected}
          clientId={clientId}
          room={room}
          peerLinks={peerLinks}
          error={error}
          initialRoomCode={initialRoomCode}
          roomPreview={roomPreview}
          autoRejoining={autoRejoining}
          playerName={playerName}
          playerAvatar={playerAvatar}
          muted={muted}
          onChangeName={handleChangeName}
          onChangeAvatar={handleChangeAvatar}
          onToggleMute={handleToggleMute}
          onOpenRules={() => setRulesOpen(true)}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onToggleReady={handleToggleReady}
          onStartMatch={handleStartMatch}
        />
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </>
  );
}

export default App;
