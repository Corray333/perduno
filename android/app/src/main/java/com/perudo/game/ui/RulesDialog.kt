package com.perudo.game.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun RulesDialog(onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = PerudoColors.SurfaceDark,
        title = {
            Text(
                text = "Правила Перудо",
                fontFamily = FontFamily.Serif,
                fontWeight = FontWeight.Bold,
                color = PerudoColors.TextPrimary,
            )
        },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                RuleBlock(
                    "1. Цель игры",
                    "У каждого из 4 игроков по 5 кубиков под стаканчиком (свободные места занимают боты). Побеждает последний игрок с кубиками.",
                )
                RuleBlock(
                    "2. Ставки",
                    "Игроки называют общее количество кубиков выбранной грани на всём столе. Каждый следующий ход нужно повысить грань или количество.",
                )
                RuleBlock(
                    "3. Пако (единицы — джокеры)",
                    "Единицы считаются за любую грань. Начать обычный раунд с Пако нельзя. Переход на Пако — половина ставки с округлением вверх; выход с Пако — удвоить и прибавить 1.",
                )
                RuleBlock(
                    "4. «Не верю!» и «Точно!»",
                    "«Не верю!» вскрывает все стаканчики: если кубиков меньше ставки, теряет автор ставки, иначе — проверяющий. «Точно!» (при 3+ игроках и <5 кубиках) возвращает +1 кубик при точном совпадении.",
                )
                RuleBlock(
                    "5. Раунд Палафико",
                    "Когда игрок впервые остаётся с 1 кубиком (при 3+ живых игроках), в следующем раунде Пако не джокеры, а грань может менять только игрок с 1 кубиком.",
                )
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Понятно", color = PerudoColors.GoldBright, fontWeight = FontWeight.Bold)
            }
        },
    )
}

@Composable
private fun RuleBlock(title: String, body: String) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(text = title, color = PerudoColors.GoldBright, fontWeight = FontWeight.Bold, fontSize = 14.sp)
        Text(text = body, color = PerudoColors.TextSecondary, fontSize = 13.sp)
    }
}
