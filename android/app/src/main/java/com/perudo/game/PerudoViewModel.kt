package com.perudo.game

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.perudo.game.audio.PerudoSoundEngine
import com.perudo.game.game.PerudoHostEngine
import com.perudo.game.model.P2PPacket
import com.perudo.game.model.PeerLinkStatus
import com.perudo.game.model.PerudoGameState
import com.perudo.game.model.PlayerGameAction
import com.perudo.game.model.RoomState
import com.perudo.game.net.PerudoNetworkCallbacks
import com.perudo.game.net.PerudoNetworkClient
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.util.UUID

data class PerudoUiState(
    val connected: Boolean = false,
    val clientId: String? = null,
    val room: RoomState? = null,
    val gameState: PerudoGameState? = null,
    val peerLinks: Map<String, PeerLinkStatus> = emptyMap(),
    val error: String? = null,
    val playerName: String = "",
    val playerAvatar: String = "merchant",
    val serverUrl: String = BuildConfig.DEFAULT_SERVER_URL,
    val pendingDeepLinkCode: String = "",
    val lastRoomCode: String = "",
    val muted: Boolean = false,
)

class PerudoViewModel(app: Application) : AndroidViewModel(app) {
    private val prefs = app.getSharedPreferences("perudo_prefs", Context.MODE_PRIVATE)
    private val sound = PerudoSoundEngine(viewModelScope)

    private val playerToken: String = prefs.getString("player_token", null)
        ?: "pt_${UUID.randomUUID().toString().replace("-", "").take(14)}".also {
            prefs.edit().putString("player_token", it).apply()
        }

    private val initialServerUrl: String = run {
        val saved = prefs.getString("server_url", null)?.trim().orEmpty()
        if (saved.isBlank() || saved.contains("ais-pre-2u3cwumnduxub6mbafvlvr")) {
            prefs.edit().putString("server_url", BuildConfig.DEFAULT_SERVER_URL).apply()
            BuildConfig.DEFAULT_SERVER_URL
        } else {
            saved
        }
    }

    private val _uiState = MutableStateFlow(
        PerudoUiState(
            playerName = prefs.getString("player_name", "") ?: "",
            playerAvatar = prefs.getString("player_avatar", "merchant") ?: "merchant",
            serverUrl = initialServerUrl,
            lastRoomCode = prefs.getString("last_room_code", "") ?: "",
        ),
    )
    val uiState: StateFlow<PerudoUiState> = _uiState.asStateFlow()

    private var hostEngine: PerudoHostEngine? = null
    private var syncRetryJob: Job? = null
    private var prevRollSeed = 0
    private var prevPhase: String? = null
    private var prevBidCount = 0

