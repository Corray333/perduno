package com.perudo.game.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.perudo.game.PerudoUiState
import com.perudo.game.R
import com.perudo.game.model.AVATAR_IDS
import com.perudo.game.model.BOT_NAMES
import com.perudo.game.model.CUP_COLORS
import com.perudo.game.model.MAX_PLAYERS

@Composable
fun LobbyScreen(
    state: PerudoUiState,
    inviteUrl: String,
    onChangeName: (String) -> Unit,
    onChangeAvatar: (String) -> Unit,
    onChangeServerUrl: (String) -> Unit,
    onCreateRoom: () -> Unit,
    onJoinRoom: (String) -> Unit,
    onLeaveRoom: () -> Unit,
    onToggleReady: () -> Unit,
    onStartMatch: () -> Unit,
    onToggleMute: () -> Unit,
    onOpenRules: () -> Unit,
    onCopyInvite: () -> Unit,
    onShareInvite: () -> Unit,
) {
    var joinCode by remember(state.pendingDeepLinkCode) {
        mutableStateOf(state.pendingDeepLinkCode.ifBlank { state.lastRoomCode })
    }
    var showServerDialog by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(PerudoColors.BgDark),
    ) {
        // Top Header Bar (extends background behind status bar, keeps controls inside safe area)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(PerudoColors.SurfaceOverlay)
                .windowInsetsPadding(
                    WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal),
                )
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = "Перудо",
                fontFamily = FontFamily.Serif,
                fontWeight = FontWeight.Bold,
                fontSize = 24.sp,
                color = PerudoColors.TextPrimary,
            )

            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onOpenRules) {
                    Icon(Icons.AutoMirrored.Filled.MenuBook, contentDescription = "Правила", tint = PerudoColors.TextSecondary)
                }
                IconButton(onClick = onToggleMute) {
                    Icon(
                        if (state.muted) Icons.AutoMirrored.Filled.VolumeOff else Icons.AutoMirrored.Filled.VolumeUp,
                        contentDescription = "Звук",
                        tint = PerudoColors.TextSecondary,
                    )
                }
                if (state.room == null) {
                    IconButton(onClick = { showServerDialog = true }) {
                        Icon(Icons.Default.Settings, contentDescription = "Сервер", tint = PerudoColors.TextSecondary)
                    }
                } else {
                    IconButton(onClick = onLeaveRoom) {
                        Icon(
                            Icons.AutoMirrored.Filled.ExitToApp,
                            contentDescription = "Выйти",
                            tint = PerudoColors.GoldBright,
                        )
                    }
                }
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .windowInsetsPadding(
                    WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom),
                )
                .padding(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            val errorMessage = state.error
            if (errorMessage != null) {
                Surface(
                    color = Color(0xFF2D1515),
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, PerudoColors.Crimson),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = errorMessage,
                        color = Color(0xFFF7C5C2),
                        fontSize = 13.sp,
                        modifier = Modifier.padding(12.dp),
                    )
                }
            }

            val room = state.room
            if (room == null) {
                // Hero Banner
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(190.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .border(1.dp, PerudoColors.BorderGold, RoundedCornerShape(18.dp)),
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.perudo_cup_hero),
                        contentDescription = "Перудо",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    colors = listOf(Color.Transparent, Color(0xE608100D)),
                                ),
                            )
                            .padding(16.dp),
                        contentAlignment = Alignment.BottomStart,
                    ) {
                        Column {
                            Text(
                                text = "Блефуй, считай и не верь никому",
                                fontFamily = FontFamily.Serif,
                                fontWeight = FontWeight.Bold,
                                fontSize = 22.sp,
                                color = PerudoColors.TextPrimary,
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "До 4 игроков по WebRTC · Боты на свободных местах",
                                fontSize = 12.sp,
                                color = PerudoColors.TextSecondary,
                            )
                        }
                    }
                }

                // Resume / Deep Link Banner
                val resumeCode = state.pendingDeepLinkCode.ifBlank { state.lastRoomCode }
                if (resumeCode.isNotBlank()) {
                    Surface(
                        color = Color(0xFF1B2E26),
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, PerudoColors.Emerald.copy(alpha = 0.5f)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Стол $resumeCode",
                                    fontWeight = FontWeight.Bold,
                                    color = PerudoColors.EmeraldBright,
                                    fontSize = 14.sp,
                                )
                                Text(
                                    text = "Войти или вернуться в текущую партию",
                                    color = PerudoColors.TextSecondary,
                                    fontSize = 12.sp,
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Button(
                                onClick = { onJoinRoom(resumeCode) },
                                enabled = state.connected,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = PerudoColors.Emerald,
                                    contentColor = Color(0xFF071F1A),
                                ),
                                shape = RoundedCornerShape(10.dp),
                            ) {
                                Text("Войти", fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }

                // Profile & Create Room Card
                Surface(
                    color = PerudoColors.SurfaceDark,
                    shape = RoundedCornerShape(18.dp),
                    border = BorderStroke(1.dp, PerudoColors.BorderGold),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        OutlinedTextField(
                            value = state.playerName,
                            onValueChange = onChangeName,
                            label = { Text("Ваше имя за столом") },
                            placeholder = { Text("Например, Алехандро") },
                            singleLine = true,
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = PerudoColors.Gold,
                                unfocusedBorderColor = PerudoColors.BorderGold,
                                focusedTextColor = PerudoColors.TextPrimary,
                                unfocusedTextColor = PerudoColors.TextPrimary,
                                focusedLabelColor = PerudoColors.GoldBright,
                                unfocusedLabelColor = PerudoColors.TextSecondary,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        )

                        Text(
                            text = "Персонаж",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = PerudoColors.TextSecondary,
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            for (id in AVATAR_IDS) {
                                val selected = state.playerAvatar == id
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(12.dp))
                                        .clickable { onChangeAvatar(id) }
                                        .padding(vertical = 4.dp),
                                ) {
                                    PortraitAvatarView(
                                        avatar = id,
                                        size = 56.dp,
                                        active = selected,
                                    )
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(
                                        text = avatarDisplayName(id).substringBefore(" "),
                                        fontSize = 11.sp,
                                        color = if (selected) PerudoColors.GoldBright else PerudoColors.TextSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }

                        Button(
                            onClick = onCreateRoom,
                            enabled = state.connected,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = PerudoColors.Gold,
                                contentColor = PerudoColors.GoldDarkText,
                            ),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(50.dp),
                        ) {
                            Text(
                                text = if (state.connected) "Создать комнату и получить ссылку" else "Подключение к серверу...",
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp,
                            )
                        }

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            OutlinedTextField(
                                value = joinCode,
                                onValueChange = { joinCode = it.uppercase().take(8) },
                                label = { Text("Код комнаты") },
                                singleLine = true,
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = PerudoColors.Gold,
                                    unfocusedBorderColor = PerudoColors.BorderGold,
                                    focusedTextColor = PerudoColors.TextPrimary,
                                    unfocusedTextColor = PerudoColors.TextPrimary,
                                ),
                                modifier = Modifier.weight(1f),
                            )
                            OutlinedButton(
                                onClick = { onJoinRoom(joinCode) },
                                enabled = state.connected && joinCode.trim().length >= 4,
                                border = BorderStroke(1.dp, PerudoColors.Gold),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.height(54.dp),
                            ) {
                                Text("Войти", color = PerudoColors.TextPrimary, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            } else {
                // Waiting Room Lobby
                val isHost = state.clientId != null && room.hostId == state.clientId
                val me = room.members.firstOrNull { it.id == state.clientId }

                Surface(
                    color = PerudoColors.SurfaceDark,
                    shape = RoundedCornerShape(18.dp),
                    border = BorderStroke(1.dp, PerudoColors.BorderGold),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text(
                            text = "Комната ${room.code} · Игроков ${room.members.size}/$MAX_PLAYERS",
                            fontFamily = FontFamily.Monospace,
                            fontSize = 13.sp,
                            color = PerudoColors.GoldBright,
                        )
                        Text(
                            text = "Отправьте ссылку друзьям",
                            fontFamily = FontFamily.Serif,
                            fontWeight = FontWeight.Bold,
                            fontSize = 22.sp,
                            color = PerudoColors.TextPrimary,
                        )
                        Text(
                            text = inviteUrl,
                            fontFamily = FontFamily.Monospace,
                            fontSize = 12.sp,
                            color = PerudoColors.TextSecondary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Button(
                                onClick = onShareInvite,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = PerudoColors.Gold,
                                    contentColor = PerudoColors.GoldDarkText,
                                ),
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.weight(1f),
                            ) {
                                Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Поделиться", fontWeight = FontWeight.Bold)
                            }
                            OutlinedButton(
                                onClick = onCopyInvite,
                                border = BorderStroke(1.dp, PerudoColors.BorderGold),
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.weight(1f),
                            ) {
                                Icon(
                                    Icons.Default.ContentCopy,
                                    contentDescription = null,
                                    tint = PerudoColors.TextPrimary,
                                    modifier = Modifier.size(16.dp),
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Скопировать", color = PerudoColors.TextPrimary)
                            }
                        }
                    }
                }

                // 4-Seat Table List
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    for (slot in 0 until MAX_PLAYERS) {
                        val member = room.members.firstOrNull { it.slot == slot }
                        val cupName = cupColorLabel(CUP_COLORS[slot])
                        Surface(
                            color = if (member?.id == state.clientId) PerudoColors.SurfaceElevated else PerudoColors.SurfaceDark,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(
                                1.dp,
                                if (member?.id == state.clientId) PerudoColors.Gold else PerudoColors.BorderGold,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                PortraitAvatarView(
                                    avatar = member?.avatar ?: "golem",
                                    size = 48.dp,
                                    active = member?.id == state.clientId,
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = if (member != null) {
                                            member.name + if (member.id == state.clientId) " (вы)" else ""
                                        } else {
                                            BOT_NAMES[slot]
                                        },
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 15.sp,
                                        color = PerudoColors.TextPrimary,
                                    )
                                    val statusText = when {
                                        member == null -> "Место ${slot + 1} · $cupName · Займёт бот"
                                        !member.connected -> "Переподключается... (место сохранено)"
                                        member.isHost -> "Создатель стола · $cupName"
                                        member.ready -> "Готов к игре · $cupName"
                                        else -> "Ожидает старта · $cupName"
                                    }
                                    Text(
                                        text = statusText,
                                        fontSize = 12.sp,
                                        color = if (member != null && !member.connected) PerudoColors.GoldBright else PerudoColors.TextSecondary,
                                    )
                                    if (member != null && member.id != state.clientId && member.connected) {
                                        val link = state.peerLinks[member.id]
                                        val netText = when (link?.mode) {
                                            "webrtc" -> "WebRTC напрямую" + (link.pingMs?.let { " · $it мс" } ?: "")
                                            "relay" -> "Резервный канал" + (link.pingMs?.let { " · $it мс" } ?: "")
                                            else -> "Установка WebRTC..."
                                        }
                                        Text(text = netText, fontSize = 11.sp, color = PerudoColors.TextMuted)
                                    }
                                }
                            }
                        }
                    }
                }

                // Start / Ready Button
                if (isHost) {
                    Button(
                        onClick = onStartMatch,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = PerudoColors.Gold,
                            contentColor = PerudoColors.GoldDarkText,
                        ),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                    ) {
                        Icon(Icons.Default.PlayArrow, contentDescription = null)
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Начать игру", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                    }
                } else {
                    Button(
                        onClick = onToggleReady,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (me?.ready == true) Color(0xFF1C332B) else PerudoColors.Emerald,
                            contentColor = if (me?.ready == true) PerudoColors.EmeraldBright else Color(0xFF071F1A),
                        ),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                    ) {
                        Text(
                            text = if (me?.ready == true) "Вы готовы — ждём хоста" else "Готов к игре",
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                        )
                    }
                }
            }
        }
    }

    if (showServerDialog) {
        var draftUrl by remember(state.serverUrl) { mutableStateOf(state.serverUrl) }
        AlertDialog(
            onDismissRequest = { showServerDialog = false },
            containerColor = PerudoColors.SurfaceDark,
            title = { Text("Сервер комнат (сигналинг WebRTC)", color = PerudoColors.TextPrimary) },
            text = {
                OutlinedTextField(
                    value = draftUrl,
                    onValueChange = { draftUrl = it },
                    label = { Text("URL сервера") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onChangeServerUrl(draftUrl)
                        showServerDialog = false
                    },
                ) {
                    Text("Сохранить", color = PerudoColors.GoldBright)
                }
            },
            dismissButton = {
                TextButton(onClick = { showServerDialog = false }) {
                    Text("Отмена", color = PerudoColors.TextSecondary)
                }
            },
        )
    }
}
