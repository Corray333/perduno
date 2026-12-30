package com.perudo.game

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color as AndroidColor
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.perudo.game.ui.GameTableScreen
import com.perudo.game.ui.LobbyScreen
import com.perudo.game.ui.PerudoColors
import com.perudo.game.ui.PerudoTheme
import com.perudo.game.ui.RulesDialog

class MainActivity : ComponentActivity() {
    private val viewModel: PerudoViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT),
        )
        handleIncomingIntent(intent)

        setContent {
            PerudoTheme {
                val state by viewModel.uiState.collectAsState()
                var rulesOpen by remember { mutableStateOf(false) }

                val room = state.room
                val clientId = state.clientId
                val gameState = state.gameState

                when {
                    room != null && room.phase == "playing" && clientId != null && gameState != null -> {
                        GameTableScreen(
                            room = room,
                            clientId = clientId,
                            gameState = gameState,
                            connected = state.connected,
                            muted = state.muted,
                            onToggleMute = viewModel::toggleMute,
                            onOpenRules = { rulesOpen = true },
                            onShareInvite = { shareInviteLink(viewModel.buildInviteLink()) },
                            onForceReconnect = viewModel::forceReconnect,
                            onSendAction = viewModel::sendGameAction,
                            onReturnLobby = viewModel::returnToLobby,
                            onLeaveRoom = viewModel::leaveRoom,
                        )
                    }

                    room != null && room.phase == "playing" -> {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(PerudoColors.BgDark)
                                .safeDrawingPadding()
                                .padding(24.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center,
                            ) {
                                Text(
                                    text = "Возвращаемся за стол...",
                                    fontFamily = FontFamily.Serif,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 24.sp,
                                    color = PerudoColors.TextPrimary,
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                                Text(
                                    text = "Синхронизация с хостом по WebRTC",
                                    fontSize = 14.sp,
                                    color = PerudoColors.TextSecondary,
                                )
                                Spacer(modifier = Modifier.height(16.dp))
                                Button(
                                    onClick = viewModel::forceReconnect,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = PerudoColors.Gold,
                                        contentColor = PerudoColors.GoldDarkText,
                                    ),
                                    shape = RoundedCornerShape(10.dp),
                                ) {
                                    Text("Повторить связь", fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }

                    else -> {
                        LobbyScreen(
                            state = state,
                            inviteUrl = viewModel.buildInviteLink(),
                            onChangeName = viewModel::updatePlayerName,
                            onChangeAvatar = viewModel::updatePlayerAvatar,
                            onChangeServerUrl = viewModel::updateServerUrl,
                            onCreateRoom = viewModel::createRoom,
                            onJoinRoom = viewModel::joinRoom,
                            onLeaveRoom = viewModel::leaveRoom,
                            onToggleReady = viewModel::toggleReady,
                            onStartMatch = viewModel::startMatch,
                            onToggleMute = viewModel::toggleMute,
                            onOpenRules = { rulesOpen = true },
                            onCopyInvite = { copyInviteLink(viewModel.buildInviteLink()) },
                            onShareInvite = { shareInviteLink(viewModel.buildInviteLink()) },
                        )
                    }
                }

                if (rulesOpen) {
                    RulesDialog(onDismiss = { rulesOpen = false })
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onResume() {
        super.onResume()
        viewModel.onAppResumed()
    }

    private fun handleIncomingIntent(intent: Intent?) {
        val uri = intent?.data ?: return
        val code = when (uri.scheme) {
            "perudo" -> uri.lastPathSegment
            else -> uri.getQueryParameter("room")
        }
        if (!code.isNullOrBlank()) {
            viewModel.onDeepLinkRoomCode(code)
        }
    }

    private fun copyInviteLink(url: String) {
        if (url.isBlank()) return
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("Перудо", url))
        Toast.makeText(this, "Ссылка скопирована", Toast.LENGTH_SHORT).show()
    }

    private fun shareInviteLink(url: String) {
        if (url.isBlank()) return
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            action = Intent.ACTION_SEND
            putExtra(Intent.EXTRA_TEXT, "Заходи играть в Перудо за мой стол: $url")
            type = "text/plain"
        }
        startActivity(Intent.createChooser(sendIntent, "Пригласить друзей в Перудо"))
    }
}