    private val networkClient: PerudoNetworkClient = PerudoNetworkClient(
        context = app.applicationContext,
        scope = viewModelScope,
        playerToken = playerToken,
        callbacks = object : PerudoNetworkCallbacks {
            override fun onConnectionChange(connected: Boolean) {
                _uiState.update { it.copy(connected = connected) }
            }

            override fun onWelcome(clientId: String) {
                _uiState.update { it.copy(clientId = clientId) }
                val pending = _uiState.value.pendingDeepLinkCode
                val last = _uiState.value.lastRoomCode
                if (_uiState.value.room == null && pending.isNotBlank() && pending == last) {
                    joinRoom(pending)
                }
            }

            override fun onRoomState(room: RoomState?) {
                _uiState.update {
                    it.copy(
                        room = room,
                        error = null,
                        lastRoomCode = room?.code ?: it.lastRoomCode,
                    )
                }
                if (room != null) {
                    prefs.edit().putString("last_room_code", room.code).apply()
                } else {
                    disposeHostEngine()
                    stopSyncRetry()
                    _uiState.update { it.copy(gameState = null) }
                    return
                }

                val myId = _uiState.value.clientId
                val isHost = myId != null && room.hostId == myId
                if (room.phase == "playing") {
                    if (isHost) {
                        val engine = hostEngine
                        if (engine != null) {
                            engine.syncRoomMembers(room)
                            broadcastPersonalizedStates()
                        } else {
                            startHostEngine(room)
                        }
                    } else {
                        startSyncRetryIfNeeded()
                        networkClient.sendToHost(P2PPacket(type = "game:sync_request"))
                    }
                } else {
                    stopSyncRetry()
                }
            }

            override fun onMatchStart(room: RoomState) {
                _uiState.update { it.copy(room = room, error = null, lastRoomCode = room.code) }
                prefs.edit().putString("last_room_code", room.code).apply()
                val myId = _uiState.value.clientId
                if (myId != null && room.hostId == myId) {
                    startHostEngine(room)
                } else {
                    startSyncRetryIfNeeded()
                    networkClient.sendToHost(P2PPacket(type = "game:sync_request"))
                }
            }

            override fun onReturnLobby(room: RoomState) {
                disposeHostEngine()
                stopSyncRetry()
                _uiState.update { it.copy(room = room, gameState = null) }
            }

            override fun onError(message: String) {
                _uiState.update { it.copy(error = message) }
            }

            override fun onPeerLinksChange(links: Map<String, PeerLinkStatus>) {
                _uiState.update { it.copy(peerLinks = links) }
            }

            override fun onP2PPacket(fromId: String, packet: P2PPacket) {
                val room = _uiState.value.room ?: return
                val myId = _uiState.value.clientId ?: return
                val isHost = room.hostId == myId

                if (isHost) {
                    val engine = hostEngine ?: return
                    when (packet.type) {
                        "game:action" -> packet.action?.let { engine.handleAction(fromId, it) }
                        "game:sync_request" -> {
                            networkClient.sendToPeer(
                                fromId,
                                P2PPacket(type = "game:state", state = engine.getViewForClient(fromId)),
                            )
                        }
                    }
                } else if (packet.type == "game:state" && packet.state != null) {
                    val incoming = packet.state
                    val prev = _uiState.value.gameState
                    if (prev != null && incoming.stateVersion < prev.stateVersion) return
                    stopSyncRetry()
                    triggerSoundFx(incoming)
                    _uiState.update { it.copy(gameState = incoming) }
                }
            }
        },
    )

    init {
        networkClient.connect(_uiState.value.serverUrl)
    }

    fun onDeepLinkRoomCode(code: String) {
        val clean = code.trim().uppercase().take(8)
        if (clean.isBlank()) return
        _uiState.update { it.copy(pendingDeepLinkCode = clean) }
        val state = _uiState.value
        if (state.connected && state.room == null) {
            if (clean == state.lastRoomCode || state.playerName.isNotBlank()) {
                joinRoom(clean)
            }
        }
    }

    fun onAppResumed() {
        networkClient.ensureConnected()
    }

    fun updatePlayerName(name: String) {
        val trimmed = name.take(18)
        prefs.edit().putString("player_name", trimmed).apply()
        _uiState.update { it.copy(playerName = trimmed) }
        if (_uiState.value.room?.phase == "lobby") {
            networkClient.updateProfile(name = trimmed)
        }
    }

    fun updatePlayerAvatar(avatar: String) {
        prefs.edit().putString("player_avatar", avatar).apply()
        _uiState.update { it.copy(playerAvatar = avatar) }
        if (_uiState.value.room?.phase == "lobby") {
            networkClient.updateProfile(avatar = avatar)
        }
    }

    fun updateServerUrl(url: String) {
        val clean = url.trim().trimEnd('/')
        if (clean.isBlank()) return
        prefs.edit().putString("server_url", clean).apply()
        _uiState.update { it.copy(serverUrl = clean, error = null) }
        networkClient.connect(clean)
        networkClient.forceReconnect()
    }

    fun toggleMute() {
        val next = !_uiState.value.muted
        sound.muted = next
        _uiState.update { it.copy(muted = next) }
    }

    fun createRoom() {
        val s = _uiState.value
        _uiState.update { it.copy(error = null) }
        networkClient.createRoom(s.playerName.trim().ifBlank { "Игрок 1" }, s.playerAvatar)
    }

