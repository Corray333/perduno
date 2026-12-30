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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.automirrored.filled.MenuBook
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.perudo.game.R
import com.perudo.game.game.PerudoRules
import com.perudo.game.model.PerudoGameState
import com.perudo.game.model.PlayerGameAction
import com.perudo.game.model.RoomState
import com.perudo.game.model.SeatPlayerState
import kotlinx.coroutines.delay

@Composable
fun GameTableScreen(
    room: RoomState,
    clientId: String,
    gameState: PerudoGameState,
    connected: Boolean,
    muted: Boolean,
    onToggleMute: () -> Unit,
    onOpenRules: () -> Unit,
    onShareInvite: () -> Unit,
    onForceReconnect: () -> Unit,
    onSendAction: (PlayerGameAction) -> Unit,
    onReturnLobby: () -> Unit,
    onLeaveRoom: () -> Unit,
) {
    val isHost = room.hostId == clientId
    val mySeat = gameState.players.firstOrNull { !it.isBot && it.id == clientId }
        ?: gameState.players.first()
    val mySlot = mySeat.slot
    val isMyTurn = gameState.phase == "bidding" && gameState.turnSlot == mySlot && !mySeat.eliminated

    var selectedFace by remember { mutableIntStateOf(2) }
    var selectedQty by remember { mutableIntStateOf(1) }
    var countdownSec by remember { mutableIntStateOf(0) }

    LaunchedEffect(
        isMyTurn,
        gameState.currentBid?.quantity,
        gameState.currentBid?.face,
        gameState.isPalafico,
        gameState.round,
        mySeat.diceCount,
        gameState.totalDiceOnTable,
    ) {
        if (isMyTurn) {
            PerudoRules.getDefaultNextBid(
                gameState.currentBid,
                gameState.isPalafico,
                mySeat.diceCount,
                gameState.totalDiceOnTable,
            )?.let { (qty, face) ->
                selectedQty = qty
                selectedFace = face
            }
        }
    }

    LaunchedEffect(gameState.phase, gameState.showdownEndsAt) {
        val endsAt = gameState.showdownEndsAt
        if (gameState.phase != "showdown" || endsAt == null) {
            countdownSec = 0
            return@LaunchedEffect
        }
        while (true) {
            val rem = ((endsAt - System.currentTimeMillis()) / 1000L)
                .toInt()
                .coerceAtLeast(0)
            countdownSec = rem
            delay(250L)
        }
    }

    val opponents = listOf(
        gameState.players[(mySlot + 1) % 4],
        gameState.players[(mySlot + 2) % 4],
        gameState.players[(mySlot + 3) % 4],
    )

    val isRevealed = gameState.phase == "showdown" || gameState.phase == "game_over"
    val showdownFace = gameState.showdown?.bid?.face
    val activePlayer = gameState.players.getOrNull(gameState.turnSlot)
    val currentBidder = gameState.currentBid?.let { gameState.players.getOrNull(it.playerSlot) }

    val minQtyForSelected = PerudoRules.getMinQuantityForFace(
        selectedFace,
        gameState.currentBid,
        gameState.isPalafico,
        mySeat.diceCount,
        gameState.totalDiceOnTable,
    )
    val canSubmitBid = isMyTurn && PerudoRules.isValidBid(
        selectedQty,
        selectedFace,
        gameState.currentBid,
        gameState.isPalafico,
        mySeat.diceCount,
        gameState.totalDiceOnTable,
    )
    val canDudo = isMyTurn && gameState.currentBid != null
    val canCalza = isMyTurn && PerudoRules.canCallCalza(
        gameState.players,
        gameState.currentBid,
        gameState.isPalafico,
        gameState.turnSlot,
        mySlot,
    )

    Box(modifier = Modifier.fillMaxSize().background(PerudoColors.BgDark)) {
        // Table Felt Background
        Image(
            painter = painterResource(id = R.drawable.perudo_table_felt),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize().alpha(0.75f),
        )
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        colors = listOf(Color(0xB807110E), Color(0x45091813), Color(0xCC07110E)),
                    ),
                ),
        )

        Column(modifier = Modifier.fillMaxSize()) {
            // Compact Top HUD (background extends behind status bar; content stays in safe zone)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PerudoColors.SurfaceOverlay)
                    .windowInsetsPadding(
                        WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal),
                    )
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Перудо · Раунд ${gameState.round}",
                        fontFamily = FontFamily.Serif,
                        fontWeight = FontWeight.Bold,
                        fontSize = 18.sp,
                        color = PerudoColors.TextPrimary,
                    )
                    Text(
                        text = "На столе: ${PerudoRules.pluralDice(gameState.totalDiceOnTable)}" +
                            if (gameState.isPalafico) " · Палафико" else "",
                        fontSize = 11.sp,
                        color = if (gameState.isPalafico) PerudoColors.GoldBright else PerudoColors.TextSecondary,
                    )
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = onShareInvite) {
                        Icon(Icons.Default.Share, contentDescription = "Пригласить", tint = PerudoColors.GoldBright)
                    }
                    IconButton(onClick = onOpenRules) {
                        Icon(Icons.AutoMirrored.Filled.MenuBook, contentDescription = "Правила", tint = PerudoColors.TextSecondary)
                    }
                    IconButton(onClick = onToggleMute) {
                        Icon(
                            if (muted) Icons.AutoMirrored.Filled.VolumeOff else Icons.AutoMirrored.Filled.VolumeUp,
                            contentDescription = "Звук",
                            tint = PerudoColors.TextSecondary,
                        )
                    }
                    IconButton(onClick = if (isHost) onReturnLobby else onLeaveRoom) {
                        Icon(
                            Icons.AutoMirrored.Filled.ExitToApp,
                            contentDescription = "Выйти",
                            tint = PerudoColors.TextSecondary,
                        )
                    }
                }
            }

            // Reconnecting Banner
            if (!connected) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xF02C1A12))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Default.WifiOff, contentDescription = null, tint = PerudoColors.GoldBright, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Связь прервалась — переподключаемся...",
                            fontSize = 12.sp,
                            color = Color(0xFFF8DFBE),
                        )
                    }
                    OutlinedButton(
                        onClick = onForceReconnect,
                        border = BorderStroke(1.dp, PerudoColors.Gold),
                        shape = RoundedCornerShape(8.dp),
                    ) {
                        Icon(Icons.Default.Refresh, contentDescription = null, tint = PerudoColors.GoldBright, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Повторить", fontSize = 11.sp, color = PerudoColors.GoldBright)
                    }
                }
            }

            // Opponents Row (3 seats clockwise)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                for (seat in opponents) {
                    OpponentSeatCard(
                        seat = seat,
                        isTurn = gameState.phase == "bidding" && gameState.turnSlot == seat.slot,
                        shaking = gameState.phase == "rolling",
                        revealed = isRevealed,
                        showdownFace = showdownFace,
                        isPalafico = gameState.isPalafico,
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            // Center Focal Stage
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                when (gameState.phase) {
                    "rolling" -> {
                        Surface(
                            color = PerudoColors.SurfaceOverlay,
                            shape = RoundedCornerShape(18.dp),
                            border = BorderStroke(1.dp, PerudoColors.BorderGold),
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier.padding(horizontal = 24.dp, vertical = 18.dp),
                            ) {
                                Text(
                                    text = "Раунд ${gameState.round}",
                                    fontFamily = FontFamily.Serif,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 24.sp,
                                    color = PerudoColors.TextPrimary,
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = if (gameState.isPalafico) {
                                        "Раунд Палафико — единицы не джокеры"
                                    } else {
                                        "Перемешиваем кубики под стаканчиками..."
                                    },
                                    fontSize = 13.sp,
                                    color = PerudoColors.TextSecondary,
                                    textAlign = TextAlign.Center,
                                )
                            }
                        }
                    }

                    "bidding" -> {
                        Surface(
                            color = PerudoColors.SurfaceOverlay,
                            shape = RoundedCornerShape(20.dp),
                            border = BorderStroke(1.dp, PerudoColors.BorderGold),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier.padding(horizontal = 18.dp, vertical = 16.dp),
                            ) {
                                val bid = gameState.currentBid
                                if (bid != null && currentBidder != null) {
                                    Text(
                                        text = "Текущая ставка · ${currentBidder.name}",
                                        fontSize = 12.sp,
                                        color = PerudoColors.TextSecondary,
                                    )
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        Text(
                                            text = "${bid.quantity}",
                                            fontFamily = FontFamily.Serif,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 46.sp,
                                            color = PerudoColors.GoldBright,
                                        )
                                        Text("×", fontSize = 24.sp, color = PerudoColors.TextMuted)
                                        PerudoDieView(face = bid.face, size = 54.dp, highlighted = true)
                                    }
                                    Spacer(modifier = Modifier.height(6.dp))
                                    Text(
                                        text = PerudoRules.formatBidText(bid.quantity, bid.face),
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 14.sp,
                                        color = PerudoColors.TextPrimary,
                                    )
                                } else {
                                    Text(
                                        text = "Первая ставка",
                                        fontFamily = FontFamily.Serif,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 24.sp,
                                        color = PerudoColors.TextPrimary,
                                    )
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text(
                                        text = if (isMyTurn) "Ваш ход — выберите ставку ниже" else "Ходит ${activePlayer?.name ?: "..."}",
                                        fontSize = 13.sp,
                                        color = PerudoColors.TextSecondary,
                                    )
                                }
                                Spacer(modifier = Modifier.height(8.dp))
                                Text(
                                    text = if (gameState.isPalafico) {
                                        "Палафико: Пако (1) не джокеры"
                                    } else {
                                        "Пако (1) считаются за любую грань"
                                    },
                                    fontSize = 11.sp,
                                    color = PerudoColors.TextMuted,
                                )
                            }
                        }
                    }

                    "showdown" -> {
                        val sd = gameState.showdown
                        if (sd != null) {
                            Surface(
                                color = Color(0xF2101C17),
                                shape = RoundedCornerShape(20.dp),
                                border = BorderStroke(1.5.dp, PerudoColors.Gold),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    modifier = Modifier.padding(16.dp),
                                ) {
                                    Text(
                                        text = if (sd.kind == "dudo") "Проверка «Не верю!»" else "Проверка «Точно!»",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = PerudoColors.GoldBright,
                                    )
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(20.dp),
                                    ) {
                                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                            Text("Ставка", fontSize = 11.sp, color = PerudoColors.TextMuted)
                                            Row(verticalAlignment = Alignment.CenterVertically) {
                                                Text(
                                                    text = "${sd.bid.quantity}×",
                                                    fontWeight = FontWeight.Bold,
                                                    fontSize = 24.sp,
                                                    color = PerudoColors.TextPrimary,
                                                )
                                                Spacer(modifier = Modifier.width(4.dp))
                                                PerudoDieView(face = sd.bid.face, size = 30.dp)
                                            }
                                        }
                                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                            Text("На столе", fontSize = 11.sp, color = PerudoColors.TextMuted)
                                            Text(
                                                text = "${sd.actualCount}",
                                                fontFamily = FontFamily.Serif,
                                                fontWeight = FontWeight.Bold,
                                                fontSize = 34.sp,
                                                color = PerudoColors.GoldBright,
                                            )
                                        }
                                    }
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Text(
                                        text = sd.summaryText,
                                        fontSize = 13.sp,
                                        color = PerudoColors.TextPrimary,
                                        textAlign = TextAlign.Center,
                                    )
                                    Spacer(modifier = Modifier.height(10.dp))
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        if (isHost) {
                                            Button(
                                                onClick = { onSendAction(PlayerGameAction(kind = "next_round")) },
                                                colors = ButtonDefaults.buttonColors(
                                                    containerColor = PerudoColors.Gold,
                                                    contentColor = PerudoColors.GoldDarkText,
                                                ),
                                                shape = RoundedCornerShape(10.dp),
                                            ) {
                                                Text("Дальше", fontWeight = FontWeight.Bold)
                                            }
                                        }
                                        Text(
                                            text = "Автопереход: $countdownSec с",
                                            fontSize = 12.sp,
                                            color = PerudoColors.TextSecondary,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    "game_over" -> {
                        val winner = gameState.winnerSlot?.let { gameState.players.getOrNull(it) }
                        Surface(
                            color = Color(0xF5101C17),
                            shape = RoundedCornerShape(20.dp),
                            border = BorderStroke(1.5.dp, PerudoColors.GoldBright),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier.padding(20.dp),
                            ) {
                                Text("Партия завершена", fontSize = 12.sp, color = PerudoColors.GoldBright)
                                Spacer(modifier = Modifier.height(10.dp))
                                if (winner != null) {
                                    PortraitAvatarView(avatar = winner.avatar, size = 64.dp, active = true)
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Text(
                                        text = "Победил ${winner.name}",
                                        fontFamily = FontFamily.Serif,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 24.sp,
                                        color = PerudoColors.TextPrimary,
                                    )
                                }
                                Spacer(modifier = Modifier.height(14.dp))
                                if (isHost) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Button(
                                            onClick = { onSendAction(PlayerGameAction(kind = "rematch")) },
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = PerudoColors.Gold,
                                                contentColor = PerudoColors.GoldDarkText,
                                            ),
                                            shape = RoundedCornerShape(10.dp),
                                        ) {
                                            Text("Ещё раз", fontWeight = FontWeight.Bold)
                                        }
                                        OutlinedButton(
                                            onClick = onReturnLobby,
                                            border = BorderStroke(1.dp, PerudoColors.BorderGold),
                                            shape = RoundedCornerShape(10.dp),
                                        ) {
                                            Text("В лобби", color = PerudoColors.TextPrimary)
                                        }
                                    }
                                } else {
                                    Text(
                                        text = "Ждём решения создателя стола...",
                                        fontSize = 12.sp,
                                        color = PerudoColors.TextSecondary,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Bottom Player Hand & Tactile Bidding Deck
            Surface(
                color = Color(0xF00E1915),
                shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
                border = BorderStroke(
                    width = if (isMyTurn) 1.5.dp else 1.dp,
                    color = if (isMyTurn) PerudoColors.GoldBright else PerudoColors.BorderGold,
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .windowInsetsPadding(
                            WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal),
                        )
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    // My profile + Dice row
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            PortraitAvatarView(
                                avatar = mySeat.avatar,
                                size = 40.dp,
                                active = isMyTurn,
                                eliminated = mySeat.eliminated,
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Column {
                                Text(
                                    text = mySeat.name,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    color = PerudoColors.TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = if (mySeat.eliminated) "Вы выбыли" else PerudoRules.pluralDice(mySeat.diceCount),
                                    fontSize = 11.sp,
                                    color = if (isMyTurn) PerudoColors.GoldBright else PerudoColors.TextSecondary,
                                )
                            }
                        }

                        if (!mySeat.eliminated) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                LeatherCupView(
                                    cupColor = mySeat.cupColor,
                                    shaking = gameState.phase == "rolling",
                                    lifted = isRevealed,
                                    size = 34.dp,
                                )
                                for (die in mySeat.dice) {
                                    val hlShowdown = isRevealed && showdownFace != null &&
                                        PerudoRules.doesDieMatch(die, showdownFace, gameState.isPalafico)
                                    val hlSelect = isMyTurn && !isRevealed &&
                                        PerudoRules.doesDieMatch(die, selectedFace, gameState.isPalafico)
                                    PerudoDieView(
                                        face = die,
                                        size = 40.dp,
                                        highlighted = hlShowdown || hlSelect,
                                        dimmed = isRevealed && showdownFace != null && !hlShowdown,
                                    )
                                }
                            }
                        }
                    }

                    // Bidding controls on my turn
                    if (isMyTurn) {
                        // Face selector row (1..6)
                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color(0xFF09120F))
                                .padding(6.dp),
                        ) {
                            for (face in PerudoRules.ALL_FACES) {
                                val minForFace = PerudoRules.getMinQuantityForFace(
                                    face,
                                    gameState.currentBid,
                                    gameState.isPalafico,
                                    mySeat.diceCount,
                                    gameState.totalDiceOnTable,
                                )
                                val disabled = minForFace == null
                                val active = selectedFace == face && !disabled

                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .size(44.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(if (active) PerudoColors.Gold.copy(alpha = 0.25f) else Color.Transparent)
                                        .border(
                                            width = if (active) 2.dp else 0.dp,
                                            color = if (active) PerudoColors.GoldBright else Color.Transparent,
                                            shape = RoundedCornerShape(10.dp),
                                        )
                                        .alpha(if (disabled) 0.25f else 1f)
                                        .clickable(enabled = !disabled) {
                                            selectedFace = face
                                            if (minForFace != null) {
                                                selectedQty = selectedQty.coerceIn(minForFace, gameState.totalDiceOnTable)
                                            }
                                        },
                                ) {
                                    PerudoDieView(face = face, size = 34.dp)
                                }
                            }
                        }

                        // Stepper + Actions
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            // Qty stepper
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(Color(0xFF09120F))
                                    .border(1.dp, PerudoColors.BorderGold, RoundedCornerShape(12.dp)),
                            ) {
                                IconButton(
                                    onClick = { selectedQty = (selectedQty - 1).coerceAtLeast(minQtyForSelected ?: 1) },
                                    enabled = minQtyForSelected != null && selectedQty > minQtyForSelected,
                                    modifier = Modifier.size(40.dp),
                                ) {
                                    Icon(Icons.Default.Remove, contentDescription = "Меньше", tint = PerudoColors.TextPrimary)
                                }
                                Text(
                                    text = "$selectedQty",
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 18.sp,
                                    color = PerudoColors.TextPrimary,
                                    modifier = Modifier.padding(horizontal = 6.dp),
                                )
                                IconButton(
                                    onClick = { selectedQty = (selectedQty + 1).coerceAtMost(gameState.totalDiceOnTable) },
                                    enabled = selectedQty < gameState.totalDiceOnTable,
                                    modifier = Modifier.size(40.dp),
                                ) {
                                    Icon(Icons.Default.Add, contentDescription = "Больше", tint = PerudoColors.TextPrimary)
                                }
                            }

                            Button(
                                onClick = {
                                    onSendAction(
                                        PlayerGameAction(
                                            kind = "bid",
                                            quantity = selectedQty,
                                            face = selectedFace,
                                        ),
                                    )
                                },
                                enabled = canSubmitBid,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = PerudoColors.Gold,
                                    contentColor = PerudoColors.GoldDarkText,
                                ),
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier
                                    .weight(1f)
                                    .height(46.dp),
                            ) {
                                Text(
                                    text = "Ставка ${selectedQty}×${if (selectedFace == 1) "П" else selectedFace}",
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                )
                            }
                        }

                        if (canDudo || canCalza) {
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                if (canDudo) {
                                    Button(
                                        onClick = { onSendAction(PlayerGameAction(kind = "dudo")) },
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = PerudoColors.Crimson,
                                            contentColor = Color.White,
                                        ),
                                        shape = RoundedCornerShape(12.dp),
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(44.dp),
                                    ) {
                                        Text("Не верю!", fontWeight = FontWeight.Bold)
                                    }
                                }
                                if (canCalza) {
                                    Button(
                                        onClick = { onSendAction(PlayerGameAction(kind = "calza")) },
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = PerudoColors.Emerald,
                                            contentColor = Color(0xFF071F1A),
                                        ),
                                        shape = RoundedCornerShape(12.dp),
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(44.dp),
                                    ) {
                                        Text("Точно! (+1)", fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    } else if (!mySeat.eliminated) {
                        Text(
                            text = when (gameState.phase) {
                                "rolling" -> "Бросаем кубики..."
                                "showdown" -> "Считаем кубики на столе..."
                                "game_over" -> "Игра окончена"
                                else -> "Ходит ${activePlayer?.name ?: "..."}" +
                                    if (activePlayer?.isBot == true) " (думает...)" else ""
                            },
                            fontSize = 13.sp,
                            color = PerudoColors.TextSecondary,
                            modifier = Modifier.fillMaxWidth(),
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun OpponentSeatCard(
    seat: SeatPlayerState,
    isTurn: Boolean,
    shaking: Boolean,
    revealed: Boolean,
    showdownFace: Int?,
    isPalafico: Boolean,
    modifier: Modifier = Modifier,
) {
    Surface(
        color = when {
            seat.eliminated -> Color(0x990C1411)
            isTurn -> Color(0xEB182A22)
            else -> Color(0xD90F1A16)
        },
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(
            width = if (isTurn) 1.5.dp else 1.dp,
            color = if (isTurn) PerudoColors.GoldBright else PerudoColors.BorderGold,
        ),
        modifier = modifier.alpha(if (seat.eliminated) 0.55f else 1f),
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.padding(8.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            PortraitAvatarView(
                avatar = seat.avatar,
                size = 38.dp,
                active = isTurn,
                eliminated = seat.eliminated,
            )
            Text(
                text = seat.name,
                fontWeight = FontWeight.Bold,
                fontSize = 12.sp,
                color = PerudoColors.TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = when {
                    seat.eliminated -> "Выбыл"
                    seat.disconnected -> "Офлайн · бот"
                    seat.isBot -> "${seat.diceCount} куб · Бот"
                    else -> PerudoRules.pluralDice(seat.diceCount)
                },
                fontSize = 10.sp,
                color = if (seat.disconnected) PerudoColors.GoldBright else PerudoColors.TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )

            if (!seat.eliminated) {
                if (revealed && seat.dice.isNotEmpty()) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        for (d in seat.dice) {
                            val matched = showdownFace != null &&
                                PerudoRules.doesDieMatch(d, showdownFace, isPalafico)
                            PerudoDieView(
                                face = d,
                                size = 20.dp,
                                highlighted = matched,
                                dimmed = showdownFace != null && !matched,
                            )
                        }
                    }
                } else {
                    LeatherCupView(
                        cupColor = seat.cupColor,
                        shaking = shaking,
                        lifted = revealed,
                        size = 28.dp,
                    )
                }
            }

            val speech = seat.lastSpeech
            if (!speech.isNullOrBlank() && !seat.eliminated) {
                Surface(
                    color = Color(0xFFF7EBD4),
                    shape = RoundedCornerShape(8.dp),
                ) {
                    Text(
                        text = speech,
                        color = PerudoColors.GoldDarkText,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }
            }
        }
    }
}
