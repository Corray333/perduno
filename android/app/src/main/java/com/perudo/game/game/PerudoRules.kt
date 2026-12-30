package com.perudo.game.game

import com.perudo.game.model.Bid
import com.perudo.game.model.INITIAL_DICE
import com.perudo.game.model.SeatPlayerState
import kotlin.math.ceil

object PerudoRules {
    val ALL_FACES = listOf(1, 2, 3, 4, 5, 6)

    fun pluralDice(count: Int): String {
        val mod10 = count % 10
        val mod100 = count % 100
        return when {
            mod10 == 1 && mod100 != 11 -> "$count кубик"
            mod10 in 2..4 && mod100 !in 12..14 -> "$count кубика"
            else -> "$count кубиков"
        }
    }

    fun faceGenitive(face: Int, quantity: Int): String {
        if (face == 1) return "Пако"
        val forms = when (face) {
            2 -> Triple("двойка", "двойки", "двоек")
            3 -> Triple("тройка", "тройки", "троек")
            4 -> Triple("четвёрка", "четвёрки", "четвёрок")
            5 -> Triple("пятёрка", "пятёрки", "пятёрок")
            else -> Triple("шестёрка", "шестёрки", "шестёрок")
        }
        val mod10 = quantity % 10
        val mod100 = quantity % 100
        return when {
            mod10 == 1 && mod100 != 11 -> forms.first
            mod10 in 2..4 && mod100 !in 12..14 -> forms.second
            else -> forms.third
        }
    }

    fun formatBidText(quantity: Int, face: Int): String = "$quantity × ${faceGenitive(face, quantity)}"

    fun getMinQuantityForFace(
        face: Int,
        currentBid: Bid?,
        isPalafico: Boolean,
        playerDiceCount: Int,
        totalDiceOnTable: Int,
    ): Int? {
        if (totalDiceOnTable <= 0 || face !in 1..6) return null

        var minQty = when {
            currentBid == null -> {
                if (!isPalafico && face == 1) return null
                1
            }
            isPalafico -> {
                if (face != currentBid.face) {
                    if (playerDiceCount > 1) return null
                    if (face > currentBid.face) currentBid.quantity else currentBid.quantity + 1
                } else {
                    currentBid.quantity + 1
                }
            }
            else -> {
                if (currentBid.face == 1) {
                    if (face == 1) currentBid.quantity + 1 else currentBid.quantity * 2 + 1
                } else {
                    when {
                        face == 1 -> ceil(currentBid.quantity / 2.0).toInt()
                        face > currentBid.face -> currentBid.quantity
                        else -> currentBid.quantity + 1
                    }
                }
            }
        }

        if (minQty < 1) minQty = 1
        return if (minQty > totalDiceOnTable) null else minQty
    }

    fun isValidBid(
        quantity: Int,
        face: Int,
        currentBid: Bid?,
        isPalafico: Boolean,
        playerDiceCount: Int,
        totalDiceOnTable: Int,
    ): Boolean {
        if (quantity < 1 || quantity > totalDiceOnTable) return false
        val minQty = getMinQuantityForFace(face, currentBid, isPalafico, playerDiceCount, totalDiceOnTable)
        return minQty != null && quantity >= minQty
    }

    fun getDefaultNextBid(
        currentBid: Bid?,
        isPalafico: Boolean,
        playerDiceCount: Int,
        totalDiceOnTable: Int,
    ): Pair<Int, Int>? {
        if (currentBid == null) {
            val face = if (isPalafico) 1 else 2
            val min = getMinQuantityForFace(face, null, isPalafico, playerDiceCount, totalDiceOnTable)
            return min?.let { it to face }
        }

        if (!isPalafico && currentBid.face in 2..5) {
            val nextFace = currentBid.face + 1
            val min = getMinQuantityForFace(nextFace, currentBid, false, playerDiceCount, totalDiceOnTable)
            if (min != null) return min to nextFace
        }

        val sameMin = getMinQuantityForFace(currentBid.face, currentBid, isPalafico, playerDiceCount, totalDiceOnTable)
        if (sameMin != null) return sameMin to currentBid.face

        for (f in listOf(2, 3, 4, 5, 6, 1)) {
            val min = getMinQuantityForFace(f, currentBid, isPalafico, playerDiceCount, totalDiceOnTable)
            if (min != null) return min to f
        }
        return null
    }

    fun doesDieMatch(die: Int, targetFace: Int, isPalafico: Boolean): Boolean {
        if (die == targetFace) return true
        return !isPalafico && targetFace != 1 && die == 1
    }

    fun countMatchingDice(allDice: List<List<Int>>, targetFace: Int, isPalafico: Boolean): Int {
        var count = 0
        for (hand in allDice) {
            for (d in hand) {
                if (doesDieMatch(d, targetFace, isPalafico)) count++
            }
        }
        return count
    }

    fun canCallCalza(
        players: List<SeatPlayerState>,
        currentBid: Bid?,
        isPalafico: Boolean,
        turnSlot: Int,
        callerSlot: Int,
    ): Boolean {
        if (currentBid == null || isPalafico || turnSlot != callerSlot) return false
        val aliveCount = players.count { !it.eliminated && it.diceCount > 0 }
        if (aliveCount < 3) return false
        val caller = players.getOrNull(callerSlot) ?: return false
        return !caller.eliminated && caller.diceCount < INITIAL_DICE
    }
}
