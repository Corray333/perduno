package com.perudo.game.net

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkRequest
import com.perudo.game.model.IceCandidateJson
import com.perudo.game.model.P2PPacket
import com.perudo.game.model.PeerLinkStatus
import com.perudo.game.model.RoomState
import com.perudo.game.model.RtcSignalPayload
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.webrtc.DataChannel
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

interface PerudoNetworkCallbacks {
    fun onConnectionChange(connected: Boolean)
    fun onWelcome(clientId: String)
    fun onRoomState(room: RoomState?)
    fun onMatchStart(room: RoomState)
    fun onReturnLobby(room: RoomState)
    fun onError(message: String)
    fun onP2PPacket(fromId: String, packet: P2PPacket)
    fun onPeerLinksChange(links: Map<String, PeerLinkStatus>)
}

class PerudoNetworkClient(
    private val context: Context,
    private val scope: CoroutineScope,
    private val playerToken: String,
    private val callbacks: PerudoNetworkCallbacks,
) {
    @OptIn(ExperimentalSerializationApi::class)
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    private val okHttp = OkHttpClient.Builder()
        .pingInterval(15, TimeUnit.SECONDS)
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private val iceServers = listOf(
        PeerConnection.IceServer.builder("stun:stun.l.google.com:19302").createIceServer(),
        PeerConnection.IceServer.builder("stun:stun1.l.google.com:19302").createIceServer(),
        PeerConnection.IceServer.builder("stun:stun2.l.google.com:19302").createIceServer(),
    )

    private data class PeerEntry(
        val peerId: String,
        val connectionSeq: Int,
        val pc: PeerConnection,
        @Volatile var channel: DataChannel? = null,
        val pendingIce: MutableList<IceCandidate> = mutableListOf(),
        @Volatile var remoteDescSet: Boolean = false,
        @Volatile var mode: String = "connecting",
        @Volatile var pingMs: Int? = null,
        var fallbackJob: Job? = null,
    )

    private var peerConnectionFactory: PeerConnectionFactory? = null
    private val peers = ConcurrentHashMap<String, PeerEntry>()

    @Volatile
    private var serverBaseUrl: String = ""
    @Volatile
    private var ws: WebSocket? = null
    @Volatile
    private var clientId: String? = null
    @Volatile
    private var currentRoom: RoomState? = null
    @Volatile
    private var activeRoomCode: String? = null
    @Volatile
    private var lastName: String = "Игрок"
    @Volatile
    private var lastAvatar: String = "merchant"
    @Volatile
    private var disposed = false

    private var reconnectJob: Job? = null
    private var pingJob: Job? = null
    private var keepaliveJob: Job? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    init {
        initWebRtcFactory()
        registerNetworkMonitor()
    }

    private fun initWebRtcFactory() {
        try {
            val initOptions = PeerConnectionFactory.InitializationOptions
                .builder(context.applicationContext)
                .createInitializationOptions()
            PeerConnectionFactory.initialize(initOptions)
            peerConnectionFactory = PeerConnectionFactory.builder().createPeerConnectionFactory()
        } catch (_: Throwable) {
            // Gracefully fall back to signaling relay if WebRTC native init fails on an emulator
            peerConnectionFactory = null
        }
    }

    private fun registerNetworkMonitor() {
        try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    if (!disposed && serverBaseUrl.isNotBlank()) {
                        ensureConnected()
                    }
                }
            }
            cm.registerNetworkCallback(NetworkRequest.Builder().build(), cb)
            networkCallback = cb
        } catch (_: Throwable) {
            // Ignore permission or API quirks
        }
    }

    fun getClientId(): String? = clientId

    fun connect(baseUrl: String) {
        serverBaseUrl = baseUrl.trim().trimEnd('/')
        if (disposed || serverBaseUrl.isBlank()) return
        openWebSocket()
    }

    fun ensureConnected() {
        if (disposed || serverBaseUrl.isBlank()) return
        val active = ws
        if (active != null) {
            sendJson(buildJsonObject { put("type", JsonPrimitive("ws:ping")) })
            return
        }
        openWebSocket()
    }

    fun forceReconnect() {
        if (disposed || serverBaseUrl.isBlank()) return
        reconnectJob?.cancel()
        try {
            ws?.close(1000, "Manual reconnect")
        } catch (_: Throwable) {
        }
        ws = null
        openWebSocket()
    }

    private fun buildWsUrl(baseUrl: String): String {
        val clean = baseUrl.trim().trimEnd('/')
        return when {
            clean.startsWith("https://") -> "wss://${clean.removePrefix("https://")}/ws"
            clean.startsWith("http://") -> "ws://${clean.removePrefix("http://")}/ws"
            clean.startsWith("wss://") || clean.startsWith("ws://") -> "$clean/ws"
            else -> "wss://$clean/ws"
        }
    }

    private fun openWebSocket() {
        if (disposed || serverBaseUrl.isBlank()) return
        if (ws != null) return

        val request = Request.Builder().url(buildWsUrl(serverBaseUrl)).build()
        var createdSocket: WebSocket? = null
        createdSocket = okHttp.newWebSocket(
            request,
            object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    if (ws !== webSocket) return
                    callbacks.onConnectionChange(true)
                    startLoops()
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    if (ws !== webSocket) return
                    handleServerText(text)
                }

                override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                    webSocket.close(code, reason)
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    if (ws !== webSocket) return
                    ws = null
                    stopLoops()
                    callbacks.onConnectionChange(false)
                    if (code != 4000 && !disposed) {
                        scheduleReconnect()
                    }
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    if (ws !== webSocket) return
                    ws = null
                    stopLoops()
                    callbacks.onConnectionChange(false)
                    if (!disposed) {
                        scheduleReconnect()
                    }
                }
            },
        )
        ws = createdSocket
    }

    private fun scheduleReconnect() {
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            delay(1600L)
            if (!disposed && ws == null && serverBaseUrl.isNotBlank()) {
                openWebSocket()
            }
        }
    }

    private fun startLoops() {
        stopLoops()
        pingJob = scope.launch {
            while (isActive) {
                delay(3500L)
                val ts = System.nanoTime() / 1_000_000.0
                for (peerId in peers.keys) {
                    sendToPeer(peerId, P2PPacket(type = "ping", ts = ts))
                }
            }
        }
        keepaliveJob = scope.launch {
            while (isActive) {
                delay(15000L)
                sendJson(buildJsonObject { put("type", JsonPrimitive("ws:ping")) })
            }
        }
    }

    private fun stopLoops() {
        pingJob?.cancel()
        pingJob = null
        keepaliveJob?.cancel()
        keepaliveJob = null
    }

    fun dispose() {
        disposed = true
        stopLoops()
        reconnectJob?.cancel()
        try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            networkCallback?.let { cm?.unregisterNetworkCallback(it) }
        } catch (_: Throwable) {
        }
        closeAllPeers()
        try {
            ws?.close(1000, "Disposed")
        } catch (_: Throwable) {
        }
        ws = null
        try {
            peerConnectionFactory?.dispose()
        } catch (_: Throwable) {
        }
        peerConnectionFactory = null
    }

    private fun sendJson(obj: JsonObject) {
        ws?.send(obj.toString())
    }

    fun createRoom(name: String, avatar: String) {
        lastName = name
        lastAvatar = avatar
        sendJson(
            buildJsonObject {
                put("type", JsonPrimitive("room:create"))
                put("name", JsonPrimitive(name))
                put("avatar", JsonPrimitive(avatar))
                put("playerToken", JsonPrimitive(playerToken))
            },
        )
    }

    fun joinRoom(code: String, name: String, avatar: String) {
        val clean = code.trim().uppercase()
        lastName = name
        lastAvatar = avatar
        activeRoomCode = clean
        sendJson(
            buildJsonObject {
                put("type", JsonPrimitive("room:join"))
                put("code", JsonPrimitive(clean))
                put("name", JsonPrimitive(name))
                put("avatar", JsonPrimitive(avatar))
                put("playerToken", JsonPrimitive(playerToken))
            },
        )
    }

    fun leaveRoom() {
        activeRoomCode = null
        currentRoom = null
        sendJson(buildJsonObject { put("type", JsonPrimitive("room:leave")) })
        closeAllPeers()
        callbacks.onRoomState(null)
    }

    fun updateProfile(name: String? = null, avatar: String? = null, ready: Boolean? = null) {
        if (name != null) lastName = name
        if (avatar != null) lastAvatar = avatar
        sendJson(
            buildJsonObject {
                put("type", JsonPrimitive("room:update_profile"))
                name?.let { put("name", JsonPrimitive(it)) }
                avatar?.let { put("avatar", JsonPrimitive(it)) }
                ready?.let { put("ready", JsonPrimitive(it)) }
            },
        )
    }

    fun startMatch() {
        sendJson(buildJsonObject { put("type", JsonPrimitive("room:start")) })
    }

    fun returnToLobby() {
        sendJson(buildJsonObject { put("type", JsonPrimitive("room:return_lobby")) })
    }

    fun sendToPeer(peerId: String, packet: P2PPacket) {
        val entry = peers[peerId]
        val dc = entry?.channel
        if (dc != null && dc.state() == DataChannel.State.OPEN) {
            try {
                val payload = json.encodeToString(P2PPacket.serializer(), packet).toByteArray(Charsets.UTF_8)
                val sent = dc.send(DataChannel.Buffer(ByteBuffer.wrap(payload), false))
                if (sent) return
            } catch (_: Throwable) {
                // Fall back to signaling relay
            }
        }
        sendJson(
            buildJsonObject {
                put("type", JsonPrimitive("rtc:relay"))
                put("toId", JsonPrimitive(peerId))
                put("packet", json.encodeToJsonElement(P2PPacket.serializer(), packet))
            },
        )
    }

    fun sendToHost(packet: P2PPacket) {
        val room = currentRoom ?: return
        val myId = clientId ?: return
        if (room.hostId == myId) return
        sendToPeer(room.hostId, packet)
    }

    private fun handleServerText(raw: String) {
        val root = try {
            json.parseToJsonElement(raw).jsonObject
        } catch (_: Throwable) {
            return
        }
        val type = root["type"]?.jsonPrimitive?.content ?: return

        when (type) {
            "ws:pong" -> Unit

            "welcome" -> {
                val id = root["clientId"]?.jsonPrimitive?.content ?: return
                clientId = id
                callbacks.onWelcome(id)
                val resumeCode = activeRoomCode
                if (!resumeCode.isNullOrBlank()) {
                    sendJson(
                        buildJsonObject {
                            put("type", JsonPrimitive("room:join"))
                            put("code", JsonPrimitive(resumeCode))
                            put("name", JsonPrimitive(lastName))
                            put("avatar", JsonPrimitive(lastAvatar))
                            put("playerToken", JsonPrimitive(playerToken))
                        },
                    )
                }
            }

            "room:state", "room:started", "room:returned_lobby" -> {
                val roomElem = root["room"] ?: return
                val room = try {
                    json.decodeFromJsonElement(RoomState.serializer(), roomElem)
                } catch (_: Throwable) {
                    return
                }
                root["selfId"]?.jsonPrimitive?.content?.let { sid ->
                    clientId = sid
                    callbacks.onWelcome(sid)
                }
                currentRoom = room
                activeRoomCode = room.code
                reconcileWebRtcPeers(room)

                when (type) {
                    "room:state" -> {
                        callbacks.onRoomState(room)
                        if (room.phase == "playing" && clientId != null && room.hostId != clientId) {
                            sendToHost(P2PPacket(type = "game:sync_request"))
                        }
                    }
                    "room:started" -> callbacks.onMatchStart(room)
                    "room:returned_lobby" -> callbacks.onReturnLobby(room)
                }
            }

            "room:error" -> {
                val message = root["message"]?.jsonPrimitive?.content ?: "Ошибка комнаты"
                if (currentRoom == null) {
                    activeRoomCode = null
                }
                callbacks.onError(message)
            }

            "rtc:signal" -> {
                val fromId = root["fromId"]?.jsonPrimitive?.content ?: return
                val sigElem = root["signal"] ?: return
                val signal = try {
                    json.decodeFromJsonElement(RtcSignalPayload.serializer(), sigElem)
                } catch (_: Throwable) {
                    return
                }
                handleIncomingRtcSignal(fromId, signal)
            }

            "rtc:relay" -> {
                val fromId = root["fromId"]?.jsonPrimitive?.content ?: return
                val pktElem = root["packet"] ?: return
                val packet = try {
                    json.decodeFromJsonElement(P2PPacket.serializer(), pktElem)
                } catch (_: Throwable) {
                    return
                }
                handleIncomingPacket(fromId, packet, viaRelay = true)
            }
        }
    }

    private fun reconcileWebRtcPeers(room: RoomState) {
        val myId = clientId ?: return
        val isHost = room.hostId == myId

        val desired = mutableMapOf<String, Int>()
        if (isHost) {
            for (m in room.members) {
                if (m.id != myId && m.connected) {
                    desired[m.id] = m.connectionSeq
                }
            }
        } else {
            val host = room.members.firstOrNull { it.id == room.hostId }
            if (host != null && host.connected) {
                desired[host.id] = host.connectionSeq
            }
        }

        for ((peerId, entry) in peers.entries.toList()) {
            val seq = desired[peerId]
            if (seq == null || entry.connectionSeq != seq) {
                closePeer(peerId)
            }
        }

        if (isHost) {
            for ((peerId, seq) in desired) {
                if (!peers.containsKey(peerId)) {
                    createOfferToPeer(peerId, seq)
                }
            }
        }

        notifyPeerLinks()
    }

    private fun createPeerEntry(peerId: String, connectionSeq: Int): PeerEntry? {
        val factory = peerConnectionFactory ?: return null
        val config = PeerConnection.RTCConfiguration(iceServers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
        }

        var entryRef: PeerEntry? = null
        val pc = factory.createPeerConnection(
            config,
            object : PeerConnection.Observer {
                override fun onSignalingChange(state: PeerConnection.SignalingState?) = Unit
                override fun onIceConnectionChange(state: PeerConnection.IceConnectionState?) {
                    if (state == PeerConnection.IceConnectionState.FAILED ||
                        state == PeerConnection.IceConnectionState.DISCONNECTED
                    ) {
                        entryRef?.mode = "relay"
                        notifyPeerLinks()
                    }
                }

                override fun onIceConnectionReceivingChange(receiving: Boolean) = Unit
                override fun onIceGatheringChange(state: PeerConnection.IceGatheringState?) = Unit
                override fun onIceCandidate(candidate: IceCandidate?) {
                    candidate ?: return
                    sendSignal(
                        peerId,
                        RtcSignalPayload(
                            kind = "ice",
                            candidate = IceCandidateJson(
                                candidate = candidate.sdp,
                                sdpMid = candidate.sdpMid,
                                sdpMLineIndex = candidate.sdpMLineIndex,
                            ),
                        ),
                    )
                }

                override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>?) = Unit
                override fun onAddStream(stream: MediaStream?) = Unit
                override fun onRemoveStream(stream: MediaStream?) = Unit
                override fun onDataChannel(dc: DataChannel?) {
                    val e = entryRef ?: return
                    dc ?: return
                    attachDataChannel(e, dc)
                }

                override fun onRenegotiationNeeded() = Unit
                override fun onAddTrack(receiver: RtpReceiver?, mediaStreams: Array<out MediaStream>?) = Unit
            },
        ) ?: return null

        val entry = PeerEntry(peerId = peerId, connectionSeq = connectionSeq, pc = pc)
        entryRef = entry
        entry.fallbackJob = scope.launch {
            delay(3800L)
            if (entry.mode == "connecting") {
                entry.mode = "relay"
                notifyPeerLinks()
            }
        }
        peers[peerId] = entry
        return entry
    }

    private fun attachDataChannel(entry: PeerEntry, dc: DataChannel) {
        entry.channel = dc
        dc.registerObserver(
            object : DataChannel.Observer {
                override fun onBufferedAmountChange(previousAmount: Long) = Unit

                override fun onStateChange() {
                    when (dc.state()) {
                        DataChannel.State.OPEN -> {
                            entry.mode = "webrtc"
                            entry.fallbackJob?.cancel()
                            entry.fallbackJob = null
                            notifyPeerLinks()
                            val room = currentRoom
                            val myId = clientId
                            if (room != null && myId != null && room.hostId != myId) {
                                sendToHost(P2PPacket(type = "game:sync_request"))
                            }
                        }
                        DataChannel.State.CLOSED -> {
                            entry.mode = "relay"
                            notifyPeerLinks()
                        }
                        else -> Unit
                    }
                }

                override fun onMessage(buffer: DataChannel.Buffer) {
                    try {
                        val data = buffer.data
                        val bytes = ByteArray(data.remaining())
                        data.get(bytes)
                        val text = String(bytes, Charsets.UTF_8)
                        val packet = json.decodeFromString(P2PPacket.serializer(), text)
                        handleIncomingPacket(entry.peerId, packet, viaRelay = false)
                    } catch (_: Throwable) {
                    }
                }
            },
        )
    }

    private fun createOfferToPeer(peerId: String, connectionSeq: Int) {
        val entry = createPeerEntry(peerId, connectionSeq) ?: return
        val dcInit = DataChannel.Init().apply { ordered = true }
        val dc = entry.pc.createDataChannel("perudo", dcInit)
        if (dc != null) attachDataChannel(entry, dc)

        entry.pc.createOffer(
            object : SimpleSdpObserver() {
                override fun onCreateSuccess(desc: SessionDescription?) {
                    desc ?: return
                    entry.pc.setLocalDescription(
                        object : SimpleSdpObserver() {
                            override fun onSetSuccess() {
                                sendSignal(peerId, RtcSignalPayload(kind = "offer", sdp = desc.description))
                            }
                        },
                        desc,
                    )
                }

                override fun onCreateFailure(error: String?) {
                    entry.mode = "relay"
                    notifyPeerLinks()
                }
            },
            MediaConstraints(),
        )
    }

    private fun handleIncomingRtcSignal(fromId: String, signal: RtcSignalPayload) {
        when (signal.kind) {
            "offer" -> {
                val sdp = signal.sdp ?: return
                val seq = currentRoom?.members?.firstOrNull { it.id == fromId }?.connectionSeq ?: 1
                closePeer(fromId)
                val entry = createPeerEntry(fromId, seq) ?: return
                val remoteDesc = SessionDescription(SessionDescription.Type.OFFER, sdp)
                entry.pc.setRemoteDescription(
                    object : SimpleSdpObserver() {
                        override fun onSetSuccess() {
                            entry.remoteDescSet = true
                            flushPendingIce(entry)
                            entry.pc.createAnswer(
                                object : SimpleSdpObserver() {
                                    override fun onCreateSuccess(ans: SessionDescription?) {
                                        ans ?: return
                                        entry.pc.setLocalDescription(
                                            object : SimpleSdpObserver() {
                                                override fun onSetSuccess() {
                                                    sendSignal(
                                                        fromId,
                                                        RtcSignalPayload(kind = "answer", sdp = ans.description),
                                                    )
                                                }
                                            },
                                            ans,
                                        )
                                    }
                                },
                                MediaConstraints(),
                            )
                        }
                    },
                    remoteDesc,
                )
            }

            "answer" -> {
                val sdp = signal.sdp ?: return
                val entry = peers[fromId] ?: return
                val remoteDesc = SessionDescription(SessionDescription.Type.ANSWER, sdp)
                entry.pc.setRemoteDescription(
                    object : SimpleSdpObserver() {
                        override fun onSetSuccess() {
                            entry.remoteDescSet = true
                            flushPendingIce(entry)
                        }
                    },
                    remoteDesc,
                )
            }

            "ice" -> {
                val candJson = signal.candidate ?: return
                val entry = peers[fromId] ?: return
                val cand = IceCandidate(
                    candJson.sdpMid ?: "",
                    candJson.sdpMLineIndex,
                    candJson.candidate,
                )
                if (!entry.remoteDescSet) {
                    synchronized(entry.pendingIce) {
                        entry.pendingIce.add(cand)
                    }
                } else {
                    try {
                        entry.pc.addIceCandidate(cand)
                    } catch (_: Throwable) {
                    }
                }
            }
        }
    }

    private fun flushPendingIce(entry: PeerEntry) {
        synchronized(entry.pendingIce) {
            for (cand in entry.pendingIce) {
                try {
                    entry.pc.addIceCandidate(cand)
                } catch (_: Throwable) {
                }
            }
            entry.pendingIce.clear()
        }
    }

    private fun sendSignal(toId: String, signal: RtcSignalPayload) {
        sendJson(
            buildJsonObject {
                put("type", JsonPrimitive("rtc:signal"))
                put("toId", JsonPrimitive(toId))
                put("signal", json.encodeToJsonElement(RtcSignalPayload.serializer(), signal))
            },
        )
    }

    private fun handleIncomingPacket(fromId: String, packet: P2PPacket, viaRelay: Boolean) {
        val entry = peers[fromId]
        if (entry != null && viaRelay && entry.mode == "connecting") {
            entry.mode = "relay"
            notifyPeerLinks()
        }

        when (packet.type) {
            "ping" -> {
                sendToPeer(fromId, P2PPacket(type = "pong", ts = packet.ts))
            }
            "pong" -> {
                val ts = packet.ts
                if (entry != null && ts != null) {
                    val now = System.nanoTime() / 1_000_000.0
                    entry.pingMs = (now - ts).toInt().coerceAtLeast(1)
                    notifyPeerLinks()
                }
            }
            else -> callbacks.onP2PPacket(fromId, packet)
        }
    }

    private fun closePeer(peerId: String) {
        val entry = peers.remove(peerId) ?: return
        entry.fallbackJob?.cancel()
        try {
            entry.channel?.close()
            entry.pc.close()
        } catch (_: Throwable) {
        }
    }

    private fun closeAllPeers() {
        for (peerId in peers.keys.toList()) {
            closePeer(peerId)
        }
        notifyPeerLinks()
    }

    private fun notifyPeerLinks() {
        val map = peers.mapValues { (id, e) ->
            PeerLinkStatus(peerId = id, mode = e.mode, pingMs = e.pingMs)
        }
        callbacks.onPeerLinksChange(map)
    }

    private open class SimpleSdpObserver : SdpObserver {
        override fun onCreateSuccess(desc: SessionDescription?) = Unit
        override fun onSetSuccess() = Unit
        override fun onCreateFailure(error: String?) = Unit
        override fun onSetFailure(error: String?) = Unit
    }
}
