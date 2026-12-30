package com.perudo.game.ui

import androidx.annotation.DrawableRes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import com.perudo.game.R

object PerudoColors {
    val BgDark = Color(0xFF0B1411)
    val SurfaceDark = Color(0xFF131F1B)
    val SurfaceElevated = Color(0xFF1A2923)
    val SurfaceOverlay = Color(0xE60E1915)
    val Gold = Color(0xFFE0A43B)
    val GoldBright = Color(0xFFF2C15A)
    val GoldDarkText = Color(0xFF1A1308)
    val TextPrimary = Color(0xFFFBF3E4)
    val TextSecondary = Color(0xFFB8C4BC)
    val TextMuted = Color(0xFF8EA196)
    val Crimson = Color(0xFFC73C35)
    val CrimsonSoft = Color(0xFFF0766E)
    val Emerald = Color(0xFF2BB596)
    val EmeraldBright = Color(0xFF5CD4B8)
    val BorderGold = Color(0x38E0A43B)
}

private val PerudoDarkColorScheme = darkColorScheme(
    primary = PerudoColors.Gold,
    onPrimary = PerudoColors.GoldDarkText,
    secondary = PerudoColors.Emerald,
    onSecondary = Color(0xFF071F1A),
    background = PerudoColors.BgDark,
    onBackground = PerudoColors.TextPrimary,
    surface = PerudoColors.SurfaceDark,
    onSurface = PerudoColors.TextPrimary,
    error = PerudoColors.Crimson,
    onError = Color.White,
)

@Composable
fun PerudoTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = PerudoDarkColorScheme,
        content = content,
    )
}

@DrawableRes
fun avatarDrawableRes(avatar: String): Int = when (avatar) {
    "priestess" -> R.drawable.avatar_priestess
    "captain" -> R.drawable.avatar_captain
    "golem" -> R.drawable.avatar_golem_bot
    else -> R.drawable.avatar_merchant
}

fun avatarDisplayName(avatar: String): String = when (avatar) {
    "priestess" -> "Жрица Инти"
    "captain" -> "Капитан Кортес"
    "golem" -> "Каменный Идол"
    else -> "Купец Матео"
}

fun cupBodyColor(cupColor: String): Color = when (cupColor) {
    "emerald" -> Color(0xFF185C49)
    "gold" -> Color(0xFF8A5D19)
    "cobalt" -> Color(0xFF214573)
    else -> Color(0xFF7C2429)
}

fun cupRimColor(cupColor: String): Color = when (cupColor) {
    "emerald" -> Color(0xFF288F74)
    "gold" -> Color(0xFFCF9532)
    "cobalt" -> Color(0xFF3C71B5)
    else -> Color(0xFFB83E42)
}

fun cupColorLabel(cupColor: String): String = when (cupColor) {
    "emerald" -> "Изумрудный"
    "gold" -> "Золотой"
    "cobalt" -> "Лазурный"
    else -> "Бордовый"
}
