import {
  AVATAR_LIST,
  CUP_COLORS,
  INITIAL_DICE,
  MAX_PLAYERS,
  type AvatarId,
  type Bid,
  type DieFace,
  type PerudoGameState,
  type PlayerGameAction,
  type RoomState,
  type SeatPlayerState,
} from '../shared/protocol';
import { BOT_NAMES } from './assets';
import { decideBotMove } from './bot';
import {
  canCallCalza,
  countMatchingDice,
  formatBidText,
  isValidBid,
} from './rules';

interface InternalSeat extends SeatPlayerState {
  trueDice: DieFace[];
}

export class PerudoHostEngine {
  private seats: InternalSeat[] = [];
  private round = 1;
  private phase: PerudoGameState['phase'] = 'rolling';
  private isPalafico = false;
  private palaficoOwnerSlot: number | null = null;
  private turnSlot = 0;
  private currentBid: Bid | null = null;
  private bidHistory: Bid[] = [];
  private showdown: PerudoGameState['showdown'] = null;
  private winnerSlot: number | null = null;
  private rollSeed = 1;
  private stateVersion = 1;
  private showdownEndsAt: number | null = null;

  private pendingNextStarter = 0;
  private pendingNextPalaficoOwner: number | null = null;

  private rollTimer: number | null = null;
  private botTimer: number | null = null;
  private showdownTimer: number | null = null;
  private disposed = false;

  private onStateChanged: () => void;

  constructor(room: RoomState, onStateChanged: () => void) {
    this.onStateChanged = onStateChanged;
    this.initSeatsFromRoom(room);
    this.startRound(0, null);
  }

  public dispose(): void {
    this.disposed = true;
    this.clearTimers();
  }

