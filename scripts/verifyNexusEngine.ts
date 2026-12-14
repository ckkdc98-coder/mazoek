import { NEXUS_FAN_TABLE } from '../src/data/nexusFanTable';
import { createDefaultHandInput, scoreNexusHand } from '../src/engine/nexusScorer';
import {
  calculateInstantEventPayout,
  calculateWinPayout,
} from '../src/engine/payoutCalculator';

function assertTrue(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function assertEqual<T>(actual: T, expected: T, msg: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Assertion failed (${msg}): expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
}

console.log(`Checking NEXUS_FAN_TABLE total count: ${NEXUS_FAN_TABLE.length}`);
assertEqual(NEXUS_FAN_TABLE.length, 161, 'Expected all 161 entries from NEXUS PDF');

let testedExamples = 0;
const failures: string[] = [];

for (const entry of NEXUS_FAN_TABLE) {
  if (!entry.example) continue;
  testedExamples++;
  const ex = entry.example;
  const input = {
    ...createDefaultHandInput(),
    concealedTiles: [...ex.concealedTiles],
    melds: ex.melds ? ex.melds.map((m) => ({ ...m, tiles: [...m.tiles] })) : [],
    winningTile: ex.winningTile,
    flowers: ex.flowers ? [...ex.flowers] : [],
    winMethod: ex.winMethod ?? 'zimo',
    seatWind: ex.seatWind ?? 1,
    roundWind: ex.roundWind ?? 1,
    dingType: ex.dingType ?? 'none',
  };

  const res = scoreNexusHand(input);
  if (!res.isValidWin) {
    failures.push(`[${entry.id} ${entry.name}] INVALID WIN: ${res.validationMessage}`);
  }
}

if (failures.length > 0) {
  throw new Error('Example validation failures:\n' + failures.join('\n'));
}

console.log(`✅ All ${testedExamples} encyclopedia 17-tile mahjong examples are valid winning hands!`);

// 1. 門叮 + 自摸複合 = 15 + 5 = 20 (plus 大鴨 15 + 正花 2 + 無字 2)
const menDingMo = scoreNexusHand({
  ...createDefaultHandInput(),
  concealedTiles: [
    'm1', 'm2', 'm3',
    'm6', 'm7', 'm8',
    'm7', 'm8', 'm9',
    'p2', 'p3', 'p4',
    's5', 's6',
    'p9', 'p9',
  ],
  winningTile: 's7',
  flowers: ['f1'],
  winMethod: 'zimo',
  dingType: 'ding',
});
assertTrue(menDingMo.isValidWin, 'menDingMo valid win');
assertTrue(
  menDingMo.items.some((i) => i.id === 'men_ding' && i.fan === 15),
  'men_ding 15'
);
assertTrue(
  menDingMo.items.some((i) => i.id === 'men_mo_combo' && i.fan === 5),
  'men_mo_combo 5'
);
assertTrue(
  menDingMo.items.some((i) => i.id === 'da_ya' && i.fan === 15),
  'da_ya 15'
);

// 2. Payout verification: 閒家(seat 1) 自摸, 莊家(seat 0) 連2莊 (拉莊 1+2*2 = 5番), $50底 / $10番, handFan = 20
const payoutTest = calculateWinPayout({
  config: { baseAmount: 50, fanAmount: 10 },
  score: { ...menDingMo, handFan: 20, dealerFan: 0, totalFanWithDealer: 20 },
  winMethod: 'zimo',
  winnerSeat: 1,
  dealerSeat: 0,
  dealerStreak: 2,
});
assertEqual(payoutTest.deltas, [-300, 800, -250, -250], '4-player zimo dealer-streak deltas');

// 3. Instant penalty verification: 追四 (非么九番字) 罰每門兩底 ($50 * 2 = $100 per opponent, -$300 total)
const zhuisiMiddle = calculateInstantEventPayout({
  config: { baseAmount: 50, fanAmount: 10 },
  eventType: 'zhuisi_middle',
  actorSeat: 3,
});
assertEqual(zhuisiMiddle.deltas, [100, 100, 100, -300], 'zhuisi_middle 2-base penalty');

console.log('✅ All NEXUS scoring, dealer streak payout, and instant base-penalty assertions passed!');
