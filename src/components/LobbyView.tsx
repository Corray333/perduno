import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Link2,
  LogOut,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AVATAR_INFO, BOT_NAMES, CUP_COLOR_STYLES, HERO_CUP_IMG } from '../game/assets';
import type { PeerLinkStatus } from '../net/multiplayer';
import {
  AVATAR_LIST,
  CUP_COLORS,
  MAX_PLAYERS,
  type AvatarId,
  type RoomState,
} from '../shared/protocol';
import { PortraitAvatar } from './PortraitAvatar';

export interface RoomPreviewInfo {
  code: string;
  phase: 'lobby' | 'playing';
  count: number;
  maxPlayers: number;
  hasDisconnectedSeat: boolean;
}

interface LobbyViewProps {
  connected: boolean;
  clientId: string | null;
  room: RoomState | null;
  peerLinks: Record<string, PeerLinkStatus>;
  error: string | null;
  initialRoomCode: string;
  roomPreview: RoomPreviewInfo | null;
  autoRejoining: boolean;
  playerName: string;
  playerAvatar: AvatarId;
  muted: boolean;
  onChangeName: (name: string) => void;
  onChangeAvatar: (avatar: AvatarId) => void;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onStartMatch: () => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back below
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

export const LobbyView: React.FC<LobbyViewProps> = ({
  connected,
  clientId,
  room,
  peerLinks,
  error,
  initialRoomCode,
  roomPreview,
  autoRejoining,
  playerName,
  playerAvatar,
  muted,
  onChangeName,
  onChangeAvatar,
  onToggleMute,
  onOpenRules,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onStartMatch,
}) => {
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [copied, setCopied] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const isHost = Boolean(room && clientId && room.hostId === clientId);
  const me = room?.members.find((m) => m.id === clientId) ?? null;

  const inviteUrl = room
    ? `${window.location.origin}${window.location.pathname}?room=${room.code}`
    : '';

  const handleCopyLink = async () => {
    if (!inviteUrl) return;
    const ok = await copyTextSafe(inviteUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const renderConnectionLabel = (peerId: string): string => {
    const link = peerLinks[peerId];
    if (!link) return 'Подключение WebRTC...';
    if (link.mode === 'webrtc') {
      return link.pingMs !== null ? `WebRTC · ${link.pingMs} мс` : 'WebRTC напрямую';
    }
    if (link.mode === 'relay') {
      return link.pingMs !== null ? `Резервный канал · ${link.pingMs} мс` : 'Резервный канал';
    }
    return 'Установка WebRTC...';
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0b1411] text-[#f4ede0]">
      {/* Top Bar Contract: 3 clean single-line zones */}
      <header className="w-full border-b border-[#e0a43b]/15 bg-[#0e1915]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-2xl font-bold tracking-tight text-[#f8eedc] whitespace-nowrap shrink-0">
            Перудо
          </span>

          <nav className="flex items-center gap-6 text-sm font-medium text-[#b9c4bc]">
            <button
              type="button"
              onClick={onOpenRules}
              className="inline-flex items-center gap-1.5 hover:text-[#f8eedc] transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-4 h-4" />
              Правила
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="inline-flex items-center gap-1.5 hover:text-[#f8eedc] transition-colors whitespace-nowrap shrink-0"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {muted ? 'Звук выкл' : 'Звук вкл'}
            </button>
          </nav>

          <div className="shrink-0">
            {room ? (
              <button
                type="button"
                onClick={onLeaveRoom}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-[#e8d9be] bg-[#1a2621] hover:bg-[#24342d] border border-[#e0a43b]/20 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-4 h-4" />
                Выйти
              </button>
            ) : (
              <button
                type="button"
                onClick={onCreateRoom}
                disabled={!connected}
                className="px-4 py-2 rounded-lg text-sm font-bold text-[#1a1308] bg-[#e0a43b] hover:bg-[#eab34e] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                Создать стол
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-12 flex flex-col justify-center">
        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-[#d9463e]/45 bg-[#2d1515] px-4 py-3 text-sm text-[#f7c5c2]"
          >
            {error}
          </div>
        )}

        {!room ? (
          /* Entry Screen: 2-column balanced 1440px split */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left column: Setup & Actions */}
            <section className="lg:col-span-7 flex flex-col justify-between rounded-2xl bg-[#131f1b] border border-[#e0a43b]/20 p-6 sm:p-8 shadow-xl">
              <div>
                <h1 className="font-display text-4xl sm:text-5xl font-bold leading-tight text-[#fbf3e4] [text-wrap:balance]">
                  Блефуй, считай и не верь никому
                </h1>
                <p className="mt-3 text-base text-[#b8c4bc] leading-relaxed max-w-xl">
                  Перудо по прямой связи WebRTC для компании до четырёх человек. Создайте комнату,
                  скопируйте ссылку друзьям — а все свободные места за столом займут боты.
                </p>

                {(initialRoomCode || roomPreview) && (
                  <div className="mt-5 rounded-xl bg-[#1b2e26] border border-[#2bb596]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#e6f7f2]">
                        {roomPreview?.phase === 'playing' ? (
                          <>
                            За столом{' '}
                            <span className="font-mono text-[#5cd4b8]">
                              {roomPreview.code}
                            </span>{' '}
                            уже идёт партия
                          </>
                        ) : (
                          <>
                            {initialRoomCode ? 'Вас пригласили за стол ' : 'Открыт ваш стол '}
                            <span className="font-mono text-[#5cd4b8]">
                              {initialRoomCode || roomPreview?.code}
                            </span>
                          </>
                        )}
                      </p>
                      <p className="text-xs text-[#9ec4b9] mt-0.5">
                        {autoRejoining
                          ? 'Восстанавливаем ваше место и возвращаем в игру...'
                          : roomPreview?.phase === 'playing'
                            ? 'Можно вернуться за своё место или подхватить игру без перезапуска'
                            : 'Выберите имя, образ и нажмите «Войти за стол»'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!connected || autoRejoining}
                      onClick={() => onJoinRoom(initialRoomCode || roomPreview?.code || '')}
                      className="px-5 py-2.5 rounded-xl bg-[#2bb596] hover:bg-[#34c7a6] disabled:opacity-50 text-[#071f1a] font-bold text-sm transition-colors whitespace-nowrap shrink-0"
                    >
                      {autoRejoining
                        ? 'Подключение...'
                        : roomPreview?.phase === 'playing'
                          ? 'Вернуться в игру'
                          : 'Войти за стол'}
                    </button>
                  </div>
                )}

                {/* Name input */}
                <div className="mt-6">
                  <label
                    htmlFor="player-name-input"
                    className="block text-sm font-semibold text-[#e6dbc7]"
                  >
                    Ваше имя за столом
                  </label>
                  <input
                    id="player-name-input"
                    type="text"
                    maxLength={18}
                    value={playerName}
                    onChange={(e) => onChangeName(e.target.value)}
                    placeholder="Например, Алехандро"
                    className="mt-2 w-full rounded-xl bg-[#0c1411] border border-[#e0a43b]/25 px-4 py-3 text-base text-[#f8eedc] placeholder-[#6c7d74] focus:outline-none focus:border-[#e0a43b] transition-colors"
                  />
                </div>

                {/* Avatar picker */}
                <div className="mt-6">
                  <span className="block text-sm font-semibold text-[#e6dbc7]">
                    Выберите персонажа
                  </span>
                  <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {AVATAR_LIST.map((id) => {
                      const info = AVATAR_INFO[id];
                      const selected = playerAvatar === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onChangeAvatar(id)}
                          className={`group flex flex-col items-center text-center rounded-xl p-2.5 border transition-all ${
                            selected
                              ? 'bg-[#1c2b25] border-[#e0a43b] shadow-[0_0_16px_rgba(224,164,59,0.2)]'
                              : 'bg-[#0e1714] border-[#e0a43b]/15 hover:border-[#e0a43b]/40'
                          }`}
                        >
                          <PortraitAvatar
                            avatar={id}
                            name={info.label}
                            size="lg"
                            active={selected}
                          />
                          <span className="mt-2 text-xs font-semibold text-[#f3e9d8] leading-snug">
                            {info.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Primary CTA + Secondary join by code */}
              <div className="mt-8 pt-6 border-t border-[#e0a43b]/15 flex flex-col gap-4">
                <button
                  type="button"
                  disabled={!connected}
                  onClick={onCreateRoom}
                  className="w-full py-3.5 px-6 rounded-xl bg-[#e0a43b] hover:bg-[#eab34e] disabled:opacity-50 text-[#1a1308] font-bold text-base shadow-lg transition-colors whitespace-nowrap"
                >
                  {connected ? 'Создать комнату и получить ссылку' : 'Подключение к серверу...'}
                </button>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (joinCode.trim()) onJoinRoom(joinCode.trim());
                  }}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
                >
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Код комнаты (например, K7M4P2)"
                    className="flex-1 rounded-xl bg-[#0c1411] border border-[#e0a43b]/20 px-4 py-2.5 font-mono text-sm tracking-wider uppercase text-[#f8eedc] placeholder-[#6c7d74] focus:outline-none focus:border-[#e0a43b]"
                  />
                  <button
                    type="submit"
                    disabled={!connected || joinCode.trim().length < 4}
                    className="px-5 py-2.5 rounded-xl bg-[#1d2c26] hover:bg-[#273a32] disabled:opacity-45 border border-[#e0a43b]/25 text-sm font-semibold text-[#f4ede0] transition-colors whitespace-nowrap shrink-0"
                  >
                    Присоединиться
                  </button>
                </form>
              </div>
            </section>

            {/* Right column: Atmospheric Art Showcase */}
            <aside className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-[#e0a43b]/20 min-h-[320px] lg:min-h-full bg-[#101c17]">
              {!heroImgFailed ? (
                <img
                  src={HERO_CUP_IMG}
                  alt="Кожаный стаканчик Перудо с золотым солнцем и пятью резными кубиками"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover lg:h-full"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#1b362b] via-[#12221c] to-[#0a1310]" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#08100d]/95 via-[#08100d]/35 to-transparent flex flex-col justify-end p-6 sm:p-7">
                <p className="font-display text-2xl font-bold text-[#fbf3e4]">
                  Таверна Золотого Солнца
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[#cdd8d0]">
                  <span>До 4 игроков</span>
                  <span aria-hidden="true">·</span>
                  <span>Боты на свободных местах</span>
                  <span aria-hidden="true">·</span>
                  <span>5 кубиков у каждого</span>
                </div>
              </div>
            </aside>
          </div>
        ) : (
          /* Waiting Room Lobby */
          <div className="space-y-6">
            {/* Invite Link Header Panel */}
            <section className="rounded-2xl bg-[#131f1b] border border-[#e0a43b]/25 p-6 sm:p-7">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#9fb2a7]">
                    <span>Комната</span>
                    <span className="font-mono font-bold text-[#f2c15a] tracking-widest">
                      {room.code}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Игроков: {room.members.length} из {MAX_PLAYERS}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Ботов будет: {Math.max(0, MAX_PLAYERS - room.members.length)}
                    </span>
                  </div>
                  <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#fbf3e4]">
                    Пригласите друзей по ссылке
                  </h1>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 lg:min-w-[440px]">
                  <div className="flex-1 flex items-center gap-2 rounded-xl bg-[#0b1310] border border-[#e0a43b]/20 px-3.5 py-2.5 overflow-hidden">
                    <Link2 className="w-4 h-4 text-[#e0a43b] shrink-0" />
                    <span className="font-mono text-xs sm:text-sm text-[#d9e2dc] truncate">
                      {inviteUrl}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-colors whitespace-nowrap shrink-0 ${
                      copied
                        ? 'bg-[#2bb596] text-[#071f1a]'
                        : 'bg-[#e0a43b] hover:bg-[#eab34e] text-[#1a1308]'
                    }`}
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'Ссылка скопирована' : 'Скопировать ссылку'}
                  </button>
                </div>
              </div>
            </section>

            {/* 4-Seat Table Roster */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: MAX_PLAYERS }).map((_, slot) => {
                const member = room.members.find((m) => m.slot === slot);
                const cupStyle = CUP_COLOR_STYLES[CUP_COLORS[slot]];

                if (member) {
                  const isMe = member.id === clientId;
                  return (
                    <div
                      key={slot}
                      className={`rounded-2xl p-5 border flex flex-col justify-between transition-colors ${
                        isMe
                          ? 'bg-[#182721] border-[#e0a43b]/55'
                          : 'bg-[#131f1b] border-[#e0a43b]/20'
                      }`}
                    >
                      <div className="flex items-start gap-3.5">
                        <PortraitAvatar
                          avatar={member.avatar}
                          name={member.name}
                          size="lg"
                          active={isMe}
                        />
                        <div className="min-w-0">
                          <div className="text-xs text-[#9fb2a7]">
                            Место {slot + 1} · {cupStyle.label}
                          </div>
                          <div className="mt-0.5 text-base font-bold text-[#fbf3e4] truncate">
                            {member.name}
                            {isMe ? ' (вы)' : ''}
                          </div>
                          <div className="mt-1 text-xs font-medium text-[#e0a43b]">
                            {!member.connected
                              ? 'Переподключается...'
                              : member.isHost
                                ? 'Создатель стола'
                                : member.ready
                                  ? 'Готов к игре'
                                  : 'Ожидает старта'}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-[#e0a43b]/10 text-xs text-[#98aba0]">
                        {isMe
                          ? 'Ваше место за столом'
                          : !member.connected
                            ? 'Место закреплено за игроком'
                            : renderConnectionLabel(member.id)}
                      </div>
                    </div>
                  );
                }

                /* Empty seat automatically filled by a Bot */
                return (
                  <div
                    key={slot}
                    className="rounded-2xl p-5 border border-dashed border-[#e0a43b]/20 bg-[#0f1916]/85 flex flex-col justify-between"
                  >
                    <div className="flex items-start gap-3.5 opacity-85">
                      <PortraitAvatar
                        avatar="golem"
                        name={BOT_NAMES[slot]}
                        size="lg"
                      />
                      <div className="min-w-0">
                        <div className="text-xs text-[#899b90]">
                          Место {slot + 1} · {cupStyle.label}
                        </div>
                        <div className="mt-0.5 text-base font-bold text-[#d8e0da] truncate">
                          {BOT_NAMES[slot]}
                        </div>
                        <div className="mt-1 text-xs text-[#9fb2a7]">
                          Свободный слот
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 pt-3 border-t border-[#e0a43b]/10 text-xs text-[#87998f]">
                      Займёт бот, если друг не войдёт
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Bottom Controls: Quick Avatar Switch & Start / Ready */}
            <section className="rounded-2xl bg-[#131f1b] border border-[#e0a43b]/20 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium text-[#b9c4bc]">Ваш образ:</span>
                <div className="flex items-center gap-2">
                  {AVATAR_LIST.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChangeAvatar(id)}
                      title={AVATAR_INFO[id].label}
                      className={`rounded-xl p-0.5 transition-transform ${
                        (me?.avatar ?? playerAvatar) === id
                          ? 'ring-2 ring-[#e0a43b] scale-105'
                          : 'opacity-65 hover:opacity-100'
                      }`}
                    >
                      <PortraitAvatar avatar={id} name={AVATAR_INFO[id].label} size="sm" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {isHost ? (
                  <button
                    type="button"
                    onClick={onStartMatch}
                    className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-[#e0a43b] hover:bg-[#eab34e] text-[#1a1308] font-bold text-base shadow-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Начать игру
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onToggleReady}
                    className={`px-6 py-3 rounded-xl font-bold text-sm transition-colors whitespace-nowrap shrink-0 ${
                      me?.ready
                        ? 'bg-[#1c332b] text-[#5cd4b8] border border-[#2bb596]/45'
                        : 'bg-[#2bb596] hover:bg-[#34c7a6] text-[#071f1a]'
                    }`}
                  >
                    {me?.ready ? 'Вы готовы — ждём хоста' : 'Готов к игре'}
                  </button>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
