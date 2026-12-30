import type { Bid, DieFace, SeatPlayerState } from '../shared/protocol';
import {
  ALL_FACES,
  canCallCalza,
  doesDieMatch,
  formatBidText,
  getDefaultNextBid,
  getMinQuantityForFace,
} from './rules';

export interface BotDecision {
  kind: 'bid' | 'dudo' | 'calza';
  quantity?: number;
  face?: DieFace;
  speech: string;
}

const DUDO_QUIPS = [
  'Да ну, не верю!',
  'Точно блефуешь!',
  'Слишком много, открываем!',
  'Не может быть столько!',
  'Хм... Врёшь ведь!',
];

const CALZA_QUIPS = [
  'Ровно столько! Проверяю!',
  'Чувствую, прямо в точку!',
  'Точно столько, клянусь!',
];

const BLUFF_QUIPS = [
  'Рискую!',
  'Пусть будет так...',
  'Думаю, там полно таких!',
  'А вот и повышу!',
  'Верю в удачу!',
];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Intentionally "not very smart" Perudo bot:
 * - Uses noisy, slightly flawed probability math
 * - Occasionally bluffs clumsily on faces it doesn't have
 * - Sometimes gets overly suspicious or overly gullible
 */
export function decideBotMove(params: {
  botSlot: number;
  botDice: DieFace[];
  players: SeatPlayerState[];
  currentBid: Bid | null;
  isPalafico: boolean;
  totalDiceOnTable: number;
}): BotDecision {
  const { botSlot, botDice, players, currentBid, isPalafico, totalDiceOnTable } = params;
  const botDiceCount = botDice.length;

  // Opening bid of the round
  if (!currentBid) {
    const allowedFaces: DieFace[] = isPalafico ? ALL_FACES : [2, 3, 4, 5, 6];

    // 32% chance of a goofy/clumsy bluff on a random face
    let chosenFace: DieFace;
    if (Math.random() < 0.32) {
      chosenFace = pickRandom(allowedFaces);
    } else {
      // Pick the face the bot actually holds the most of (with noisy tie-breaking)
      let bestFace = allowedFaces[0];
      let bestScore = -1;
      for (const f of allowedFaces) {
        const count = botDice.filter((d) => doesDieMatch(d, f, isPalafico)).length;
        const noisyScore = count + Math.random() * 0.9;
        if (noisyScore > bestScore) {
          bestScore = noisyScore;
          bestFace = f;
        }
      }
      chosenFace = bestFace;
    }

    const ownMatches = botDice.filter((d) => doesDieMatch(d, chosenFace, isPalafico)).length;
    const otherDice = Math.max(0, totalDiceOnTable - botDiceCount);
    // Clumsy opening estimate
    const roughExtra = Math.floor(otherDice * (0.14 + Math.random() * 0.16));
    const quantity = Math.max(1, Math.min(totalDiceOnTable, Math.max(1, ownMatches) + roughExtra));

    return {
      kind: 'bid',
      quantity,
      face: chosenFace,
      speech: `Начну с ${formatBidText({ quantity, face: chosenFace })}`,
    };
  }

  // Responding to an existing bid
  const ownMatching = botDice.filter((d) =>
    doesDieMatch(d, currentBid.face, isPalafico)
  ).length;
  const otherDice = Math.max(0, totalDiceOnTable - botDiceCount);

  // Flawed probability rate: bots are bad at math!
  const trueRate = !isPalafico && currentBid.face !== 1 ? 1 / 3 : 1 / 6;
  const mathMistake = (Math.random() - 0.45) * 0.24; // often overestimates or underestimates
  const gutBias = (Math.random() - 0.5) * 2.4; // +/- 1.2 dice gut feeling error
  const botEstimatedTotal = ownMatching + otherDice * Math.max(0.08, trueRate + mathMistake) + gutBias;

  const minNext = getDefaultNextBid(currentBid, isPalafico, botDiceCount, totalDiceOnTable);
  if (!minNext) {
    return { kind: 'dudo', speech: pickRandom(DUDO_QUIPS) };
  }

  const calzaAllowed = canCallCalza(players, currentBid, isPalafico, botSlot, botSlot);
  if (
    calzaAllowed &&
    Math.abs(currentBid.quantity - botEstimatedTotal) < 0.55 &&
    Math.random() < 0.12
  ) {
    return { kind: 'calza', speech: pickRandom(CALZA_QUIPS) };
  }

  // Decide whether to challenge ("Не верю!")
  const overbidAmount = currentBid.quantity - botEstimatedTotal;
  const wantsToCallDudo =
    overbidAmount > 1.05
      ? Math.random() < 0.78 // 22% gullible even when obviously too high!
      : overbidAmount > 0.25
        ? Math.random() < 0.38
        : currentBid.quantity >= 3 && Math.random() < 0.13; // occasionally paranoid

  if (wantsToCallDudo) {
    return { kind: 'dudo', speech: pickRandom(DUDO_QUIPS) };
  }

  // Otherwise choose a legal raise (often slightly suboptimal!)
  const candidates: Array<{ quantity: number; face: DieFace; weight: number }> = [];
  for (const face of ALL_FACES) {
    const minQty = getMinQuantityForFace(
      face,
      currentBid,
      isPalafico,
      botDiceCount,
      totalDiceOnTable
    );
    if (minQty === null) continue;

    const ownForFace = botDice.filter((d) => doesDieMatch(d, face, isPalafico)).length;
    const faceRate = !isPalafico && face !== 1 ? 1 / 3 : 1 / 6;
    const roughExpected = ownForFace + otherDice * faceRate;

    // Bot prefers faces it has, plus random chaos so it's unpredictable and beatable
    const feasibility = Math.max(0.15, 2.2 - (minQty - roughExpected));
    const weight = feasibility + ownForFace * 0.7 + Math.random() * 1.4;
    candidates.push({ quantity: minQty, face, weight });
  }

  if (candidates.length === 0) {
    return { kind: 'dudo', speech: pickRandom(DUDO_QUIPS) };
  }

  candidates.sort((a, b) => b.weight - a.weight);
  // Pick either top candidate or second candidate randomly (imperfect choice)
  const chosen =
    candidates.length > 1 && Math.random() < 0.35 ? candidates[1] : candidates[0];

  // 15% chance bot accidentally bumps quantity by +1 more than needed
  let finalQty = chosen.quantity;
  if (Math.random() < 0.15 && finalQty + 1 <= totalDiceOnTable) {
    finalQty += 1;
  }

  const speech =
    Math.random() < 0.35
      ? `${pickRandom(BLUFF_QUIPS)} ${formatBidText({ quantity: finalQty, face: chosen.face })}`
      : `Ставлю ${formatBidText({ quantity: finalQty, face: chosen.face })}`;

  return {
    kind: 'bid',
    quantity: finalQty,
    face: chosen.face,
    speech,
  };
}
