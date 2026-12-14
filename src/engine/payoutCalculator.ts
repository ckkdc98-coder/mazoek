import {
  InstantEventType,
  PayoutConfig,
  PayoutTransfer,
  PlayerSeat,
  RoundPayoutResult,
  ScoreResult,
  WinMethod,
} from '@/src/types/mahjong';
import { calculateDealerExtraFan } from '@/src/engine/nexusScorer';

export const DEFAULT_PAYOUT_CONFIG: PayoutConfig = {
  baseAmount: 50,
  fanAmount: 10,
};

export const PAYOUT_PRESETS: { label: string; config: PayoutConfig }[] = [
  { label: '$5底 / $1番', config: { baseAmount: 5, fanAmount: 1 } },
  { label: '$10底 / $2番', config: { baseAmount: 10, fanAmount: 2 } },
  { label: '$20底 / $4番', config: { baseAmount: 20, fanAmount: 4 } },
  { label: '$30底 / $5番', config: { baseAmount: 30, fanAmount: 5 } },
  { label: '$50底 / $10番', config: { baseAmount: 50, fanAmount: 10 } },
  { label: '$100底 / $20番', config: { baseAmount: 100, fanAmount: 20 } },
];

export const INSTANT_EVENT_META: Record<
  InstantEventType,
  {
    title: string;
    ruleText: string;
    /** Positive = actor collects from each opponent; Negative = actor pays each opponent */
    signedBasePerOpponent: number;
  }
> = {
  ankan: {
    title: '暗槓',
    ruleText: '收每門一底',
    signedBasePerOpponent: 1,
  },
  weisai: {
    title: '圍骰',
    ruleText: '收每門一底',
    signedBasePerOpponent: 1,
  },
  zhuisan: {
    title: '追三',
    ruleText: '罰每門一底',
    signedBasePerOpponent: -1,
  },
  zhuisi_terminal: {
    title: '追四（么九番字）',
    ruleText: '罰每門一底',
    signedBasePerOpponent: -1,
  },
  zhuisi_middle: {
    title: '追四（非么九番字）',
    ruleText: '罰每門兩底',
    signedBasePerOpponent: -2,
  },
};

export function fanToMoney(fan: number, config: PayoutConfig): number {
  return config.baseAmount + fan * config.fanAmount;
}

/**
 * Calculate 4-player money settlement for a winning hand in NEXUS Taiwanese Mahjong.
 */
export function calculateWinPayout(params: {
  config: PayoutConfig;
  score: ScoreResult;
  winMethod: WinMethod;
  winnerSeat: PlayerSeat;
  discarderSeat?: PlayerSeat;
  dealerSeat: PlayerSeat;
  dealerStreak: number;
}): RoundPayoutResult {
  const {
    config,
    score,
    winMethod,
    winnerSeat,
    discarderSeat,
    dealerSeat,
    dealerStreak,
  } = params;

  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const transfers: PayoutTransfer[] = [];

  if (!score.isValidWin) {
    return { config, transfers, deltas, totalWinnerGain: 0 };
  }

  const baseHandFan = score.handFan;
  const tableDealerExtra = calculateDealerExtraFan(true, dealerStreak);
  const winnerIsDealer = winnerSeat === dealerSeat;

  const allSeats: PlayerSeat[] = [0, 1, 2, 3];

  if (winMethod === 'zimo') {
    for (const seat of allSeats) {
      if (seat === winnerSeat) continue;
      const involvesDealer = winnerIsDealer || seat === dealerSeat;
      const appliedFan = involvesDealer ? baseHandFan + tableDealerExtra.fan : baseHandFan;
      const amt = fanToMoney(appliedFan, config);
      deltas[seat] -= amt;
      deltas[winnerSeat] += amt;
      transfers.push({
        fromSeat: seat,
        toSeat: winnerSeat,
        fanApplied: appliedFan,
        amount: amt,
        note: involvesDealer
          ? `底 $${config.baseAmount} + (${baseHandFan}番 + 莊${tableDealerExtra.fan}番) × $${config.fanAmount}`
          : `底 $${config.baseAmount} + ${baseHandFan}番 × $${config.fanAmount}`,
      });
    }
  } else {
    const targetPayer: PlayerSeat =
      discarderSeat !== undefined && discarderSeat !== winnerSeat
        ? discarderSeat
        : (((winnerSeat + 1) % 4) as PlayerSeat);
    const involvesDealer = winnerIsDealer || targetPayer === dealerSeat;
    const appliedFan = involvesDealer ? baseHandFan + tableDealerExtra.fan : baseHandFan;
    const amt = fanToMoney(appliedFan, config);
    deltas[targetPayer] -= amt;
    deltas[winnerSeat] += amt;
    transfers.push({
      fromSeat: targetPayer,
      toSeat: winnerSeat,
      fanApplied: appliedFan,
      amount: amt,
      note: involvesDealer
        ? `出銃（含莊${tableDealerExtra.fan}番）：底 $${config.baseAmount} + ${appliedFan}番 × $${config.fanAmount}`
        : `出銃（閒對閒）：底 $${config.baseAmount} + ${appliedFan}番 × $${config.fanAmount}`,
    });
  }

  return {
    config,
    transfers,
    deltas,
    totalWinnerGain: deltas[winnerSeat],
  };
}

/**
 * Calculate 4-player money settlement for NEXUS instant base-unit rewards/penalties
 * (暗槓 / 圍骰 / 追三 / 追四么九番字 / 追四非么九番字).
 */
export function calculateInstantEventPayout(params: {
  config: PayoutConfig;
  eventType: InstantEventType;
  actorSeat: PlayerSeat;
}): RoundPayoutResult {
  const { config, eventType, actorSeat } = params;
  const meta = INSTANT_EVENT_META[eventType];
  const perSeatAmt = Math.abs(meta.signedBasePerOpponent) * config.baseAmount;
  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const transfers: PayoutTransfer[] = [];
  const allSeats: PlayerSeat[] = [0, 1, 2, 3];

  for (const s of allSeats) {
    if (s === actorSeat) continue;
    if (meta.signedBasePerOpponent > 0) {
      // Actor collects from each opponent
      deltas[s] -= perSeatAmt;
      deltas[actorSeat] += perSeatAmt;
      transfers.push({
        fromSeat: s,
        toSeat: actorSeat,
        fanApplied: 0,
        amount: perSeatAmt,
        note: `${meta.title}（${meta.ruleText}：$${perSeatAmt}）`,
      });
    } else {
      // Actor pays penalty to each opponent
      deltas[actorSeat] -= perSeatAmt;
      deltas[s] += perSeatAmt;
      transfers.push({
        fromSeat: actorSeat,
        toSeat: s,
        fanApplied: 0,
        amount: perSeatAmt,
        note: `${meta.title}（${meta.ruleText}：$${perSeatAmt}）`,
      });
    }
  }

  return {
    config,
    transfers,
    deltas,
    totalWinnerGain: deltas[actorSeat],
  };
}
