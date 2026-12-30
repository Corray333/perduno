import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Crown,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { CUP_COLOR_STYLES, TABLE_FELT_IMG } from '../game/assets';
import {
  ALL_FACES,
  canCallCalza,
  doesDieMatch,
  formatBidText,
  getDefaultNextBid,
  getMinQuantityForFace,
  isValidBid,
  pluralDice,
} from '../game/rules';
import type {
  DieFace,
  PerudoGameState,
  PlayerGameAction,
  RoomState,
  SeatPlayerState,
} from '../shared/protocol';
import { LeatherCup } from './LeatherCup';
import { HiddenDiePip, PerudoDie } from './PerudoDie';
import { PortraitAvatar } from './PortraitAvatar';

interface GameTableViewProps {
  room: RoomState;
  clientId: string;
  gameState: PerudoGameState;
  connected: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onSendAction: (action: PlayerGameAction) => void;
  onForceReconnect: () => void;
  onReturnLobby: () => void;
  onLeaveRoom: () => void;
}

async function copyInvite(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export const GameTableView: React.FC<GameTableViewProps> = ({
  room,
  clientId,
  gameState,
  connected,
  muted,
  onToggleMute,
  onOpenRules,
  onSendAction,
  onForceReconnect,
  onReturnLobby,
  onLeaveRoom,
}) => {
  const isHost = room.hostId === clientId;
  const mySeat =
    gameState.players.find((p) => !p.isBot && p.id === clientId) ?? gameState.players[0];
  const mySlot = mySeat.slot;

  const isMyTurn =
    gameState.phase === 'bidding' && gameState.turnSlot === mySlot && !mySeat.eliminated;

  const [selectedFace, setSelectedFace] = useState<DieFace>(2);
  const [selectedQty, setSelectedQty] = useState<number>(1);
  const [copiedLink, setCopiedLink] = useState(false);
  const [feltFailed, setFeltFailed] = useState(false);
  const [countdownSec, setCountdownSec] = useState<number>(0);

  // Sync default legal bid whenever turn or currentBid changes
  useEffect(() => {
    if (!isMyTurn) return;
    const def = getDefaultNextBid(
      gameState.currentBid,
      gameState.isPalafico,
      mySeat.diceCount,
      gameState.totalDiceOnTable
    );
    if (def) {
      setSelectedFace(def.face);
      setSelectedQty(def.quantity);
    }
  }, [
    isMyTurn,
    gameState.currentBid?.quantity,
    gameState.currentBid?.face,
    gameState.isPalafico,
    gameState.round,
    mySeat.diceCount,
    gameState.totalDiceOnTable,
  ]);

  // Countdown ticker for showdown auto-advance
  useEffect(() => {
    if (gameState.phase !== 'showdown' || !gameState.showdownEndsAt) {
      setCountdownSec(0);
      return;
    }
    const update = () => {
      const rem = Math.max(0, Math.ceil((gameState.showdownEndsAt! - Date.now()) / 1000));
      setCountdownSec(rem);
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [gameState.phase, gameState.showdownEndsAt]);

  // Rotate seats so the local player sits at bottom, opponents at Left (+1), Top (+2), Right (+3)
  const leftSeat = gameState.players[(mySlot + 1) % 4];
  const topSeat = gameState.players[(mySlot + 2) % 4];
  const rightSeat = gameState.players[(mySlot + 3) % 4];

  const minQtyForSelected = useMemo(
    () =>
      getMinQuantityForFace(
        selectedFace,
        gameState.currentBid,
        gameState.isPalafico,
        mySeat.diceCount,
        gameState.totalDiceOnTable
      ),
    [
      selectedFace,
      gameState.currentBid,
      gameState.isPalafico,
      mySeat.diceCount,
      gameState.totalDiceOnTable,
    ]
  );

  const canSubmitBid =
    isMyTurn &&
    isValidBid(
      selectedQty,
      selectedFace,
      gameState.currentBid,
      gameState.isPalafico,
      mySeat.diceCount,
      gameState.totalDiceOnTable
    );

  const canDudo = isMyTurn && gameState.currentBid !== null;
  const canCalza =
    isMyTurn &&
    canCallCalza(
      gameState.players,
      gameState.currentBid,
      gameState.isPalafico,
      gameState.turnSlot,
      mySlot
    );

  const handleSelectFace = (face: DieFace) => {
    const minQty = getMinQuantityForFace(
      face,
      gameState.currentBid,
      gameState.isPalafico,
      mySeat.diceCount,
      gameState.totalDiceOnTable
    );
    if (minQty === null) return;
    setSelectedFace(face);
    setSelectedQty((prev) => Math.max(minQty, Math.min(prev, gameState.totalDiceOnTable)));
  };

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    const ok = await copyInvite(url);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const isRevealed = gameState.phase === 'showdown' || gameState.phase === 'game_over';
  const showdownFace = gameState.showdown?.bid.face ?? null;
  const activeTurnPlayer = gameState.players[gameState.turnSlot];
  const currentBidder =
    gameState.currentBid !== null ? gameState.players[gameState.currentBid.playerSlot] : null;
  const winnerPlayer =
    gameState.winnerSlot !== null ? gameState.players[gameState.winnerSlot] : null;

  const renderOpponentSeat = (seat: SeatPlayerState, position: 'left' | 'top' | 'right') => {
    const isTurn = gameState.phase === 'bidding' && gameState.turnSlot === seat.slot;
    const isAffected =
      gameState.phase === 'showdown' && gameState.showdown?.affectedSlot === seat.slot;
    const cupStyle = CUP_COLOR_STYLES[seat.cupColor];

    return (
      <div
        className={`relative flex flex-col gap-2 rounded-2xl px-3.5 py-3 border backdrop-blur-md transition-all duration-200 ${
          seat.eliminated
            ? 'bg-[#0c1411]/65 border-white/10 opacity-55'
            : isTurn
              ? 'bg-[#172720]/92 border-[#e0a43b] shadow-[0_0_24px_rgba(224,164,59,0.28)]'
              : isAffected
                ? gameState.showdown?.diceDelta === 1
                  ? 'bg-[#132922]/92 border-[#2bb596]'
                  : 'bg-[#2a1515]/92 border-[#d9463e]'
                : 'bg-[#0f1a16]/85 border-[#e0a43b]/20'
        } ${position === 'top' ? 'w-full max-w-[330px]' : 'w-full max-w-[260px]'}`}
      >
        {/* Speech bubble */}
        {seat.lastSpeech && !seat.eliminated && (
          <div
            key={`${seat.slot}-${seat.lastSpeech}-${gameState.stateVersion}`}
            className={`animate-fade-up absolute z-20 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#1a1308] bg-[#f7ebd4] shadow-lg border border-[#e0a43b]/40 whitespace-nowrap max-w-[240px] truncate ${
              position === 'top'
                ? '-bottom-9 left-1/2 -translate-x-1/2'
                : position === 'left'
                  ? '-top-9 left-3'
                  : '-top-9 right-3'
            }`}
          >
            {seat.lastSpeech}
          </div>
        )}

        <div className="flex items-center gap-3">
          <PortraitAvatar
            avatar={seat.avatar}
            name={seat.name}
            size="md"
            active={isTurn}
            eliminated={seat.eliminated}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-sm text-[#fbf3e4] truncate">{seat.name}</span>
              {seat.isBot ? (
                <span className="text-[11px] font-medium text-[#9fb2a7] shrink-0">Бот</span>
              ) : seat.disconnected ? (
                <span className="text-[11px] font-medium text-[#f2c15a] shrink-0">
                  Офлайн
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-[#b5c4ba] tabular-nums">
              <span>{seat.eliminated ? 'Выбыл' : pluralDice(seat.diceCount)}</span>
              {seat.disconnected && !seat.eliminated && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#f2c15a]">Бот страхует</span>
                </>
              )}
              {isTurn && !seat.disconnected && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#f2c15a] font-semibold">Ходит</span>
                </>
              )}
              {isAffected && gameState.showdown && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      gameState.showdown.diceDelta === 1
                        ? 'text-[#5cd4b8] font-bold'
                        : 'text-[#f0766e] font-bold'
                    }
                  >
                    {gameState.showdown.diceDelta === 1 ? '+1 кубик' : '−1 кубик'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Cup + Dice Row */}
        {!seat.eliminated && (
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/8">
            <LeatherCup
              color={seat.cupColor}
              size="sm"
              shaking={gameState.phase === 'rolling'}
              lifted={isRevealed}
            />
            {isRevealed && seat.dice.length > 0 ? (
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {seat.dice.map((die, idx) => {
                  const matched =
                    showdownFace !== null &&
                    doesDieMatch(die, showdownFace, gameState.isPalafico);
                  return (
                    <PerudoDie
                      key={`${gameState.rollSeed}-${seat.slot}-${idx}`}
                      face={die}
                      size="xs"
                      highlighted={matched}
                      dimmed={showdownFace !== null && !matched}
                      className="animate-die-pop"
                    />
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-end gap-1">
                <HiddenDiePip colorHex={cupStyle.rimHex} count={seat.diceCount} />
                <span className="text-[11px] text-[#8ea196]">
                  {gameState.phase === 'rolling' ? 'Бросает...' : 'Под стаканом'}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="relative h-screen w-full overflow-hidden flex flex-col bg-[#08110e] text-[#f4ede0]">
      {/* Background Table Artwork + Scrim */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        {!feltFailed ? (
          <img
            src={TABLE_FELT_IMG}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setFeltFailed(true)}
            className="w-full h-full object-cover opacity-80"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-b from-[#0d281f] via-[#0e3025] to-[#081511]" />
        )}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(8,22,17,0.22)_0%,rgba(6,13,10,0.82)_100%)]" />
      </div>

      {/* Compact Top HUD */}
      <header className="relative z-20 shrink-0 h-14 px-4 sm:px-6 bg-[#0a1310]/88 border-b border-[#e0a43b]/18 backdrop-blur-md flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-5 min-w-0">
          <span className="font-display text-xl font-bold text-[#fbf3e4] whitespace-nowrap shrink-0">
            Перудо
          </span>
          <div className="hidden sm:flex items-center gap-2.5 text-xs sm:text-sm text-[#c4d0c8] tabular-nums truncate">
            <span>Раунд {gameState.round}</span>
            <span aria-hidden="true">·</span>
            <span>На столе: {pluralDice(gameState.totalDiceOnTable)}</span>
            {gameState.isPalafico && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#f2c15a] font-semibold">
                  Палафико (единицы не джокеры)
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#e6dbc7] bg-[#16231e] hover:bg-[#1f312a] border border-[#e0a43b]/20 transition-colors whitespace-nowrap shrink-0"
            title="Скопировать ссылку на комнату"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#5cd4b8]" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{copiedLink ? 'Скопировано' : `Код ${room.code}`}</span>
          </button>

          <button
            type="button"
            onClick={onOpenRules}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#d2ddd5] hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Правила</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="p-2 rounded-lg text-[#d2ddd5] hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {isHost ? (
            <button
              type="button"
              onClick={onReturnLobby}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#e6dbc7] bg-[#1a2722] hover:bg-[#24362f] border border-[#e0a43b]/20 transition-colors whitespace-nowrap shrink-0"
            >
              В лобби
            </button>
          ) : (
            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#e6dbc7] bg-[#1a2722] hover:bg-[#24362f] border border-[#e0a43b]/20 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Выйти
            </button>
          )}
        </div>
      </header>

      {/* Offline / Reconnecting Banner */}
      {!connected && (
        <div
          role="status"
          className="relative z-20 shrink-0 bg-[#2c1a12]/95 border-b border-[#e0a43b]/40 px-4 py-2 flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm text-[#f8dfbe]"
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <WifiOff className="w-4 h-4 text-[#f2c15a]" />
            Связь прервалась — автоматически возвращаем вас за стол (пока страхует бот)
          </span>
          <button
            type="button"
            onClick={onForceReconnect}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#e0a43b] hover:bg-[#eab34e] text-[#1a1308] font-bold text-xs transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Переподключиться
          </button>
        </div>
      )}

      {/* Main Felt Arena */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col justify-between p-3 sm:p-5 max-w-[1440px] w-full mx-auto">
        {/* Top Opponent Seat */}
        <div className="flex justify-center pt-1">
          {renderOpponentSeat(topSeat, 'top')}
        </div>

        {/* Middle Band: Left Seat — Center Felt Focal Stage — Right Seat */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[240px_1fr_240px] lg:grid-cols-[260px_1fr_260px] items-center gap-3 sm:gap-5 my-2">
          <div className="hidden md:flex justify-start">
            {renderOpponentSeat(leftSeat, 'left')}
          </div>

          {/* Mobile compact row for Left + Right opponents */}
          <div className="grid grid-cols-2 gap-2 md:hidden">
            {renderOpponentSeat(leftSeat, 'left')}
            {renderOpponentSeat(rightSeat, 'right')}
          </div>

          {/* Center Focal Stage */}
          <div className="flex flex-col items-center justify-center px-2">
            {gameState.phase === 'rolling' && (
              <div className="animate-fade-up text-center rounded-2xl bg-[#0d1915]/88 border border-[#e0a43b]/30 px-7 py-5 backdrop-blur-md shadow-2xl">
                <p className="font-display text-2xl sm:text-3xl font-bold text-[#fbf3e4]">
                  Раунд {gameState.round}
                </p>
                <p className="mt-1.5 text-sm text-[#c7d4cc]">
                  {gameState.isPalafico
                    ? 'Особый раунд Палафико — единицы не считаются джокерами'
                    : 'Все игроки перемешивают кубики под стаканчиками...'}
                </p>
              </div>
            )}

            {gameState.phase === 'bidding' && (
              <div className="w-full max-w-md rounded-2xl bg-[#0d1915]/88 border border-[#e0a43b]/30 px-6 py-5 backdrop-blur-md shadow-2xl text-center">
                {gameState.currentBid && currentBidder ? (
                  <>
                    <div className="text-xs font-medium text-[#a7b9ae]">
                      Текущая ставка · {currentBidder.name}
                    </div>
                    <div className="mt-3 flex items-center justify-center gap-4">
                      <span className="font-display text-5xl sm:text-6xl font-bold text-[#f2c15a] tabular-nums leading-none">
                        {gameState.currentBid.quantity}
                      </span>
                      <span className="text-2xl font-light text-[#8da196]">×</span>
                      <PerudoDie face={gameState.currentBid.face} size="lg" highlighted />
                    </div>
                    <p className="mt-2.5 text-sm font-semibold text-[#f3e9d8]">
                      {formatBidText(gameState.currentBid)}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="text-xs font-medium text-[#a7b9ae]">
                      Начало раунда {gameState.round}
                    </div>
                    <p className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[#fbf3e4]">
                      Первая ставка
                    </p>
                    <p className="mt-1.5 text-sm text-[#c7d4cc]">
                      {isMyTurn
                        ? 'Ваш ход — выберите количество и грань ниже'
                        : `Ходит ${activeTurnPlayer?.name ?? '...'}`}
                    </p>
                  </>
                )}

                <div className="mt-3.5 pt-3 border-t border-[#e0a43b]/15 text-xs text-[#9cb0a5]">
                  {gameState.isPalafico
                    ? 'Палафико: Пако (1) не джокеры · грань может менять только игрок с 1 кубиком'
                    : 'Пако (1) считаются за любую грань · всего кубиков: ' +
                      gameState.totalDiceOnTable}
                </div>

                {gameState.bidHistory.length > 1 && (
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] text-[#7f9488]">
                    <span>История:</span>
                    {gameState.bidHistory.slice(-3, -1).map((b, i) => (
                      <span key={i}>
                        {gameState.players[b.playerSlot]?.name.split(' ')[0]} ({b.quantity}×{b.face})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {gameState.phase === 'showdown' && gameState.showdown && (
              <div className="animate-fade-up w-full max-w-lg rounded-2xl bg-[#101c17]/95 border border-[#e0a43b]/45 px-6 py-5 backdrop-blur-md shadow-2xl text-center">
                <div className="text-xs font-semibold text-[#f2c15a]">
                  {gameState.showdown.kind === 'dudo' ? 'Проверка «Не верю!»' : 'Проверка «Точно!»'}
                </div>

                <div className="mt-2 flex items-center justify-center gap-5">
                  <div>
                    <div className="text-xs text-[#9fb2a7]">Ставка</div>
                    <div className="mt-1 flex items-center justify-center gap-2">
                      <span className="font-display text-3xl font-bold text-[#f4ede0] tabular-nums">
                        {gameState.showdown.bid.quantity}
                      </span>
                      <PerudoDie face={gameState.showdown.bid.face} size="sm" />
                    </div>
                  </div>

                  <div className="h-10 w-px bg-[#e0a43b]/20" />

                  <div>
                    <div className="text-xs text-[#9fb2a7]">На столе оказалось</div>
                    <div className="mt-1 font-display text-4xl font-bold text-[#f2c15a] tabular-nums leading-none">
                      {gameState.showdown.actualCount}
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-sm font-medium text-[#f2eadb] leading-snug">
                  {gameState.showdown.summaryText}
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => onSendAction({ kind: 'next_round' })}
                      className="px-5 py-2 rounded-xl bg-[#e0a43b] hover:bg-[#eab34e] text-[#1a1308] font-bold text-sm transition-colors whitespace-nowrap"
                    >
                      Следующий раунд сейчас
                    </button>
                  )}
                  <span className="text-xs text-[#9fb2a7] tabular-nums">
                    Автопереход через {countdownSec} с
                  </span>
                </div>
              </div>
            )}

            {gameState.phase === 'game_over' && winnerPlayer && (
              <div className="animate-fade-up w-full max-w-md rounded-2xl bg-[#101c17]/96 border border-[#f2c15a]/55 px-7 py-6 backdrop-blur-md shadow-2xl text-center">
                <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#e0a43b]/15 text-[#f2c15a] mb-2">
                  <Crown className="w-6 h-6" />
                </div>
                <div className="text-xs font-semibold text-[#f2c15a]">Партия завершена</div>
                <div className="mt-3 flex flex-col items-center">
                  <PortraitAvatar
                    avatar={winnerPlayer.avatar}
                    name={winnerPlayer.name}
                    size="lg"
                    active
                  />
                  <h2 className="mt-3 font-display text-3xl font-bold text-[#fbf3e4]">
                    Победил {winnerPlayer.name}
                  </h2>
                  <p className="mt-1 text-sm text-[#c4d1c9]">
                    Осталось {pluralDice(winnerPlayer.diceCount)} за столом
                  </p>
                </div>

                {gameState.showdown && (
                  <p className="mt-3 text-xs text-[#9db0a5] leading-relaxed">
                    {gameState.showdown.summaryText}
                  </p>
                )}

                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  {isHost ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onSendAction({ kind: 'rematch' })}
                        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#e0a43b] hover:bg-[#eab34e] text-[#1a1308] font-bold text-sm transition-colors whitespace-nowrap"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Сыграть ещё раз
                      </button>
                      <button
                        type="button"
                        onClick={onReturnLobby}
                        className="px-5 py-2.5 rounded-xl bg-[#1b2b25] hover:bg-[#243931] border border-[#e0a43b]/25 text-sm font-semibold text-[#f4ede0] transition-colors whitespace-nowrap"
                      >
                        В лобби
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-[#9fb2a7]">
                      Ожидаем решения создателя стола о реванше...
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="hidden md:flex justify-end">
            {renderOpponentSeat(rightSeat, 'right')}
          </div>
        </div>

        {/* Bottom Console: Local Player Hand + Bidding Controls */}
        <section
          className={`shrink-0 rounded-2xl border backdrop-blur-md p-3.5 sm:p-4 transition-colors ${
            isMyTurn
              ? 'bg-[#13221c]/95 border-[#e0a43b]/70 shadow-[0_0_28px_rgba(224,164,59,0.22)]'
              : 'bg-[#0e1915]/92 border-[#e0a43b]/22'
          }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Left: Your Profile, Cup, and Dice Hand */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-4">
              <div className="flex items-center gap-3 shrink-0">
                <PortraitAvatar
                  avatar={mySeat.avatar}
                  name={mySeat.name}
                  size="md"
                  active={isMyTurn}
                  eliminated={mySeat.eliminated}
                />
                <div className="min-w-0">
                  <div className="font-bold text-sm sm:text-base text-[#fbf3e4] truncate max-w-[150px]">
                    {mySeat.name}
                  </div>
                  <div className="text-xs text-[#b5c4ba] tabular-nums">
                    {mySeat.eliminated ? 'Вы выбыли' : pluralDice(mySeat.diceCount)}
                    {isMyTurn && (
                      <span className="ml-2 text-[#f2c15a] font-bold">· Ваш ход</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="hidden sm:block h-11 w-px bg-[#e0a43b]/15" />

              {!mySeat.eliminated ? (
                <div className="flex items-center gap-3">
                  <LeatherCup
                    color={mySeat.cupColor}
                    size="sm"
                    shaking={gameState.phase === 'rolling'}
                    lifted={isRevealed}
                  />
                  <div className="flex items-center gap-2 sm:gap-2.5">
                    {mySeat.dice.map((die, idx) => {
                      const highlightForShowdown =
                        isRevealed &&
                        showdownFace !== null &&
                        doesDieMatch(die, showdownFace, gameState.isPalafico);
                      const highlightForSelection =
                        isMyTurn &&
                        !isRevealed &&
                        doesDieMatch(die, selectedFace, gameState.isPalafico);
                      const dimForShowdown =
                        isRevealed && showdownFace !== null && !highlightForShowdown;

                      return (
                        <PerudoDie
                          key={`${gameState.rollSeed}-me-${idx}`}
                          face={die}
                          size="lg"
                          highlighted={highlightForShowdown || highlightForSelection}
                          dimmed={dimForShowdown}
                          className="animate-die-pop"
                        />
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#9eb0a5]">
                  У вас не осталось кубиков — вы наблюдаете за финалом партии.
                </p>
              )}
            </div>

            {/* Right: Tactile Bidding & Challenge Controls */}
            {!mySeat.eliminated && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 lg:justify-end">
                {isMyTurn ? (
                  <>
                    {/* Face Picker */}
                    <div className="flex items-center gap-1.5 bg-[#09120f] p-1.5 rounded-xl border border-[#e0a43b]/20">
                      {ALL_FACES.map((face) => {
                        const minForFace = getMinQuantityForFace(
                          face,
                          gameState.currentBid,
                          gameState.isPalafico,
                          mySeat.diceCount,
                          gameState.totalDiceOnTable
                        );
                        const disabled = minForFace === null;
                        const active = selectedFace === face && !disabled;

                        return (
                          <button
                            key={face}
                            type="button"
                            disabled={disabled}
                            onClick={() => handleSelectFace(face)}
                            title={
                              disabled
                                ? face === 1 && !gameState.currentBid && !gameState.isPalafico
                                  ? 'Нельзя начинать обычный раунд с Пако'
                                  : 'Недоступная грань по правилам'
                                : `Выбрать грань ${face} (от ${minForFace})`
                            }
                            className={`relative p-1 rounded-lg transition-all min-w-[42px] min-h-[42px] flex items-center justify-center ${
                              active
                                ? 'bg-[#e0a43b]/25 ring-2 ring-[#f2c15a]'
                                : disabled
                                  ? 'opacity-25 cursor-not-allowed'
                                  : 'hover:bg-white/10'
                            }`}
                          >
                            <PerudoDie face={face} size="sm" />
                          </button>
                        );
                      })}
                    </div>

                    {/* Quantity Stepper */}
                    <div className="flex items-center gap-1.5 bg-[#09120f] px-2 py-1.5 rounded-xl border border-[#e0a43b]/20 self-start sm:self-auto">
                      <button
                        type="button"
                        disabled={minQtyForSelected === null || selectedQty <= minQtyForSelected}
                        onClick={() =>
                          setSelectedQty((q) => Math.max(minQtyForSelected ?? 1, q - 1))
                        }
                        className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#182621] hover:bg-[#22352e] disabled:opacity-35 text-[#f4ede0] transition-colors"
                        aria-label="Уменьшить количество"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-10 text-center font-mono text-xl font-bold text-[#fbf3e4] tabular-nums">
                        {selectedQty}
                      </span>
                      <button
                        type="button"
                        disabled={selectedQty >= gameState.totalDiceOnTable}
                        onClick={() =>
                          setSelectedQty((q) => Math.min(gameState.totalDiceOnTable, q + 1))
                        }
                        className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#182621] hover:bg-[#22352e] disabled:opacity-35 text-[#f4ede0] transition-colors"
                        aria-label="Увеличить количество"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Primary & Challenge Actions */}
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!canSubmitBid}
                        onClick={() =>
                          onSendAction({
                            kind: 'bid',
                            quantity: selectedQty,
                            face: selectedFace,
                          })
                        }
                        className="px-5 py-3 rounded-xl bg-[#e0a43b] hover:bg-[#eab34e] disabled:opacity-40 text-[#1a1308] font-bold text-sm shadow-md transition-colors whitespace-nowrap shrink-0"
                      >
                        Ставка: {selectedQty}×{selectedFace === 1 ? 'Пако' : selectedFace}
                      </button>

                      {canDudo && (
                        <button
                          type="button"
                          onClick={() => onSendAction({ kind: 'dudo' })}
                          className="px-5 py-3 rounded-xl bg-[#c73c35] hover:bg-[#dc4840] text-white font-bold text-sm shadow-md transition-colors whitespace-nowrap shrink-0"
                        >
                          Не верю!
                        </button>
                      )}

                      {canCalza && (
                        <button
                          type="button"
                          onClick={() => onSendAction({ kind: 'calza' })}
                          title="Угадайте точное количество на столе, чтобы вернуть +1 кубик"
                          className="px-4 py-3 rounded-xl bg-[#1f8a70] hover:bg-[#26a385] text-white font-bold text-sm shadow-md transition-colors whitespace-nowrap shrink-0"
                        >
                          Точно!
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-sm text-[#a6b8ad] px-2 py-2">
                    {gameState.phase === 'rolling'
                      ? 'Бросаем кубики...'
                      : gameState.phase === 'showdown'
                        ? 'Подсчитываем кубики на столе...'
                        : gameState.phase === 'game_over'
                          ? 'Игра окончена'
                          : `Ходит ${activeTurnPlayer?.name ?? '...'}${
                              activeTurnPlayer?.isBot ? ' (думает...)' : ''
                            }`}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
