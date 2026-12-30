package com.perudo.game.game

import com.perudo.game.model.AVATAR_IDS
import com.perudo.game.model.BOT_NAMES
import com.perudo.game.model.Bid
import com.perudo.game.model.CUP_COLORS
import com.perudo.game.model.INITIAL_DICE
import com.perudo.game.model.MAX_PLAYERS
import com.perudo.game.model.PerudoGameState
import com.perudo.game.model.PlayerGameAction
import com.perudo.game.model.RoomState
import com.perudo.game.model.SeatPlayerState
import com.perudo.game.model.ShowdownResult
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.max
import kotlin.math.min
import kotlin.random.Random

class PerudoHostEngine(
    private val scope: CoroutineScope,
    initialRoom: RoomState,
    private val onStateChanged: () -> Unit,
) {
    private data class InternalSeat(
        val slot: Int,
        var id: String,
        var name: String,
        var avatar: String,
        var cupColor: String,
        var isBot: Boolean,
        var isHost: Boolean,
        var disconnected: Boolean,
        var diceCount: Int,
        var trueDice: List<Int>,
        var eliminated: Boolean,
        var usedPalafico: Boolean,
        var lastSpeech: String?,
    ) {
        fun toPublic(revealDice: Boolean): SeatPlayerState = SeatPlayerState(
            slot = slot,
            id = id,
            name = name,
            avatar = avatar,
            cupColor = cupColor,
            isBot = isBot,
            isHost = isHost,
            disconnected = disconnected,
            diceCount = diceCount,
            dice = if (revealDice) trueDice.toList() else emptyList(),
            eliminated = eliminated,
            usedPalafico = usedPalafico,
            lastSpeech = lastSpeech,
        )
    }

    private val lock = Any()
    private var seats = mutableListOf<InternalSeat>()
    private var round = 1
    private var phase = "rolling"
    private var isPalafico = false
    private var palaficoOwnerSlot: Int? = null
    private var turnSlot = 0
    private var currentBid: Bid? = null
    private var bidHistory = mutableListOf<Bid>()
    private var showdown: ShowdownResult? = null
    private var winnerSlot: Int? = null
    private var rollSeed = 1
    private var stateVersion = 1
    private var showdownEndsAt: Long? = null

    private var pendingNextStarter = 0
    private var pendingNextPalaficoOwner: Int? = null

    private var rollJob: Job? = null
    private var botJob: Job? = null
    private var showdownJob: Job? = null
    private var disposed = false

    init {
        initSeatsFromRoom(initialRoom)
        startRound(0, null)
    }

    fun dispose() {
        synchronized(lock) {
            disposed = true
            clearJobs()
        }
    }

    private fun clearJobs() {
        rollJob?.cancel()
        rollJob = null
        botJob?.cancel()
        botJob = null
        showdownJob?.cancel()
        showdownJob = null
    }

    private fun initSeatsFromRoom(room: RoomState) {
        val memberBySlot = room.members.associateBy { it.slot }
        val usedAvatars = room.members.map { it.avatar }.toMutableSet()

        fun nextBotAvatar(): String {
            if ("golem" !in usedAvatars) {
                usedAvatars.add("golem")
                return "golem"
            }
            val unused = AVATAR_IDS.firstOrNull { it !in usedAvatars }
            if (unused != null) {
                usedAvatars.add(unused)
                return unused
            }
            return "golem"
        }

        val list = mutableListOf<InternalSeat>()
        for (slot in 0 until MAX_PLAYERS) {
            val member = memberBySlot[slot]
            if (member != null) {
                list.add(
                    InternalSeat(
                        slot = slot,
                        id = member.id,
                        name = member.name,
                        avatar = member.avatar,
                        cupColor = member.cupColor.ifBlank { CUP_COLORS[slot] },
                        isBot = false,
                        isHost = member.isHost,
                        disconnected = !member.connected,
                        diceCount = INITIAL_DICE,
                        trueDice = emptyList(),
                        eliminated = false,
                        usedPalafico = false,
                        lastSpeech = null,
                    )
                )
            } else {
                list.add(
                    InternalSeat(
                        slot = slot,
                        id = "bot_$slot",
                        name = BOT_NAMES.getOrElse(slot) { "Бот ${slot + 1}" },
                        avatar = nextBotAvatar(),
                        cupColor = CUP_COLORS[slot],
                        isBot = true,
                        isHost = false,
                        disconnected = false,
                        diceCount = INITIAL_DICE,
                        trueDice = emptyList(),
                        eliminated = false,
                        usedPalafico = false,
                        lastSpeech = null,
                    )
                )
            }
        }
        seats = list
    }

    fun syncRoomMembers(room: RoomState) {
        var shouldEmit = false
        synchronized(lock) {
            if (disposed) return
            val memberBySlot = room.members.associateBy { it.slot }
            var reconnectedCurrentTurn = false

            for (seat in seats) {
                val member = memberBySlot[seat.slot]
                if (member == null) {
                    if (!seat.isBot) {
                        seat.isBot = true
                        seat.disconnected = false
                        seat.id = "bot_${seat.slot}"
                        seat.name = BOT_NAMES.getOrElse(seat.slot) { "Бот ${seat.slot + 1}" }
                        seat.lastSpeech = "Бот подхватил игру"
                        shouldEmit = true
                    }
                    continue
                }

                if (member.connected) {
                    if (seat.disconnected || seat.isBot || seat.id != member.id) {
                        seat.id = member.id
                        seat.name = member.name
                        seat.avatar = member.avatar
                        seat.isBot = false
                        seat.isHost = member.isHost
                        seat.disconnected = false
                        seat.lastSpeech = "Вернулся в игру!"
                        shouldEmit = true
                        if (turnSlot == seat.slot) reconnectedCurrentTurn = true
                    }
                } else {
                    if (!seat.disconnected || seat.id != member.id) {
                        seat.id = member.id
                        seat.isBot = false
                        seat.disconnected = true
                        seat.lastSpeech = "Связь пропала — бот страхует"
                        shouldEmit = true
                    }
                }
            }

            if (shouldEmit) {
                if (reconnectedCurrentTurn) {
                    botJob?.cancel()
                    botJob = null
                }
                stateVersion += 1
                if (phase == "bidding") scheduleBotIfNeeded()
            }
        }
        if (shouldEmit) onStateChanged()
    }

    fun rematch(room: RoomState) {
        synchronized(lock) {
            if (disposed) return
            clearJobs()
            round = 1
            winnerSlot = null
            showdown = null
            currentBid = null
            bidHistory.clear()
            initSeatsFromRoom(room)
            startRoundLocked(0, null)
        }
        onStateChanged()
    }

    private fun rollDice(count: Int): List<Int> =
        List(count) { Random.nextInt(1, 7) }.sorted()

    private fun getTotalDiceLocked(): Int =
        seats.sumOf { if (it.eliminated) 0 else it.diceCount }

    private fun getAliveSeatsLocked(): List<InternalSeat> =
        seats.filter { !it.eliminated && it.diceCount > 0 }

    private fun getNextAliveSlotLocked(fromSlot: Int): Int {
        for (offset in 1..MAX_PLAYERS) {
            val idx = (fromSlot + offset) % MAX_PLAYERS
            val s = seats.getOrNull(idx)
            if (s != null && !s.eliminated && s.diceCount > 0) return idx
        }
        return fromSlot
    }

    private fun startRound(starterSlot: Int, palaficoOwner: Int?) {
        synchronized(lock) {
            startRoundLocked(starterSlot, palaficoOwner)
        }
        onStateChanged()
    }

    private fun startRoundLocked(starterSlot: Int, palaficoOwner: Int?) {
        clearJobs()
        val alive = getAliveSeatsLocked()
        if (alive.size <= 1) {
            phase = "game_over"
            winnerSlot = alive.firstOrNull()?.slot ?: 0
            showdownEndsAt = null
            stateVersion += 1
            return
        }

        var starter = starterSlot
        val starterSeat = seats.getOrNull(starter)
        if (starterSeat == null || starterSeat.eliminated || starterSeat.diceCount <= 0) {
            starter = getNextAliveSlotLocked(starter)
        }

        val usePalafico = palaficoOwner != null && alive.size > 2
        isPalafico = usePalafico
        palaficoOwnerSlot = if (usePalafico) palaficoOwner else null

        currentBid = null
        bidHistory.clear()
        showdown = null
        showdownEndsAt = null
        turnSlot = starter
        phase = "rolling"
        rollSeed += 1

        for (seat in seats) {
            seat.lastSpeech = null
            seat.trueDice = if (seat.eliminated) emptyList() else rollDice(seat.diceCount)
        }
        stateVersion += 1

        rollJob = scope.launch {
            delay(820L)
            var emit = false
            synchronized(lock) {
                if (!disposed && phase == "rolling") {
                    phase = "bidding"
                    stateVersion += 1
                    scheduleBotIfNeeded()
                    emit = true
                }
            }
            if (emit) onStateChanged()
        }
    }

    fun handleAction(fromClientId: String, action: PlayerGameAction) {
        var emit = false
        synchronized(lock) {
            if (disposed) return
            val actor = seats.firstOrNull { !it.isBot && it.id == fromClientId } ?: return

            if (action.kind == "next_round") {
                if (phase == "showdown" && actor.isHost) {
                    advanceFromShowdownLocked()
                    emit = true
                }
            } else if (phase == "bidding" && turnSlot == actor.slot) {
                when (action.kind) {
                    "bid" -> {
                        val qty = action.quantity ?: return
                        val face = action.face ?: return
                        emit = applyBidLocked(actor.slot, qty, face, null)
                    }
                    "dudo" -> emit = applyDudoLocked(actor.slot, "Не верю!")
                    "calza" -> emit = applyCalzaLocked(actor.slot, "Точно столько!")
                }
            }
        }
        if (emit) onStateChanged()
    }

    private fun applyBidLocked(slot: Int, quantity: Int, face: Int, speech: String?): Boolean {
        val seat = seats.getOrNull(slot) ?: return false
        if (seat.eliminated) return false
        val total = getTotalDiceLocked()
        if (!PerudoRules.isValidBid(quantity, face, currentBid, isPalafico, seat.diceCount, total)) {
            return false
        }
        botJob?.cancel()
        botJob = null

        val bid = Bid(quantity = quantity, face = face, playerSlot = slot)
        currentBid = bid
        bidHistory.add(bid)
        seat.lastSpeech = speech ?: "Ставлю ${PerudoRules.formatBidText(quantity, face)}"
        turnSlot = getNextAliveSlotLocked(slot)
        stateVersion += 1
        scheduleBotIfNeeded()
        return true
    }

    private fun applyDudoLocked(callerSlot: Int, speech: String): Boolean {
        val bid = currentBid ?: return false
        botJob?.cancel()
        botJob = null

        val caller = seats[callerSlot]
        val bidder = seats[bid.playerSlot]
        caller.lastSpeech = speech

        val actualCount = PerudoRules.countMatchingDice(
            seats.map { if (it.eliminated) emptyList() else it.trueDice },
            bid.face,
            isPalafico,
        )

        val bidWasTrue = actualCount >= bid.quantity
        val loserSlot = if (bidWasTrue) callerSlot else bid.playerSlot
        val loser = seats[loserSlot]

        loser.diceCount = max(0, loser.diceCount - 1)
        if (loser.diceCount == 0) loser.eliminated = true

        var nextPalafico: Int? = null
        if (!loser.eliminated && loser.diceCount == 1 && !loser.usedPalafico) {
            loser.usedPalafico = true
            nextPalafico = loser.slot
        }

        val summary = if (bidWasTrue) {
            "Ставка ${bidder.name} подтвердилась ($actualCount из ${bid.quantity}) — ${caller.name} теряет кубик."
        } else {
            "Блеф раскрыт! На столе всего $actualCount (вместо ${bid.quantity}) — ${bidder.name} теряет кубик."
        }

        showdown = ShowdownResult(
            kind = "dudo",
            callerSlot = callerSlot,
            bidderSlot = bid.playerSlot,
            bid = bid,
            actualCount = actualCount,
            pacoWild = !isPalafico && bid.face != 1,
            affectedSlot = loserSlot,
            diceDelta = -1,
            summaryText = summary,
        )

        pendingNextStarter = if (loser.eliminated) getNextAliveSlotLocked(loserSlot) else loserSlot
        pendingNextPalaficoOwner = nextPalafico
        enterShowdownLocked()
        return true
    }

    private fun applyCalzaLocked(callerSlot: Int, speech: String): Boolean {
        val bid = currentBid ?: return false
        val publicSeats = seats.map { it.toPublic(false) }
        if (!PerudoRules.canCallCalza(publicSeats, bid, isPalafico, turnSlot, callerSlot)) {
            return false
        }
        botJob?.cancel()
        botJob = null

        val caller = seats[callerSlot]
        caller.lastSpeech = speech

        val actualCount = PerudoRules.countMatchingDice(
            seats.map { if (it.eliminated) emptyList() else it.trueDice },
            bid.face,
            isPalafico,
        )

        val exactHit = actualCount == bid.quantity
        val delta: Int
        var nextPalafico: Int? = null
        if (exactHit) {
            caller.diceCount = min(INITIAL_DICE, caller.diceCount + 1)
            delta = 1
        } else {
            caller.diceCount = max(0, caller.diceCount - 1)
            if (caller.diceCount == 0) {
                caller.eliminated = true
            } else if (caller.diceCount == 1 && !caller.usedPalafico) {
                caller.usedPalafico = true
                nextPalafico = caller.slot
            }
            delta = -1
        }

        val summary = if (exactHit) {
            "Точное попадание! На столе ровно $actualCount — ${caller.name} возвращает +1 кубик!"
        } else {
            "Промах! На столе $actualCount вместо ${bid.quantity} — ${caller.name} теряет кубик."
        }

        showdown = ShowdownResult(
            kind = "calza",
            callerSlot = callerSlot,
            bidderSlot = bid.playerSlot,
            bid = bid,
            actualCount = actualCount,
            pacoWild = !isPalafico && bid.face != 1,
            affectedSlot = callerSlot,
            diceDelta = delta,
            summaryText = summary,
        )

        pendingNextStarter = if (caller.eliminated) getNextAliveSlotLocked(callerSlot) else callerSlot
        pendingNextPalaficoOwner = nextPalafico
        enterShowdownLocked()
        return true
    }

    private fun enterShowdownLocked() {
        val alive = getAliveSeatsLocked()
        if (alive.size <= 1) {
            phase = "game_over"
            winnerSlot = alive.firstOrNull()?.slot ?: 0
            showdownEndsAt = null
            stateVersion += 1
            return
        }

        phase = "showdown"
        val delayMs = 6800L
        showdownEndsAt = System.currentTimeMillis() + delayMs
        stateVersion += 1

        showdownJob?.cancel()
        showdownJob = scope.launch {
            delay(delayMs)
            var emit = false
            synchronized(lock) {
                if (!disposed && phase == "showdown") {
                    advanceFromShowdownLocked()
                    emit = true
                }
            }
            if (emit) onStateChanged()
        }
    }

    private fun advanceFromShowdownLocked() {
        showdownJob?.cancel()
        showdownJob = null
        round += 1
        startRoundLocked(pendingNextStarter, pendingNextPalaficoOwner)
    }

    private fun scheduleBotIfNeeded() {
        if (disposed || phase != "bidding") return
        val current = seats.getOrNull(turnSlot) ?: return
        if (current.eliminated || (!current.isBot && !current.disconnected)) return

        botJob?.cancel()
        val thinkDelay = if (current.disconnected) 2500L else Random.nextLong(850L, 1450L)

        botJob = scope.launch {
            delay(thinkDelay)
            var emit = false
            synchronized(lock) {
                if (disposed || phase != "bidding" || turnSlot != current.slot) return@synchronized
                if (!current.isBot && !current.disconnected) return@synchronized

                val decision = PerudoBot.decideMove(
                    botSlot = current.slot,
                    botDice = current.trueDice,
                    players = seats.map { it.toPublic(false) },
                    currentBid = currentBid,
                    isPalafico = isPalafico,
                    totalDiceOnTable = getTotalDiceLocked(),
                )
                val prefix = if (current.disconnected) "(бот) " else ""
                emit = when (decision.kind) {
                    "bid" -> applyBidLocked(
                        current.slot,
                        decision.quantity ?: 1,
                        decision.face ?: 2,
                        prefix + decision.speech,
                    )
                    "calza" -> applyCalzaLocked(current.slot, prefix + decision.speech)
                    else -> applyDudoLocked(current.slot, prefix + decision.speech)
                }
            }
            if (emit) onStateChanged()
        }
    }

    fun getViewForClient(viewerClientId: String): PerudoGameState = synchronized(lock) {
        val revealAll = phase == "showdown" || phase == "game_over"
        PerudoGameState(
            round = round,
            phase = phase,
            isPalafico = isPalafico,
            palaficoOwnerSlot = palaficoOwnerSlot,
            turnSlot = turnSlot,
            currentBid = currentBid,
            bidHistory = bidHistory.takeLast(6),
            totalDiceOnTable = getTotalDiceLocked(),
            players = seats.map { seat ->
                val canSee = revealAll || (!seat.isBot && seat.id == viewerClientId)
                seat.toPublic(canSee)
            },
            showdown = showdown,
            winnerSlot = winnerSlot,
            rollSeed = rollSeed,
            stateVersion = stateVersion,
            showdownEndsAt = showdownEndsAt,
        )
    }
}
