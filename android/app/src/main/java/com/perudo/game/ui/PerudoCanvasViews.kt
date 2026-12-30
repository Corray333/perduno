package com.perudo.game.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

@Composable
fun PortraitAvatarView(
    avatar: String,
    size: Dp = 44.dp,
    active: Boolean = false,
    eliminated: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(12.dp)
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .border(
                width = if (active) 2.dp else 1.dp,
                color = if (active) PerudoColors.GoldBright else PerudoColors.BorderGold,
                shape = shape,
            )
            .alpha(if (eliminated) 0.45f else 1f),
    ) {
        Image(
            painter = painterResource(id = avatarDrawableRes(avatar)),
            contentDescription = avatarDisplayName(avatar),
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer(scaleX = 1.12f, scaleY = 1.12f),
        )
    }
}

@Composable
fun PerudoDieView(
    face: Int,
    size: Dp = 42.dp,
    highlighted: Boolean = false,
    dimmed: Boolean = false,
    modifier: Modifier = Modifier,
) {
    Canvas(
        modifier = modifier
            .size(size)
            .alpha(if (dimmed) 0.35f else 1f),
    ) {
        val w = this.size.width
        val h = this.size.height
        val radius = w * 0.22f

        val bgBrush = if (face == 1) {
            Brush.linearGradient(
                colors = listOf(Color(0xFFFBF3DF), Color(0xFFEAD8B3), Color(0xFFD6BC8C)),
                start = Offset.Zero,
                end = Offset(w, h),
            )
        } else {
            Brush.linearGradient(
                colors = listOf(Color(0xFFFAF4E8), Color(0xFFECE1CC), Color(0xFFD9C8AA)),
                start = Offset.Zero,
                end = Offset(w, h),
            )
        }

        drawRoundRect(
            brush = bgBrush,
            cornerRadius = CornerRadius(radius, radius),
        )

        drawRoundRect(
            color = if (highlighted) PerudoColors.GoldBright else Color(0x73705530),
            cornerRadius = CornerRadius(radius, radius),
            style = Stroke(width = if (highlighted) w * 0.065f else w * 0.03f),
        )

        if (face == 1) {
            // Engraved 8-ray Inca Sun emblem (Paco)
            val center = Offset(w / 2f, h / 2f)
            for (angle in 0 until 360 step 45) {
                rotate(degrees = angle.toFloat(), pivot = center) {
                    val ray = Path().apply {
                        moveTo(w * 0.50f, h * 0.14f)
                        lineTo(w * 0.55f, h * 0.29f)
                        lineTo(w * 0.45f, h * 0.29f)
                        close()
                    }
                    drawPath(ray, color = Color(0xFFB8342A))
                }
            }
            drawCircle(color = Color(0xFFC98924), radius = w * 0.20f, center = center)
            drawCircle(color = Color(0xFFB8342A), radius = w * 0.135f, center = center)
            drawCircle(color = Color(0xFFF7E3B5), radius = w * 0.06f, center = center)
        } else {
            val pipColor = if (face == 6) Color(0xFF7F1D1D) else Color(0xFF1F1916)
            val pipRadius = w * 0.092f
            val coords: List<Pair<Float, Float>> = when (face) {
                2 -> listOf(0.28f to 0.28f, 0.72f to 0.72f)
                3 -> listOf(0.28f to 0.28f, 0.50f to 0.50f, 0.72f to 0.72f)
                4 -> listOf(0.28f to 0.28f, 0.72f to 0.28f, 0.28f to 0.72f, 0.72f to 0.72f)
                5 -> listOf(
                    0.28f to 0.28f,
                    0.72f to 0.28f,
                    0.50f to 0.50f,
                    0.28f to 0.72f,
                    0.72f to 0.72f,
                )
                else -> listOf(
                    0.28f to 0.24f,
                    0.72f to 0.24f,
                    0.28f to 0.50f,
                    0.72f to 0.50f,
                    0.28f to 0.76f,
                    0.72f to 0.76f,
                )
            }
            for ((px, py) in coords) {
                drawCircle(color = pipColor, radius = pipRadius, center = Offset(w * px, h * py))
            }
        }
    }
}

@Composable
fun LeatherCupView(
    cupColor: String,
    shaking: Boolean = false,
    lifted: Boolean = false,
    size: Dp = 44.dp,
    modifier: Modifier = Modifier,
) {
    val infinite = rememberInfiniteTransition(label = "cupShake")
    val shakeRot by infinite.animateFloat(
        initialValue = -8f,
        targetValue = 8f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 120, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "shakeAngle",
    )

    val liftY by animateFloatAsState(
        targetValue = if (lifted) -10f else 0f,
        animationSpec = tween(260),
        label = "cupLift",
    )
    val cupAlpha by animateFloatAsState(
        targetValue = if (lifted) 0.45f else 1f,
        animationSpec = tween(260),
        label = "cupAlpha",
    )

    val body = cupBodyColor(cupColor)
    val rim = cupRimColor(cupColor)

    Canvas(
        modifier = modifier
            .size(width = size, height = size * 1.15f)
            .graphicsLayer(
                rotationZ = if (shaking) shakeRot else 0f,
                translationY = liftY,
                alpha = cupAlpha,
            ),
    ) {
        val w = this.size.width
        val h = this.size.height

        val cupPath = Path().apply {
            moveTo(w * 0.22f, h * 0.18f)
            lineTo(w * 0.78f, h * 0.18f)
            lineTo(w * 0.90f, h * 0.85f)
            quadraticTo(w * 0.50f, h * 0.95f, w * 0.10f, h * 0.85f)
            close()
        }

        drawPath(
            path = cupPath,
            brush = Brush.horizontalGradient(
                colors = listOf(Color(0xFF140D0A), rim, body, Color(0xFF120B09)),
            ),
        )
        drawPath(
            path = cupPath,
            color = Color(0x66F2C15A),
            style = Stroke(width = w * 0.03f),
        )

        // Top oval base
        drawOval(
            color = body,
            topLeft = Offset(w * 0.22f, h * 0.11f),
            size = Size(w * 0.56f, h * 0.13f),
        )
        drawOval(
            color = Color(0x88F2C15A),
            topLeft = Offset(w * 0.22f, h * 0.11f),
            size = Size(w * 0.56f, h * 0.13f),
            style = Stroke(width = w * 0.024f),
        )

        // Golden Inca sun emblem on cup
        val sunCenter = Offset(w * 0.52f, h * 0.55f)
        for (a in 0 until 360 step 45) {
            rotate(a.toFloat(), pivot = sunCenter) {
                drawLine(
                    color = PerudoColors.GoldBright,
                    start = Offset(sunCenter.x, sunCenter.y - w * 0.15f),
                    end = Offset(sunCenter.x, sunCenter.y - w * 0.21f),
                    strokeWidth = w * 0.028f,
                    cap = StrokeCap.Round,
                )
            }
        }
        drawCircle(
            color = PerudoColors.GoldBright,
            radius = w * 0.12f,
            center = sunCenter,
            style = Stroke(width = w * 0.028f),
        )
        drawCircle(
            color = PerudoColors.GoldBright,
            radius = w * 0.05f,
            center = sunCenter,
        )
    }
}
