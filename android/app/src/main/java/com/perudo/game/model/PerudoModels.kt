package com.perudo.game.model

import kotlinx.serialization.Serializable

const val MAX_PLAYERS = 4
const val INITIAL_DICE = 5

val AVATAR_IDS = listOf("merchant", "priestess", "captain", "golem")
val CUP_COLORS = listOf("crimson", "emerald", "gold", "cobalt")
val BOT_NAMES = listOf("Бот Пако", "Бот Чоко", "Бот Инти", "Бот Лама")

@Serializable
data class RoomMember(
    val id: String,
    val slot: Int,
    val name: String,
    val avatar: String = "merchant",
    val cupColor: String = "crimson",
    val ready: Boolean = false,
    val isHost: Boolean = false,
    val connected: Boolean = true,
    val connectionSeq: Int = 1,
)

@Serializable
data class RoomState(
    val code: String,
    val hostId: String,
    val phase: String, // "lobby" | "playing"
    val members: List<RoomMember>,
)

@Serializable
data class Bid(
    val quantity: Int,
    val face: Int, // 1..6
    val playerSlot: Int,
)

@Serializable
data class SeatPlayerState(
    val slot: Int,
    val id: String,
    val name: String,
    val avatar: String,
    val cupColor: String,
    val isBot: Boolean,
    val isHost: Boolean,
    val disconnected: Boolean = false,
    val diceCount: Int,
    val dice: List<Int> = emptyList(),
    val eliminated: Boolean = false,
    val usedPalafico: Boolean = false,
    val lastSpeech: String? = null,
)

@Serializable
data class ShowdownResult(
    val kind: String, // "dudo" | "calza"
    val callerSlot: Int,
    val bidderSlot: Int,
    val bid: Bid,
    val actualCount: Int,
    val pacoWild: Boolean,
    val affectedSlot: Int,
    val diceDelta: Int, // -1 or +1
    val summaryText: String,
)

@Serializable
data class PerudoGameState(
    val round: Int,
    val phase: String, // "rolling" | "bidding" | "showdown" | "game_over"
    val isPalafico: Boolean,
    val palaficoOwnerSlot: Int? = null,
    val turnSlot: Int,
    val currentBid: Bid? = null,
    val bidHistory: List<Bid> = emptyList(),
    val totalDiceOnTable: Int,
    val players: List<SeatPlayerState>,
    val showdown: ShowdownResult? = null,
    val winnerSlot: Int? = null,
    val rollSeed: Int,
    val stateVersion: Int,
    val showdownEndsAt: Long? = null,
)

@Serializable
data class PlayerGameAction(
    val kind: String, // "bid" | "dudo" | "calza" | "next_round" | "rematch"
    val quantity: Int? = null,
    val face: Int? = null,
)

@Serializable
data class IceCandidateJson(
    val candidate: String = "",
    val sdpMid: String? = null,
    val sdpMLineIndex: Int = 0,
)

@Serializable
data class RtcSignalPayload(
    val kind: String, // "offer" | "answer" | "ice"
    val sdp: String? = null,
    val candidate: IceCandidateJson? = null,
)

@Serializable
data class P2PPacket(
    val type: String, // "ping" | "pong" | "game:state" | "game:action" | "game:sync_request"
    val ts: Double? = null,
    val state: PerudoGameState? = null,
    val action: PlayerGameAction? = null,
)

data class PeerLinkStatus(
    val peerId: String,
    val mode: String, // "connecting" | "webrtc" | "relay"
    val pingMs: Int? = null,
)