  private clearTimers(): void {
    if (this.rollTimer !== null) {
      window.clearTimeout(this.rollTimer);
      this.rollTimer = null;
    }
    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.showdownTimer !== null) {
      window.clearTimeout(this.showdownTimer);
      this.showdownTimer = null;
    }
  }

  private initSeatsFromRoom(room: RoomState): void {
    const memberBySlot = new Map(room.members.map((m) => [m.slot, m]));
    const usedAvatars = new Set<AvatarId>(room.members.map((m) => m.avatar));

    const nextBotAvatar = (): AvatarId => {
      if (!usedAvatars.has('golem')) {
        usedAvatars.add('golem');
        return 'golem';
      }
      const unused = AVATAR_LIST.find((a) => !usedAvatars.has(a));
      if (unused) {
        usedAvatars.add(unused);
        return unused;
      }
      return 'golem';
    };

    const seats: InternalSeat[] = [];
    for (let slot = 0; slot < MAX_PLAYERS; slot++) {
      const member = memberBySlot.get(slot);
      if (member) {
        seats.push({
          slot,
          id: member.id,
          name: member.name,
          avatar: member.avatar,
          cupColor: member.cupColor ?? CUP_COLORS[slot],
          isBot: false,
          isHost: member.isHost,
          disconnected: !member.connected,
          diceCount: INITIAL_DICE,
          dice: [],
          trueDice: [],
          eliminated: false,
          usedPalafico: false,
          lastSpeech: null,
        });
      } else {
        seats.push({
          slot,
          id: `bot_${slot}`,
          name: BOT_NAMES[slot] ?? `Бот ${slot + 1}`,
          avatar: nextBotAvatar(),
          cupColor: CUP_COLORS[slot],
          isBot: true,
          isHost: false,
          disconnected: false,
          diceCount: INITIAL_DICE,
          dice: [],
          trueDice: [],
          eliminated: false,
          usedPalafico: false,
          lastSpeech: null,
        });
      }
    }

    this.seats = seats;
  }

  /**
   * Synchronizes human connections mid-match:
   * - If a human temporarily disconnects, bot autopilot covers their turns without deleting their seat.
   * - If they reconnect (same token or by link) or a new friend takes over a bot slot, they immediately
   *   resume control with all their dice intact!
   */
  public syncRoomMembers(room: RoomState): void {
    const memberBySlot = new Map(room.members.map((m) => [m.slot, m]));
    let changed = false;
    let reconnectedCurrentTurn = false;

    for (const seat of this.seats) {
      const member = memberBySlot.get(seat.slot);

      if (!member) {
        // Member explicitly left the room — convert seat permanently into a bot
        if (!seat.isBot) {
          seat.isBot = true;
          seat.disconnected = false;
          seat.id = `bot_${seat.slot}`;
          seat.name = BOT_NAMES[seat.slot] ?? `Бот ${seat.slot + 1}`;
          seat.lastSpeech = 'Бот подхватил игру';
          changed = true;
        }
        continue;
      }

      if (member.connected) {
        const wasOfflineOrBot = seat.disconnected || seat.isBot || seat.id !== member.id;
        if (wasOfflineOrBot) {
          seat.id = member.id;
          seat.name = member.name;
          seat.avatar = member.avatar;
          seat.isBot = false;
          seat.isHost = member.isHost;
          seat.disconnected = false;
          seat.lastSpeech = 'Вернулся в игру!';
          changed = true;
          if (this.turnSlot === seat.slot) {
            reconnectedCurrentTurn = true;
          }
        }
      } else {
        // Human dropped connection — keep their seat reserved and let bot autopilot cover turns
        if (!seat.disconnected || seat.id !== member.id) {
          seat.id = member.id;
          seat.isBot = false;
          seat.disconnected = true;
          seat.lastSpeech = 'Связь пропала — бот страхует';
          changed = true;
        }
      }
    }

    if (changed) {
      if (reconnectedCurrentTurn && this.botTimer !== null) {
        window.clearTimeout(this.botTimer);
        this.botTimer = null;
      }
      this.bumpAndEmit();
      if (this.phase === 'bidding') {
        this.scheduleBotIfNeeded();
      }
    }
  }

  public rematch(room: RoomState): void {
    this.clearTimers();
    this.round = 1;
    this.winnerSlot = null;
    this.showdown = null;
    this.currentBid = null;
    this.bidHistory = [];
    this.initSeatsFromRoom(room);
    this.startRound(0, null);
  }

  private rollDice(count: number): DieFace[] {
    const out: DieFace[] = [];
    for (let i = 0; i < count; i++) {
      out.push((Math.floor(Math.random() * 6) + 1) as DieFace);
    }
    return out.sort((a, b) => a - b);
  }

  private getTotalDice(): number {
    return this.seats.reduce((sum, s) => sum + (s.eliminated ? 0 : s.diceCount), 0);
  }

  private getAliveSeats(): InternalSeat[] {
    return this.seats.filter((s) => !s.eliminated && s.diceCount > 0);
  }

  private getNextAliveSlot(fromSlot: number): number {
    for (let offset = 1; offset <= MAX_PLAYERS; offset++) {
      const candidate = (fromSlot + offset) % MAX_PLAYERS;
      const seat = this.seats[candidate];
      if (seat && !seat.eliminated && seat.diceCount > 0) {
        return candidate;
      }
    }
    return fromSlot;
  }

  private startRound(starterSlot: number, palaficoOwner: number | null): void {
    this.clearTimers();

    const alive = this.getAliveSeats();
    if (alive.length <= 1) {
      this.phase = 'game_over';
      this.winnerSlot = alive[0]?.slot ?? 0;
      this.showdownEndsAt = null;
      this.bumpAndEmit();
      return;
    }

    let actualStarter = starterSlot;
    if (this.seats[actualStarter]?.eliminated || this.seats[actualStarter]?.diceCount <= 0) {
      actualStarter = this.getNextAliveSlot(actualStarter);
    }

    const usePalafico = palaficoOwner !== null && alive.length > 2;
    this.isPalafico = usePalafico;
    this.palaficoOwnerSlot = usePalafico ? palaficoOwner : null;

    this.currentBid = null;
    this.bidHistory = [];
    this.showdown = null;
    this.showdownEndsAt = null;
    this.turnSlot = actualStarter;
    this.phase = 'rolling';
    this.rollSeed += 1;

    for (const seat of this.seats) {
      seat.lastSpeech = null;
      seat.trueDice = seat.eliminated ? [] : this.rollDice(seat.diceCount);
    }

    this.bumpAndEmit();

    this.rollTimer = window.setTimeout(() => {
      if (this.disposed) return;
      this.phase = 'bidding';
      this.bumpAndEmit();
      this.scheduleBotIfNeeded();
    }, 820);
  }

  public handleAction(fromClientId: string, action: PlayerGameAction): void {
    if (this.disposed) return;

    const actorSeat = this.seats.find((s) => !s.isBot && s.id === fromClientId);
    if (!actorSeat) return;

    if (action.kind === 'next_round') {
      if (this.phase === 'showdown' && actorSeat.isHost) {
        this.advanceFromShowdown();
      }
      return;
    }

    if (action.kind === 'rematch') {
      return;
    }

    if (this.phase !== 'bidding') return;
    if (this.turnSlot !== actorSeat.slot) return;

    if (action.kind === 'bid') {
      this.applyBid(actorSeat.slot, action.quantity, action.face, null);
    } else if (action.kind === 'dudo') {
      this.applyDudo(actorSeat.slot, 'Не верю!');
    } else if (action.kind === 'calza') {
      this.applyCalza(actorSeat.slot, 'Точно столько!');
    }
  }

  private applyBid(
    slot: number,
    quantity: number,
    face: DieFace,
    customSpeech: string | null
  ): void {
    const seat = this.seats[slot];
    if (!seat || seat.eliminated) return;

    const totalDice = this.getTotalDice();
    if (!isValidBid(quantity, face, this.currentBid, this.isPalafico, seat.diceCount, totalDice)) {
      return;
    }

    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }

    const bid: Bid = { quantity, face, playerSlot: slot };
    this.currentBid = bid;
    this.bidHistory = [...this.bidHistory, bid];
    seat.lastSpeech = customSpeech ?? `Ставлю ${formatBidText(bid)}`;
    this.turnSlot = this.getNextAliveSlot(slot);

    this.bumpAndEmit();
    this.scheduleBotIfNeeded();
  }

  private applyDudo(callerSlot: number, speech: string): void {
    if (!this.currentBid) return;
    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }

    const bid = this.currentBid;
    const caller = this.seats[callerSlot];
    const bidder = this.seats[bid.playerSlot];
    caller.lastSpeech = speech;

    const actualCount = countMatchingDice(
      this.seats.map((s) => (s.eliminated ? [] : s.trueDice)),
      bid.face,
      this.isPalafico
    );

    const bidWasTrue = actualCount >= bid.quantity;
    const loserSlot = bidWasTrue ? callerSlot : bid.playerSlot;
    const loser = this.seats[loserSlot];

    loser.diceCount = Math.max(0, loser.diceCount - 1);
    if (loser.diceCount === 0) {
      loser.eliminated = true;
    }

    let nextPalaficoOwner: number | null = null;
    if (!loser.eliminated && loser.diceCount === 1 && !loser.usedPalafico) {
      loser.usedPalafico = true;
      nextPalaficoOwner = loser.slot;
    }

    const summaryText = bidWasTrue
      ? `Ставка ${bidder.name} подтвердилась (${actualCount} из ${bid.quantity}) — ${caller.name} теряет кубик.`
      : `Блеф раскрыт! На столе всего ${actualCount} (вместо ${bid.quantity}) — ${bidder.name} теряет кубик.`;

    this.showdown = {
      kind: 'dudo',
      callerSlot,
      bidderSlot: bid.playerSlot,
      bid,
      actualCount,
      pacoWild: !this.isPalafico && bid.face !== 1,
      affectedSlot: loserSlot,
      diceDelta: -1,
      summaryText,
    };

    this.pendingNextStarter = loser.eliminated ? this.getNextAliveSlot(loserSlot) : loserSlot;
    this.pendingNextPalaficoOwner = nextPalaficoOwner;
    this.enterShowdown();
  }

  private applyCalza(callerSlot: number, speech: string): void {
    if (!this.currentBid) return;
    if (
      !canCallCalza(this.seats, this.currentBid, this.isPalafico, this.turnSlot, callerSlot)
    ) {
      return;
    }

    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }

    const bid = this.currentBid;
    const caller = this.seats[callerSlot];
    caller.lastSpeech = speech;

    const actualCount = countMatchingDice(
      this.seats.map((s) => (s.eliminated ? [] : s.trueDice)),
      bid.face,
      this.isPalafico
    );

    const exactHit = actualCount === bid.quantity;
    let diceDelta: -1 | 1 = -1;
    let nextPalaficoOwner: number | null = null;

    if (exactHit) {
      caller.diceCount = Math.min(INITIAL_DICE, caller.diceCount + 1);
      diceDelta = 1;
    } else {
      caller.diceCount = Math.max(0, caller.diceCount - 1);
      if (caller.diceCount === 0) {
        caller.eliminated = true;
      } else if (caller.diceCount === 1 && !caller.usedPalafico) {
        caller.usedPalafico = true;
        nextPalaficoOwner = caller.slot;
      }
      diceDelta = -1;
    }

    const summaryText = exactHit
      ? `Точное попадание! На столе ровно ${actualCount} — ${caller.name} возвращает +1 кубик!`
      : `Промах! На столе ${actualCount} вместо ${bid.quantity} — ${caller.name} теряет кубик.`;

    this.showdown = {
      kind: 'calza',
      callerSlot,
      bidderSlot: bid.playerSlot,
      bid,
      actualCount,
      pacoWild: !this.isPalafico && bid.face !== 1,
      affectedSlot: callerSlot,
      diceDelta,
      summaryText,
    };

    this.pendingNextStarter = caller.eliminated ? this.getNextAliveSlot(callerSlot) : callerSlot;
    this.pendingNextPalaficoOwner = nextPalaficoOwner;
    this.enterShowdown();
  }

  private enterShowdown(): void {
    const alive = this.getAliveSeats();
    if (alive.length <= 1) {
      this.phase = 'game_over';
      this.winnerSlot = alive[0]?.slot ?? 0;
      this.showdownEndsAt = null;
      this.bumpAndEmit();
      return;
    }

    this.phase = 'showdown';
    const showdownDelayMs = 6800;
    this.showdownEndsAt = Date.now() + showdownDelayMs;
    this.bumpAndEmit();

    this.showdownTimer = window.setTimeout(() => {
      if (this.disposed) return;
      this.advanceFromShowdown();
    }, showdownDelayMs);
  }

  private advanceFromShowdown(): void {
    if (this.phase !== 'showdown') return;
    if (this.showdownTimer !== null) {
      window.clearTimeout(this.showdownTimer);
      this.showdownTimer = null;
    }
    this.round += 1;
    this.startRound(this.pendingNextStarter, this.pendingNextPalaficoOwner);
  }

  private scheduleBotIfNeeded(): void {
    if (this.disposed || this.phase !== 'bidding') return;
    const currentSeat = this.seats[this.turnSlot];
    const shouldAutopilot =
      Boolean(currentSeat) &&
      !currentSeat.eliminated &&
      (currentSeat.isBot || currentSeat.disconnected);
    if (!shouldAutopilot) return;

    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
    }

    // Give a disconnected human a slightly longer pause (2.5s) in case they reconnect immediately
    const delay = currentSeat.disconnected
      ? 2500
      : 850 + Math.floor(Math.random() * 600);

    this.botTimer = window.setTimeout(() => {
      if (this.disposed || this.phase !== 'bidding' || this.turnSlot !== currentSeat.slot) return;
      if (!currentSeat.isBot && !currentSeat.disconnected) return;

      const decision = decideBotMove({
        botSlot: currentSeat.slot,
        botDice: currentSeat.trueDice,
        players: this.seats,
        currentBid: this.currentBid,
        isPalafico: this.isPalafico,
        totalDiceOnTable: this.getTotalDice(),
      });

      const prefix = currentSeat.disconnected ? '(бот) ' : '';

      if (decision.kind === 'bid' && decision.quantity && decision.face) {
        this.applyBid(currentSeat.slot, decision.quantity, decision.face, prefix + decision.speech);
      } else if (decision.kind === 'calza') {
        this.applyCalza(currentSeat.slot, prefix + decision.speech);
      } else {
        this.applyDudo(currentSeat.slot, prefix + decision.speech);
      }
    }, delay);
  }

  private bumpAndEmit(): void {
    this.stateVersion += 1;
    this.onStateChanged();
  }

  public getViewForClient(viewerClientId: string): PerudoGameState {
    const revealAll = this.phase === 'showdown' || this.phase === 'game_over';

    const players: SeatPlayerState[] = this.seats.map((seat) => {
      const canSeeDice = revealAll || (!seat.isBot && seat.id === viewerClientId);
      return {
        slot: seat.slot,
        id: seat.id,
        name: seat.name,
        avatar: seat.avatar,
        cupColor: seat.cupColor,
        isBot: seat.isBot,
        isHost: seat.isHost,
        disconnected: seat.disconnected,
        diceCount: seat.diceCount,
        dice: canSeeDice ? [...seat.trueDice] : [],
        eliminated: seat.eliminated,
        usedPalafico: seat.usedPalafico,
        lastSpeech: seat.lastSpeech,
      };
    });

    return {
      round: this.round,
      phase: this.phase,
      isPalafico: this.isPalafico,
      palaficoOwnerSlot: this.palaficoOwnerSlot,
      turnSlot: this.turnSlot,
      currentBid: this.currentBid ? { ...this.currentBid } : null,
      bidHistory: this.bidHistory.slice(-6).map((b) => ({ ...b })),
      totalDiceOnTable: this.getTotalDice(),
      players,
      showdown: this.showdown ? { ...this.showdown } : null,
      winnerSlot: this.winnerSlot,
      rollSeed: this.rollSeed,
      stateVersion: this.stateVersion,
      showdownEndsAt: this.showdownEndsAt,
    };
  }
}
