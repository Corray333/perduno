package com.perudo.game.game

import com.perudo.game.model.Bid
import com.perudo.game.model.SeatPlayerState
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.random.Random

data class BotDecision(
    val kind: String, // "bid" | "dudo" | "calza"
    val quantity: Int? = null,
    val face: Int? = null,
    val speech: String,
)

object PerudoBot {
    private data class Candidate(val qty: Int, val face: Int, val weight: Double)

    private val dudoQuips = listOf(
        "Да ну, не верю!",
        "Точно блефуешь!",
        "Слишком много, открываем!",
        "Не может быть столько!",
        "Хм... Врёшь ведь!",
    )

    private val calzaQuips = listOf(
        "Ровно столько! Проверяю!",
        "Чувствую, прямо в точку!",
        "Точно столько, клянусь!",
    )

    private val bluffQuips = listOf(
        "Рискую!",
        "Пусть будет так...",
        "Думаю, там полно таких!",
        "А вот и повышу!",
        "Верю в удачу!",
    )

    /**
     * Intentionally "not very smart" Perudo bot:
     * noisy math, occasional clumsy bluffs, and slightly gullible/paranoid calls.
     */
    fun decideMove(
        botSlot: Int,
        botDice: List<Int>,
        players: List<SeatPlayerState>,
        currentBid: Bid?,
        isPalafico: Boolean,
        totalDiceOnTable: Int,
    ): BotDecision {
        val rng = Random.Default
        val botDiceCount = botDice.size

        if (currentBid == null) {
            val allowedFaces = if (isPalafico) PerudoRules.ALL_FACES else listOf(2, 3, 4, 5, 6)
            val chosenFace = if (rng.nextDouble() < 0.32) {
                allowedFaces.random(rng)
            } else {
                var bestFace = allowedFaces.first()
                var bestScore = -1.0
                for (f in allowedFaces) {
                    val c = botDice.count { PerudoRules.doesDieMatch(it, f, isPalafico) }
                    val noisy = c + rng.nextDouble() * 0.9
                    if (noisy > bestScore) {
                        bestScore = noisy
                        bestFace = f
                    }
                }
                bestFace
            }

            val ownMatches = botDice.count { PerudoRules.doesDieMatch(it, chosenFace, isPalafico) }
            val otherDice = max(0, totalDiceOnTable - botDiceCount)
            val roughExtra = floor(otherDice * (0.14 + rng.nextDouble() * 0.16)).toInt()
            val qty = max(1, min(totalDiceOnTable, max(1, ownMatches) + roughExtra))
            return BotDecision(
                kind = "bid",
                quantity = qty,
                face = chosenFace,
                speech = "Начну с ${PerudoRules.formatBidText(qty, chosenFace)}",
            )
        }

        val ownMatching = botDice.count { PerudoRules.doesDieMatch(it, currentBid.face, isPalafico) }
        val otherDice = max(0, totalDiceOnTable - botDiceCount)

        val trueRate = if (!isPalafico && currentBid.face != 1) 1.0 / 3.0 else 1.0 / 6.0
        val mathMistake = (rng.nextDouble() - 0.45) * 0.24
        val gutBias = (rng.nextDouble() - 0.5) * 2.4
        val estimatedTotal = ownMatching + otherDice * max(0.08, trueRate + mathMistake) + gutBias

        PerudoRules.getDefaultNextBid(currentBid, isPalafico, botDiceCount, totalDiceOnTable)
            ?: return BotDecision(kind = "dudo", speech = dudoQuips.random(rng))

        val calzaAllowed = PerudoRules.canCallCalza(players, currentBid, isPalafico, botSlot, botSlot)
        if (calzaAllowed && abs(currentBid.quantity - estimatedTotal) < 0.55 && rng.nextDouble() < 0.12) {
            return BotDecision(kind = "calza", speech = calzaQuips.random(rng))
        }

        val overbid = currentBid.quantity - estimatedTotal
        val callDudo = when {
            overbid > 1.05 -> rng.nextDouble() < 0.78
            overbid > 0.25 -> rng.nextDouble() < 0.38
            else -> currentBid.quantity >= 3 && rng.nextDouble() < 0.13
        }
        if (callDudo) {
            return BotDecision(kind = "dudo", speech = dudoQuips.random(rng))
        }

        val candidates = mutableListOf<Candidate>()
        for (face in PerudoRules.ALL_FACES) {
            val minQty = PerudoRules.getMinQuantityForFace(
                face,
                currentBid,
                isPalafico,
                botDiceCount,
                totalDiceOnTable,
            ) ?: continue
            val ownForFace = botDice.count { PerudoRules.doesDieMatch(it, face, isPalafico) }
            val faceRate = if (!isPalafico && face != 1) 1.0 / 3.0 else 1.0 / 6.0
            val roughExpected = ownForFace + otherDice * faceRate
            val feasibility = max(0.15, 2.2 - (minQty - roughExpected))
            val weight = feasibility + ownForFace * 0.7 + rng.nextDouble() * 1.4
            candidates.add(Candidate(minQty, face, weight))
        }

        if (candidates.isEmpty()) {
            return BotDecision(kind = "dudo", speech = dudoQuips.random(rng))
        }

        candidates.sortByDescending { it.weight }
        val chosen = if (candidates.size > 1 && rng.nextDouble() < 0.35) candidates[1] else candidates[0]
        var finalQty = chosen.qty
        if (rng.nextDouble() < 0.15 && finalQty + 1 <= totalDiceOnTable) {
            finalQty += 1
        }

        val speech = if (rng.nextDouble() < 0.35) {
            "${bluffQuips.random(rng)} ${PerudoRules.formatBidText(finalQty, chosen.face)}"
        } else {
            "Ставлю ${PerudoRules.formatBidText(finalQty, chosen.face)}"
        }

        return BotDecision(
            kind = "bid",
            quantity = finalQty,
            face = chosen.face,
            speech = speech,
        )
    }
}