    fun joinRoom(code: String) {
        val s = _uiState.value
        val clean = code.trim().uppercase()
        if (clean.isBlank()) return
        _uiState.update { it.copy(error = null) }
        networkClient.joinRoom(clean, s.playerName.trim().ifBlank { "Гость" }, s.playerAvatar)
    }

    fun leaveRoom() {
        disposeHostEngine()
        stopSyncRetry()
        prefs.edit().remove("last_room_code").apply()
        _uiState.update { it.copy(gameState = null, lastRoomCode = "", pendingDeepLinkCode = "") }
        networkClient.leaveRoom()
    }

    fun toggleReady() {
        val room = _uiState.value.room ?: return
        val myId = _uiState.value.clientId ?: return
        val me = room.members.firstOrNull { it.id == myId } ?: return
        if (me.isHost) return
        networkClient.updateProfile(ready = !me.ready)
    }

    fun startMatch() {
        _uiState.update { it.copy(error = null) }
        networkClient.startMatch()
    }

    fun returnToLobby() {
        disposeHostEngine()
        stopSyncRetry()
        _uiState.update { it.copy(gameState = null) }
        networkClient.returnToLobby()
    }

    fun forceReconnect() {
        networkClient.forceReconnect()
    }

    fun sendGameAction(action: PlayerGameAction) {
        val room = _uiState.value.room ?: return
        val myId = _uiState.value.clientId ?: return
        if (room.hostId == myId) {
            if (action.kind == "rematch") {
                hostEngine?.rematch(room)
            } else {
                hostEngine?.handleAction(myId, action)
            }
        } else {
            networkClient.sendToHost(P2PPacket(type = "game:action", action = action))
        }
    }

    fun buildInviteLink(): String {
        val code = _uiState.value.room?.code ?: return ""
        val raw = _uiState.value.serverUrl.trim().trimEnd('/')
        val base = if (raw.startsWith("http://") || raw.startsWith("https://")) raw else "https://$raw"
        return "$base/?room=$code"
    }

    private fun startHostEngine(room: RoomState) {
        disposeHostEngine()
        hostEngine = PerudoHostEngine(viewModelScope, room) {
            broadcastPersonalizedStates()
        }
        broadcastPersonalizedStates()
    }

    private fun disposeHostEngine() {
        hostEngine?.dispose()
        hostEngine = null
    }

    private fun broadcastPersonalizedStates() {
        val engine = hostEngine ?: return
        val room = _uiState.value.room ?: return
        val myId = _uiState.value.clientId ?: return

        val myView = engine.getViewForClient(myId)
        triggerSoundFx(myView)
        _uiState.update { it.copy(gameState = myView) }

        for (member in room.members) {
            if (member.id != myId && member.connected) {
                networkClient.sendToPeer(
                    member.id,
                    P2PPacket(type = "game:state", state = engine.getViewForClient(member.id)),
                )
            }
        }
    }

    private fun startSyncRetryIfNeeded() {
        stopSyncRetry()
        syncRetryJob = viewModelScope.launch {
            while (isActive && _uiState.value.gameState == null) {
                delay(1800L)
                if (_uiState.value.room?.phase == "playing") {
                    networkClient.sendToHost(P2PPacket(type = "game:sync_request"))
                }
            }
        }
    }

    private fun stopSyncRetry() {
        syncRetryJob?.cancel()
        syncRetryJob = null
    }

    private fun triggerSoundFx(state: PerudoGameState) {
        when {
            state.rollSeed != prevRollSeed -> sound.playDiceShake()
            state.phase == "bidding" && state.bidHistory.size > prevBidCount -> sound.playBidPlace()
            state.phase == "showdown" && prevPhase != "showdown" -> {
                if (state.showdown?.kind == "calza") sound.playCalzaCall() else sound.playDudoCall()
            }
            state.phase == "game_over" && prevPhase != "game_over" -> sound.playVictory()
        }
        prevRollSeed = state.rollSeed
        prevPhase = state.phase
        prevBidCount = state.bidHistory.size
    }

    override fun onCleared() {
        super.onCleared()
        disposeHostEngine()
        stopSyncRetry()
        networkClient.dispose()
    }
}
