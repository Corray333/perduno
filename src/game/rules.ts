import {
  INITIAL_DICE,
  type Bid,
  type DieFace,
  type SeatPlayerState,
} from '../shared/protocol';

export const ALL_FACES: DieFace[] = [1, 2, 3, 4, 5, 6];

export function pluralDice(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} кубик`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} кубика`;
  return `${count} кубиков`;
}

export function faceLabel(face: DieFace): string {
  switch (face) {
    case 1:
      return 'Пако (1)';
    case 2:
      return 'Двойки (2)';
    case 3:
      return 'Тройки (3)';
    case 4:
      return 'Четвёрки (4)';
    case 5:
      return 'Пятёрки (5)';
    case 6:
      return 'Шестёрки (6)';
  }
}

export function faceGenitive(face: DieFace, quantity: number): string {
  if (face === 1) return quantity === 1 ? 'Пако' : 'Пако';
  const forms: Record<Exclude<DieFace, 1>, [string, string, string]> = {
    2: ['двойка', 'двойки', 'двоек'],
    3: ['тройка', 'тройки', 'троек'],
    4: ['четвёрка', 'четвёрки', 'четвёрок'],
    5: ['пятёрка', 'пятёрки', 'пятёрок'],
    6: ['шестёрка', 'шестёрки', 'шестёрок'],
  };
  const [one, few, many] = forms[face];
  const mod10 = quantity % 10;
  const mod100 = quantity % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function formatBidText(bid: Pick<Bid, 'quantity' | 'face'>): string {
  return `${bid.quantity} × ${faceGenitive(bid.face, bid.quantity)}`;
}

/**
 * Returns the minimum legal quantity for bidding `face` right now, or `null` if `face`
 * is disallowed by Perudo rules or exceeds total dice on the table.
 */
export function getMinQuantityForFace(
  face: DieFace,
  currentBid: Bid | null,
  isPalafico: boolean,
  playerDiceCount: number,
  totalDiceOnTable: number
): number | null {
  if (totalDiceOnTable <= 0) return null;

  let minQty: number;

  if (!currentBid) {
    // In standard Perudo, opening a non-Palafico round with Paco (1s) is forbidden
    if (!isPalafico && face === 1) {
      return null;
    }
    minQty = 1;
  } else if (isPalafico) {
    // Palafico: 1s are NOT wild. Only a 1-die player may change the face.
    if (face !== currentBid.face) {
      if (playerDiceCount > 1) {
        return null;
      }
      minQty = face > currentBid.face ? currentBid.quantity : currentBid.quantity + 1;
    } else {
      minQty = currentBid.quantity + 1;
    }
  } else {
    // Normal round: 1s (Paco) are wild
    if (currentBid.face === 1) {
      if (face === 1) {
        minQty = currentBid.quantity + 1;
      } else {
        // Leaving Paco requires double + 1
        minQty = currentBid.quantity * 2 + 1;
      }
    } else {
      if (face === 1) {
        // Switching to Paco requires ceil(quantity / 2)
        minQty = Math.ceil(currentBid.quantity / 2);
      } else if (face > currentBid.face) {
        minQty = currentBid.quantity;
      } else {
        minQty = currentBid.quantity + 1;
      }
    }
  }

  if (minQty < 1) minQty = 1;
  if (minQty > totalDiceOnTable) return null;
  return minQty;
}

export function isValidBid(
  quantity: number,
  face: DieFace,
  currentBid: Bid | null,
  isPalafico: boolean,
  playerDiceCount: number,
  totalDiceOnTable: number
): boolean {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > totalDiceOnTable) {
    return false;
  }
  const minQty = getMinQuantityForFace(
    face,
    currentBid,
    isPalafico,
    playerDiceCount,
    totalDiceOnTable
  );
  return minQty !== null && quantity >= minQty;
}

export function getDefaultNextBid(
  currentBid: Bid | null,
  isPalafico: boolean,
  playerDiceCount: number,
  totalDiceOnTable: number
): { quantity: number; face: DieFace } | null {
  if (!currentBid) {
    const face: DieFace = isPalafico ? 1 : 2;
    const minQty = getMinQuantityForFace(face, null, isPalafico, playerDiceCount, totalDiceOnTable);
    return minQty !== null ? { quantity: minQty, face } : null;
  }

  // Prefer keeping the same face with +1 quantity, or raising face on same quantity
  if (!isPalafico && currentBid.face >= 2 && currentBid.face < 6) {
    const nextFace = (currentBid.face + 1) as DieFace;
    const minQty = getMinQuantityForFace(
      nextFace,
      currentBid,
      isPalafico,
      playerDiceCount,
      totalDiceOnTable
    );
    if (minQty !== null) return { quantity: minQty, face: nextFace };
  }

  const sameFaceMin = getMinQuantityForFace(
    currentBid.face,
    currentBid,
    isPalafico,
    playerDiceCount,
    totalDiceOnTable
  );
  if (sameFaceMin !== null) {
    return { quantity: sameFaceMin, face: currentBid.face };
  }

  // Fallback: scan all faces for any legal bid
  for (const face of [2, 3, 4, 5, 6, 1] as DieFace[]) {
    const minQty = getMinQuantityForFace(
      face,
      currentBid,
      isPalafico,
      playerDiceCount,
      totalDiceOnTable
    );
    if (minQty !== null) return { quantity: minQty, face };
  }

  return null;
}

export function doesDieMatch(die: DieFace, targetFace: DieFace, isPalafico: boolean): boolean {
  if (die === targetFace) return true;
  if (!isPalafico && targetFace !== 1 && die === 1) return true;
  return false;
}

export function countMatchingDice(
  allDice: DieFace[][],
  targetFace: DieFace,
  isPalafico: boolean
): number {
  let count = 0;
  for (const hand of allDice) {
    for (const die of hand) {
      if (doesDieMatch(die, targetFace, isPalafico)) {
        count++;
      }
    }
  }
  return count;
}

export function canCallCalza(
  players: SeatPlayerState[],
  currentBid: Bid | null,
  isPalafico: boolean,
  turnSlot: number,
  callerSlot: number
): boolean {
  if (!currentBid || isPalafico) return false;
  if (turnSlot !== callerSlot) return false;
  const alivePlayers = players.filter((p) => !p.eliminated && p.diceCount > 0);
  if (alivePlayers.length < 3) return false;
  const caller = players[callerSlot];
  if (!caller || caller.eliminated) return false;
  return caller.diceCount < INITIAL_DICE;
}
