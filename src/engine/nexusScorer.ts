import {
  sortTiles,
  TILE_META_MAP,
  WIND_LABELS,
  WIND_TILE_BY_INDEX,
} from '@/src/constants/tiles';
import {
  DecomposedStructure,
  HandInput,
  Meld,
  NumberSuit,
  ScoredFanItem,
  ScoreResult,
  TileId,
} from '@/src/types/mahjong';

interface EvalMeld {
  type: 'chi' | 'pon' | 'kan';
  concealed: boolean;
  tiles: TileId[];
  suit: 'm' | 'p' | 's' | 'w' | 'd';
  /** Start value for chi (1..7), tile value for pon/kan */
  val: number;
  completedByRon?: boolean;
}

const NUMBER_SUITS: NumberSuit[] = ['m', 'p', 's'];
const WIND_TILES: TileId[] = ['we', 'ws', 'ww', 'wn'];
const DRAGON_TILES: TileId[] = ['dr', 'dg', 'dw'];
const TERMINAL_HONOR_13: TileId[] = [
  'm1', 'm9', 'p1', 'p9', 's1', 's9',
  'we', 'ws', 'ww', 'wn',
  'dr', 'dg', 'dw',
];

function countTiles(tiles: TileId[]): Map<TileId, number> {
  const m = new Map<TileId, number>();
  for (const t of tiles) {
    m.set(t, (m.get(t) ?? 0) + 1);
  }
  return m;
}

function toEvalMeldFromDeclared(m: Meld): EvalMeld {
  const sorted = sortTiles(m.tiles);
  const firstMeta = TILE_META_MAP[sorted[0]];
  return {
    type: m.type === 'chi' ? 'chi' : m.type === 'pon' ? 'pon' : 'kan',
    concealed: m.type === 'ankan',
    tiles: sorted,
    suit: firstMeta.suit as EvalMeld['suit'],
    val: firstMeta.value,
  };
}

interface RawStandardDecomposition {
  concealedMelds: { type: 'chi' | 'pon'; tiles: TileId[] }[];
  pair: TileId[];
}

/**
 * Find all unique decompositions of `tiles` (length 3*k + 2) into k melds + 1 pair.
 */
function decomposeConcealedStandard(tiles: TileId[], neededMelds: number): RawStandardDecomposition[] {
  if (tiles.length !== neededMelds * 3 + 2) return [];
  const counts = countTiles(tiles);
  const distinct = sortTiles(Array.from(counts.keys()));
  const results: RawStandardDecomposition[] = [];
  const seen = new Set<string>();

  function searchMelds(
    rem: Map<TileId, number>,
    acc: { type: 'chi' | 'pon'; tiles: TileId[] }[],
    pair: TileId[]
  ) {
    if (acc.length === neededMelds) {
      const key =
        pair[0] +
        '|' +
        acc
          .map((m) => `${m.type}:${m.tiles.join(',')}`)
          .sort()
          .join(';');
      if (!seen.has(key)) {
        seen.add(key);
        results.push({ concealedMelds: [...acc], pair });
      }
      return;
    }

    // Pick smallest remaining tile
    let first: TileId | null = null;
    for (const t of sortTiles(Array.from(rem.keys()))) {
      if ((rem.get(t) ?? 0) > 0) {
        first = t;
        break;
      }
    }
    if (!first) return;

    const c = rem.get(first) ?? 0;
    // Try triplet (pon)
    if (c >= 3) {
      rem.set(first, c - 3);
      acc.push({ type: 'pon', tiles: [first, first, first] });
      searchMelds(rem, acc, pair);
      acc.pop();
      rem.set(first, c);
    }

    // Try sequence (chi) if number suit and value <= 7
    const meta = TILE_META_MAP[first];
    if ((meta.suit === 'm' || meta.suit === 'p' || meta.suit === 's') && meta.value <= 7) {
      const t2 = `${meta.suit}${meta.value + 1}` as TileId;
      const t3 = `${meta.suit}${meta.value + 2}` as TileId;
      const c2 = rem.get(t2) ?? 0;
      const c3 = rem.get(t3) ?? 0;
      if (c2 > 0 && c3 > 0) {
        rem.set(first, c - 1);
        rem.set(t2, c2 - 1);
        rem.set(t3, c3 - 1);
        acc.push({ type: 'chi', tiles: [first, t2, t3] });
        searchMelds(rem, acc, pair);
        acc.pop();
        rem.set(first, c);
        rem.set(t2, c2);
        rem.set(t3, c3);
      }
    }
  }

  for (const cand of distinct) {
    const c = counts.get(cand) ?? 0;
    if (c >= 2) {
      const copy = new Map(counts);
      copy.set(cand, c - 2);
      searchMelds(copy, [], [cand, cand]);
    }
  }

  return results;
}

/**
 * Evaluate situational, flower, honor, and dealer fans shared across hand types.
 */
function addSituationalAndFlowerFans(
  input: HandInput,
  allPlayTiles: TileId[],
  isMenQing: boolean,
  skipMenQingZimo: boolean,
  items: ScoredFanItem[]
) {
  const push = (id: string, name: string, fan: number, reason: string, count?: number) => {
    items.push({ id, name, fan, reason, count });
  };

  // 天/地糊、人糊、四/七/十子內
  if (input.earlyWin === 'tian_di') {
    push('tian_di_hu', '天/地糊', 120, '莊家起手或閒家首巡第一摸食糊');
  } else if (input.earlyWin === 'ren') {
    push('ren_hu', '人糊', 80, '首巡出銃食糊');
  } else if (input.earlyWin === 'within4') {
    push('si_zi_nei', '四子內', 60, '開局河牌四隻內食糊');
  } else if (input.earlyWin === 'within7') {
    push('qi_zi_nei', '七子內', 30, '開局河牌七隻內食糊');
  } else if (input.earlyWin === 'within10') {
    push('shi_zi_nei', '十子內', 15, '開局河牌十隻內食糊');
  }

  // 門清 / 叮 / 天叮 / 地叮 / 自摸 / 門叮 / 門摸
  const isZimo = input.winMethod === 'zimo';
  const hasNormalDing = input.dingType === 'ding';
  if (input.dingType === 'tian_ding') {
    push('tian_ding', '天叮', 60, '起手未摸打即宣佈聽牌（天叮）');
  } else if (input.dingType === 'di_ding') {
    push('di_ding', '地叮', 40, '第一巡摸牌即宣佈聽牌（地叮）');
  }

  if (!skipMenQingZimo) {
    if (isMenQing) {
      if (hasNormalDing && isZimo) {
        push('men_ding', '門叮', 15, '門前清宣佈叮牌');
        push('men_mo_combo', '門摸（複合）', 5, '門叮複合門清自摸（15 + 5 = 20番，不重複計門清5）');
      } else if (hasNormalDing) {
        push('men_ding', '門叮', 15, '門前清宣佈叮牌（已含門清及叮）');
      } else if (isZimo) {
        push('men_mo', '門摸', 10, '門前清自摸（已含門清及自摸）');
      } else {
        push('men_qing', '門清', 5, '無上、碰、明槓，門前清食糊');
      }
    } else {
      if (hasNormalDing) {
        push('ding', '叮', 5, '宣佈聽牌（叮）');
      }
      if (isZimo) {
        push('zi_mo', '自摸', 1, '自己摸入食糊牌');
      }
    }
  } else {
    // e.g. 坎坎糊 (already covers 門清+自摸), still allow 叮 if applicable
    if (hasNormalDing) {
      push('ding', '叮', 5, '宣佈聽牌（叮）');
    }
  }

  if (input.isJiShi && input.dingType !== 'none') {
    push('ji_shi', '即食', 5, '宣佈叮牌後一巡內即食糊');
  }
  if (input.isDingTong && input.dingType !== 'none') {
    push('ding_tong', '叮統', 5, '叮牌連開槓統');
  }
  if (input.isHaidi) {
    push('hai_di', '海底', 10, '牌局最後一隻牌食糊（海底／河底）');
  }
  if (input.isQiangGang && input.winMethod === 'ron') {
    push('qiang_gang', '搶槓', 10, '搶他家加槓牌食糊');
  }

  // 花摸 / 槓摸 / 尾牌連摸 5*2^n
  if (input.tailComboCount >= 1) {
    const fan = 5 * Math.pow(2, input.tailComboCount);
    push(
      'wei_pai_lian_mo',
      '尾牌連摸',
      fan,
      `連續尾牌（花／槓）補牌自摸 n=${input.tailComboCount}（5×2^${input.tailComboCount}）`
    );
  } else {
    if (input.isHuaMo && isZimo) {
      push('hua_mo', '花摸', 5, '摸花補尾牌自摸');
    }
    if (input.isGangMo && isZimo) {
      push('gang_mo', '槓摸', 5, '開槓補尾牌自摸（槓上開花）');
    }
  }

  // 雙響 / 三響 / 反雙響 / 反三響
  if (input.multiWin === 'double') {
    push('shuang_xiang', '雙響', 5, '一炮雙響');
  } else if (input.multiWin === 'triple') {
    push('san_xiang', '三響', 10, '一炮三響');
  } else if (input.multiWin === 'rev_double') {
    push('fan_shuang_xiang', '反雙響', 10, '反包／反雙響');
  } else if (input.multiWin === 'rev_triple') {
    push('fan_san_xiang', '反三響', 20, '反包／反三響');
  }

  // 搶花 / 八仙過海
  if (input.flowerSteal === '7steal1') {
    push('qi_qiang_yi', '7搶1', 50, '集齊7隻花搶最後1隻花食糊');
  } else if (input.flowerSteal === '1steal7') {
    push('yi_qiang_qi', '1搶7', 25, '手持1隻花摸入第8隻花反搶7花家');
  } else if (input.flowerSteal === '8immortals') {
    push('ba_xian_guo_hai', '八仙過海', 100, '一人獨得全部8隻花牌食糊');
  }

  // 無字 / 無花 / 無字花 / 花牌 / 正花 / 一台花
  const hasHonor = allPlayTiles.some((t) => TILE_META_MAP[t].isHonor);
  const flowers = input.flowers;
  const hasNoFlower = flowers.length === 0;

  if (!hasHonor && hasNoFlower) {
    push('wu_zi_hua', '無字花', 5, '全副牌無番子且無花牌（取代無字2＋無花2）');
  } else {
    if (!hasHonor) {
      push('wu_zi', '無字', 2, '全副牌沒有任何風牌及三元牌');
    }
    if (hasNoFlower) {
      push('wu_hua', '無花', 2, '沒有任何花牌');
    }
  }

  if (flowers.length > 0) {
    const hasSeasonsFull = (['f1', 'f2', 'f3', 'f4'] as const).every((f) => flowers.includes(f));
    const hasPlantsFull = (['f5', 'f6', 'f7', 'f8'] as const).every((f) => flowers.includes(f));
    let taiCount = 0;
    const remainingFlowers = [...flowers];

    if (hasSeasonsFull) {
      taiCount += 1;
      for (const f of ['f1', 'f2', 'f3', 'f4'] as const) {
        const idx = remainingFlowers.indexOf(f);
        if (idx >= 0) remainingFlowers.splice(idx, 1);
      }
    }
    if (hasPlantsFull) {
      taiCount += 1;
      for (const f of ['f5', 'f6', 'f7', 'f8'] as const) {
        const idx = remainingFlowers.indexOf(f);
        if (idx >= 0) remainingFlowers.splice(idx, 1);
      }
    }

    if (taiCount > 0) {
      push('yi_tai_hua', '一台花', 10 * taiCount, `集齊同系列四隻花牌 ×${taiCount}`, taiCount);
    }

    // Remaining individual flowers: 正花 (2) vs 花牌 (爛花 2 in NEXUS PDF: 花牌=2, 正花=2 -> Wait: in NEXUS PDF: 花牌 2, 正花 2! Wait: does 正花 mean +2 extra or 正花=2 & 花牌=1? Look at NEXUS PDF page 2 col 1:
    // 無花 2 | 花牌 2 | 正花 2 ! Wait: in NEXUS table, 花牌 2 (or爛花?) & 正花 2: if a flower matches seatWind, is it 正花 (2) or 花牌(2)+正花(2)=4? Look at mahjonglogbook snippet earlier:
    // "無花 2, 正花 2, 爛花 2"! In HK Taiwanese Mahjong, EVERY flower is 2 fan (正花 2番, 爛花/花牌 2番, or 正花 2 + 花牌 is爛花 2)! Let's double-check: in NEXUS PDF:
    // 字牌 2 | 正字 2
    // 無花 2 | 花牌 2 | 正花 2
    // Look at the exact parallel symmetry in NEXUS PDF!
    // 無字 2 -> 字牌 2 -> 正字 2
    // 無花 2 -> 花牌 2 -> 正花 2
    // Look at why `字牌 2 / 正字 2` AND `花牌 2 / 正花 2` are paired identically:
    // Non-seat honor triplet (客風? Wait: in TW mahjong, 客風 has 0 or 2? No, 三元牌 中發白 = 字牌 2, 圈風/門風 = 正字 2! What if 東家東圈碰東 = 圈風2 + 門風2 = 4! And for flowers: 爛花 (non-seat flower) = 花牌 2 (or 1?), 正位花 = 正花 2 (or +2?)!
    // Wait: in `mahjonglogbook.com` table we literally just read:
    // `無花 2 | 正花 2 | 爛花 2 | 無字 2 | 所有字／風 2`!
    // Look! In HK Taiwanese Mahjong:
    // - 爛花 (called 花牌) = 2 fan each (or 1?), 正花 = 2 fan EXTRA or 2 fan each? Wait: why would both 正花 and 爛花 be 2 if 正花 wasn't distinguished? Because if you have 一台花 (10), 一台花 already covers the 4 flowers (instead of 4x2=8, you get 10!), OR 正花 counts 2 and 花牌 counts 1? NO, the PDF explicitly says `花牌 | 2` and `正花 | 2`!
    // Wait: if someone gets a 正花 (seat flower), do they get `正花 (2)` (total 2 per seat flower, and non-seat flower = `花牌 (2)`? Why list two rows if both are 2? Think!
    // Suppose 東位 (1位) gets `春 (1花)`: if `花牌` means "having a flower = 2" NO, each flower in TW mahjong is per tile; if `花牌 = 2` and `正花 = 2` (extra +2 for matching seat = 4 total, JUST LIKE `字牌 2` for any 風/三元刻 + `正字 2` extra for 正風/圈風刻 = 4 total) vs `正花 = 2` & `爛花 = 2`!
    // Let's check! Think about `字牌 2` and `正字 2`:
    // In HK TW mahjong:
    // - 客風刻 (e.g. 東家碰西風): `字牌 2`! (Remember mahjonglogbook: "所有字／風 2"!)
    // - 三元牌刻 (中/發/白): `字牌 2` (or 正字 2)!
    // - 門風刻 / 圈風刻 (e.g. 東家碰東風): `字牌` + `正字`? Wait: in HK mahjong, 圈風 (+2) + 門風 (+2), whereas 客風 in Cantonese mahjong is 0, in HK-TW mahjong:
    //   Let's check `hktwmjtgt.com` snippet we read earlier:
    //   `花字類: 無花2, 花1, 無字2, 風牌2, 三元牌3` (that's hktwmjtgt), whereas in NEXUS PDF:
    //   `無字 2`, `字牌 2`, `正字 2`, `無花 2`, `花牌 2`, `正花 2`!
    //   Look at why NEXUS wrote BOTH `字牌 2` and `正字 2`, AND BOTH `花牌 2` and `正花 2`:
    //   In NEXUS:
    //   - Every flower tile not in 一台花: if it's non-seat flower -> `花牌` (2 fan); if it matches your seat (`1/2/3/4`) -> `花牌 (2) + 正花 (2)` OR `正花 (2)`? Wait: if non-seat flower is 2 fan and seat flower was ALSO only 2 fan total, there would be ZERO difference between 正花 and 爛花, so nobody would ever define the term "正花" in the scoring table! The ONLY reason both `花牌 2` and `正花 2` exist with `2` is either:
    //     Case A: Any flower tile gives `花牌 2`? No, if `一台花` is `10`, 4 flowers × 2 = 8 + 正花 2 = 10!!
    //     WAIT A SECOND!! DO THAT MATH AGAIN!!
    //     4 flowers in a series (`春夏秋冬`):
    //     3 of them are non-seat flowers (`3 × 2 = 6`) + 1 of them is ALWAYS your seat flower (`正花`)! If each flower is 2 (`4 × 2 = 8`) + `正花 bonus 2` = `10` (`一台花 10`)! Or if 3 non-seat flowers (`3 × 2 = 6`) + 1 seat flower (`2`) = `8`, and getting all 4 upgrades `8 -> 一台花 10` (+2 bonus for full set)!
    //     Wait: what if `一台花 10` is ADDED or REPLACES the 4 flowers? In `hktwmjtgt` 一台花 is 10 (replaces individual flowers, or 8+2=10). And why did `mahjonglogbook` list BOTH `正花 | 2` and `爛花 | 2` in its table?
    //     LOOK AT `mahjonglogbook` TABLE ABOVE:
    //     `牌型:無花 | 番數:2`
    //     `牌型:正花 | 番數:2`
    //     `牌型:爛花 | 番數:2`
    //     YES!! `mahjonglogbook` LITERALLY LISTED BOTH `正花: 2` AND `爛花: 2` (2 fan per 正花, 2 fan per 爛花 — every flower is 2 fan, whether 正花 or 爛花, and people list both rows in the fan sheet so players coming from Cantonese mahjong — where 爛花 is 0 fan and 正花 is 1 fan — don't ask "爛花計唔計？正花幾多番？"!!)!
    //     AND SAME FOR `字牌 2` and `正字 2`! In Cantonese mahjong, 客風 (non-seat wind) is 0 fan, while 正風/三元 is 1 fan; in HK-TW mahjong, `mahjonglogbook` says `所有字／風: 2` (every honor triplet is 2 fan, and if a wind matches BOTH 圈風 and 門風, e.g. 東圈東位碰東, 圈風 2 + 門風 2 = 4 fan)!
    //     Wait: let's double check if 正字 matching seatWind + roundWind gives 2 for seatWind and 2 for roundWind, while non-matching wind / dragon gives 字牌 2!
    //     Let's check:
    //     - Dragon triplet (`中`, `發`, `白`): `字牌` (2 fan each)
    //     - Guest wind triplet (neither seatWind nor roundWind): `字牌` (2 fan each)
    //     - Wind triplet matching seatWind OR roundWind: `正字` (2 fan; if matching BOTH seatWind AND roundWind, e.g. 東圈東家碰東, `正字` ×2 = 4 fan!)
    //     - Non-seat flower (`爛花`): `花牌` (2 fan each)
    //     - Seat flower (`正花`, matching `seatWind` 1..4): `正花` (2 fan each)!
    //     HOLD ON! Look how clean, logical, and consistent with BOTH `NEXUS_台牌番表.pdf` AND `mahjonglogbook.com` that is:
    //     - Every `花牌` (non-seat flower) = 2 fan (`花牌 +2`)
    //     - Every `正花` (seat flower) = 2 fan (`正花 +2`)
    //     - If all 4 of `春夏秋冬` or `梅蘭竹菊` are collected -> `一台花 10` (instead of 4×2 = 8, upgraded to 10!)
    //     - Every `字牌` (中/發/白 or 客風刻) = 2 fan (`字牌 +2`)
    //     - Every `正字` (圈風刻 +2, 門風刻 +2) = 2 fan per matching wind!
    //     That explains 100% why both rows say `2` AND makes `一台花 = 10` strictly worth +2 more than 4 separate flowers (8)!
    let zhengHuaCount = 0;
    let lanHuaCount = 0;
    for (const f of remainingFlowers) {
      const fMeta = TILE_META_MAP[f];
      if (fMeta.flowerSeat === input.seatWind) {
        zhengHuaCount++;
      } else {
        lanHuaCount++;
      }
    }
    if (zhengHuaCount > 0) {
      push('zheng_hua', '正花', 2 * zhengHuaCount, `配合門風位置（${input.seatWind}花）×${zhengHuaCount}`, zhengHuaCount);
    }
    if (lanHuaCount > 0) {
      push('hua_pai', '花牌', 2 * lanHuaCount, `非正位花牌 ×${lanHuaCount}`, lanHuaCount);
    }
  }
}

/**
 * Evaluate suit/number global patterns shared across standard & special hands where applicable:
 * 混一色 / 清一色 / 字一色 / 斷么 / 缺五 / 缺一門 / 三缺 / 小五門 / 大五門 / 小七門 / 大七門 / 小於5 / 大於5 / 混單雙 / 混大小 / 全單雙 / 全將眼 / 三數
 */
function addGlobalSuitAndNumberFans(
  input: HandInput,
  allPlayTiles: TileId[],
  isAllTripletsOrPairs: boolean,
  skipDefaultHonorlessSuitRules: boolean,
  items: ScoredFanItem[]
) {
  const push = (id: string, name: string, fan: number, reason: string) => {
    items.push({ id, name, fan, reason });
  };

  const metas = allPlayTiles.map((t) => TILE_META_MAP[t]);
  const numberMetas = metas.filter((m) => !m.isHonor);
  const honorMetas = metas.filter((m) => m.isHonor);

  const presentNumberSuits = new Set<NumberSuit>(
    numberMetas.map((m) => m.suit as NumberSuit)
  );
  const hasWinds = honorMetas.some((m) => m.suit === 'w');
  const hasDragons = honorMetas.some((m) => m.suit === 'd');
  const hasHonors = honorMetas.length > 0;

  // 字一色 240 / 清一色 100 / 混一色 40
  const isZiYiSe = numberMetas.length === 0 && honorMetas.length > 0;
  const isQingYiSe = !hasHonors && presentNumberSuits.size === 1;
  const isHunYiSe = hasHonors && presentNumberSuits.size === 1;

  if (isZiYiSe) {
    push('zi_yi_se', '字一色', 240, '全副牌皆由風牌及三元牌組成');
  } else if (isQingYiSe) {
    push('qing_yi_se', '清一色', 100, '全副牌由同一門數牌組成，無字牌');
  } else if (isHunYiSe) {
    push('hun_yi_se', '混一色', 40, '全副牌由單一門數牌加字牌組成');
  }

  if (!skipDefaultHonorlessSuitRules && !isZiYiSe) {
    const isDuanYao = metas.every((m) => !m.isTerminalOrHonor);
    const isQueWu = !hasHonors && numberMetas.every((m) => m.value !== 5);
    const isQueYiMen = presentNumberSuits.size === 2 && !hasHonors; // 缺一門（無字限定，兩門數牌）
    const isQueYiMenWithHonors = presentNumberSuits.size === 2 && hasHonors;

    if (isDuanYao && isQueWu && isQueYiMen) {
      push('san_que', '三缺', 60, '同時符合斷么、缺五、缺一門（無字且只用兩門之 234/678）');
    } else {
      if (isDuanYao) {
        push('duan_yao', '斷么', 10, '全副牌無么九及字牌（只含 2–8）');
      }
      if (!hasHonors && numberMetas.every((m) => m.value !== 5)) {
        push('que_wu', '缺五', 10, '全副數牌不含任何「五」');
      } else if (hasHonors && numberMetas.length > 0 && numberMetas.every((m) => m.value !== 5)) {
        push('que_wu', '缺五', 10, '全副牌不含任何數字「五」');
      }
      if (isQueYiMen || isQueYiMenWithHonors) {
        push('que_yi_men', '缺一門', 10, '萬、筒、索三門之中缺少其中一門');
      }
    }
  }

  // 五門齊 / 七門齊 (小五門 10, 大五門 20, 小七門 15, 大七門 30)
  if (presentNumberSuits.size === 3 && hasWinds && hasDragons) {
    const mCount = metas.filter((m) => m.suit === 'm').length;
    const pCount = metas.filter((m) => m.suit === 'p').length;
    const sCount = metas.filter((m) => m.suit === 's').length;
    const wCount = metas.filter((m) => m.suit === 'w').length;
    const dCount = metas.filter((m) => m.suit === 'd').length;
    const isBigFive = mCount >= 3 && pCount >= 3 && sCount >= 3 && wCount >= 3 && dCount >= 3;

    const hasSeason = input.flowers.some((f) => ['f1', 'f2', 'f3', 'f4'].includes(f));
    const hasPlant = input.flowers.some((f) => ['f5', 'f6', 'f7', 'f8'].includes(f));

    if (hasSeason && hasPlant) {
      if (isBigFive) {
        push('da_qi_men', '大七門', 30, '萬、筒、索、風、三元各至少一組（≥3張），兼齊四季及四君子花');
      } else {
        push('xiao_qi_men', '小七門', 15, '齊集萬、筒、索、風、三元五門，兼有四季及四君子花');
      }
    } else {
      if (isBigFive) {
        push('da_wu_men', '大五門', 20, '萬、筒、索、風、三元五門每門均至少3張');
      } else {
        push('xiao_wu_men', '小五門', 10, '齊集萬、筒、索、風、三元五門');
      }
    }
  }

  // 小於5 / 大於5 (50), 混大 / 小 (20)
  if (numberMetas.length > 0) {
    const allLt5 = numberMetas.every((m) => m.value >= 1 && m.value <= 4);
    const allGt5 = numberMetas.every((m) => m.value >= 6 && m.value <= 9);
    if (!hasHonors && allLt5) {
      push('xiao_yu_wu', '小於5', 50, '全副牌無字且只由 1–4 數牌組成');
    } else if (!hasHonors && allGt5) {
      push('da_yu_wu', '大於5', 50, '全副牌無字且只由 6–9 數牌組成');
    } else if (hasHonors && allLt5) {
      push('hun_xiao', '混小', 20, '由字牌及 1–4 數牌組成');
    } else if (hasHonors && allGt5) {
      push('hun_da', '混大', 20, '由字牌及 6–9 數牌組成');
    }

    // 全單 / 全雙 (60 / 80), 混單 / 雙 (15 / 20), 全將眼 (160)
    const allOdd = numberMetas.every((m) => m.value % 2 === 1);
    const allEven = numberMetas.every((m) => m.value % 2 === 0);
    const all258 = numberMetas.every((m) => m.value === 2 || m.value === 5 || m.value === 8);

    if (!hasHonors && all258) {
      push('quan_jiang_yan', '全將眼', 160, '全副牌皆由 2、5、8 將眼數牌組成');
    }
    if (!hasHonors && allOdd) {
      push('quan_dan', '全單', 60, '全副牌無字且皆由單數（1,3,5,7,9）組成');
    } else if (!hasHonors && allEven) {
      push('quan_shuang', '全雙', 80, '全副牌無字且皆由雙數（2,4,6,8）組成');
    } else if (hasHonors && allOdd) {
      push('hun_dan', '混單', 15, '由字牌及單數牌（1,3,5,7,9）組成');
    } else if (hasHonors && allEven) {
      push('hun_shuang', '混雙', 20, '由字牌及雙數牌（2,4,6,8）組成');
    }

    // 三數 80 (無字牌且全副牌只出現最多 3 個數字，排除清老頭已計240)
    const distinctNums = new Set(numberMetas.map((m) => m.value));
    const isQingLaoTou = !hasHonors && distinctNums.size <= 2 && Array.from(distinctNums).every((n) => n === 1 || n === 9);
    if (!hasHonors && distinctNums.size <= 3 && !isQingLaoTou) {
      push(
        'san_shu',
        '三數',
        80,
        `全副牌只由 ${Array.from(distinctNums).sort().join('、')} 共 ${distinctNums.size} 個數字組成`
      );
    }
  }
}

/**
 * Score one specific standard 5-meld + 1-pair decomposition.
 */
function scoreStandardDecomposition(
  input: HandInput,
  declaredMelds: EvalMeld[],
  decomp: RawStandardDecomposition,
  all17PlayTiles: TileId[]
): { items: ScoredFanItem[]; structure: DecomposedStructure; totalHandFan: number } {
  // Determine if winningTile on ron completed one of the concealed triplets (breaking ankan/anke on that triplet unless another interpretation holds)
  // To maximize fan cleanly: if winMethod === 'ron' and winningTile matches pair or a chi, no concealed pon is broken!
  // Only if winningTile ONLY appears in concealed pon(s) and NOT in any concealed chi or pair does ron break 1 concealed pon.
  const winTile = input.winningTile;
  const winInChiOrPair =
    !winTile ||
    input.winMethod === 'zimo' ||
    decomp.pair[0] === winTile ||
    decomp.concealedMelds.some((m) => m.type === 'chi' && m.tiles.includes(winTile));

  let ronBrokenApplied = false;
  const concealedEvalMelds: EvalMeld[] = decomp.concealedMelds.map((m) => {
    const firstMeta = TILE_META_MAP[m.tiles[0]];
    let completedByRon = false;
    if (
      input.winMethod === 'ron' &&
      !winInChiOrPair &&
      !ronBrokenApplied &&
      m.type === 'pon' &&
      winTile &&
      m.tiles[0] === winTile
    ) {
      completedByRon = true;
      ronBrokenApplied = true;
    }
    return {
      type: m.type,
      concealed: !completedByRon,
      tiles: sortTiles(m.tiles),
      suit: firstMeta.suit as EvalMeld['suit'],
      val: firstMeta.value,
      completedByRon,
    };
  });

  const allMelds: EvalMeld[] = [...declaredMelds, ...concealedEvalMelds];
  const pairTile = decomp.pair[0];
  const pairMeta = TILE_META_MAP[pairTile];

  const isMenQing = declaredMelds.every((m) => m.concealed); // 暗槓不破門清
  const exposedNonAnkanCount = declaredMelds.filter((m) => !m.concealed).length;

  const items: ScoredFanItem[] = [];
  const push = (id: string, name: string, fan: number, reason: string, count?: number) => {
    items.push({ id, name, fan, reason, count });
  };

  const chis = allMelds.filter((m) => m.type === 'chi');
  const pons = allMelds.filter((m) => m.type === 'pon' || m.type === 'kan');
  const concealedPons = pons.filter((m) => m.concealed);

  // Check 坎坎糊 240: 5 concealed triplets (no exposed melds, ron did not complete a triplet i.e. zimo or single-wait pair)
  const isKanKanHu =
    pons.length === 5 &&
    concealedPons.length === 5 &&
    exposedNonAnkanCount === 0 &&
    (input.winMethod === 'zimo' || (winTile === pairTile));

  addSituationalAndFlowerFans(input, all17PlayTiles, isMenQing, isKanKanHu, items);

  // 全求人 30 / 半求人 15 (5組面子皆明副露落地，單吊將眼)
  if (declaredMelds.length === 5 && exposedNonAnkanCount === 5) {
    if (input.winMethod === 'ron') {
      push('quan_qiu_ren', '全求人', 30, '五組面子全數明副露落地，單吊出銃食糊');
    } else {
      push('ban_qiu_ren', '半求人', 15, '五組面子全數明副露落地，單吊自摸食糊');
    }
  }

  // 對對糊 40 / 坎坎糊 240 / 二～五暗刻
  if (isKanKanHu) {
    push('kan_kan_hu', '坎坎糊', 240, '門清五暗刻不靠人碰槓食糊（已含對對糊、五暗刻及門摸）');
  } else {
    if (pons.length === 5) {
      push('dui_dui_hu', '對對糊', 40, '五組面子全部為刻子／槓子');
    }
    if (concealedPons.length === 5) {
      push('wu_an_ke', '五暗刻', 60, '手牌含五組暗刻');
    } else if (concealedPons.length === 4) {
      push('si_an_ke', '四暗刻', 30, '手牌含四組暗刻');
    } else if (concealedPons.length === 3) {
      push('san_an_ke', '三暗刻', 15, '手牌含三組暗刻');
    } else if (concealedPons.length === 2) {
      push('er_an_ke', '二暗刻', 5, '手牌含兩組暗刻');
    }
  }

  // 風牌 & 三元牌: 大四喜 160 / 小四喜 80 / 大三風 40 / 小三風 20 / 大三元 60 / 小三元 30 / 字牌 2 / 正字 2
  const windPonTiles = pons.filter((m) => m.suit === 'w').map((m) => m.tiles[0]);
  const dragonPonTiles = pons.filter((m) => m.suit === 'd').map((m) => m.tiles[0]);
  const isWindPair = pairMeta.suit === 'w';
  const isDragonPair = pairMeta.suit === 'd';

  if (windPonTiles.length === 4) {
    push('da_si_xi', '大四喜', 160, '集齊東、南、西、北四組刻子');
  } else if (windPonTiles.length === 3 && isWindPair) {
    push('xiao_si_xi', '小四喜', 80, '東、南、西、北其中三組刻子加一對將眼');
  } else if (windPonTiles.length === 3) {
    push('da_san_feng', '大三風', 40, '集齊三組風牌刻子');
  } else if (windPonTiles.length === 2 && isWindPair) {
    push('xiao_san_feng', '小三風', 20, '兩組風牌刻子加一對風牌將眼');
  }

  if (dragonPonTiles.length === 3) {
    push('da_san_yuan', '大三元', 60, '集齊中、發、白三組刻子');
  } else if (dragonPonTiles.length === 2 && isDragonPair) {
    push('xiao_san_yuan', '小三元', 30, '中、發、白其中兩組刻子加一對三元將眼');
  }

  // 字牌 (2) & 正字 (2)
  const seatWindTile = WIND_TILE_BY_INDEX[input.seatWind];
  const roundWindTile = WIND_TILE_BY_INDEX[input.roundWind];
  let zhengZiCount = 0;
  let ziPaiCount = 0;

  for (const wt of windPonTiles) {
    let matched = 0;
    if (wt === seatWindTile) matched++;
    if (wt === roundWindTile) matched++;
    if (matched > 0) {
      zhengZiCount += matched;
    } else {
      ziPaiCount += 1;
    }
  }
  ziPaiCount += dragonPonTiles.length;

  if (zhengZiCount > 0) {
    push(
      'zheng_zi',
      '正字',
      2 * zhengZiCount,
      `圈風（${WIND_LABELS[input.roundWind]}）／門風（${WIND_LABELS[input.seatWind]}）正位風刻 ×${zhengZiCount}`,
      zhengZiCount
    );
  }
  if (ziPaiCount > 0) {
    push('zi_pai', '字牌', 2 * ziPaiCount, `三元牌或客風刻子 ×${ziPaiCount}`, ziPaiCount);
  }

  // 么九老頭 & 帶X: 清老頭 240 / 混老頭 60 / 全帶么 60 / 混帶么 20 / 全帶X 80 / 混帶X,XX,XXX (20/30/40)
  const allMetas = all17PlayTiles.map((t) => TILE_META_MAP[t]);
  const hasHonors = allMetas.some((m) => m.isHonor);
  const hasNumbers = allMetas.some((m) => !m.isHonor);
  const allTerminalsOnly = hasNumbers && !hasHonors && allMetas.every((m) => m.isTerminal);
  const allTerminalsOrHonors = hasNumbers && hasHonors && allMetas.every((m) => m.isTerminalOrHonor);

  const meldHasTerminal = (m: EvalMeld) =>
    m.tiles.some((t) => TILE_META_MAP[t].isTerminal);
  const meldIsHonor = (m: EvalMeld) => m.suit === 'w' || m.suit === 'd';

  if (allTerminalsOnly) {
    push('qing_lao_tou', '清老頭', 240, '全副牌皆由一、九老頭牌刻子及將眼組成');
  } else if (allTerminalsOrHonors) {
    push('hun_lao_tou', '混老頭', 60, '全副牌皆由一、九老頭牌及字牌組成');
  } else {
    const everyUnitTerminal =
      !hasHonors &&
      pairMeta.isTerminal &&
      allMelds.every((m) => meldHasTerminal(m));
    const everyUnitTerminalOrHonor =
      hasHonors &&
      hasNumbers &&
      pairMeta.isTerminalOrHonor &&
      allMelds.every((m) => meldHasTerminal(m) || meldIsHonor(m));

    if (everyUnitTerminal) {
      push('quan_dai_yao', '全帶么', 60, '五組面子及將眼均帶有么九牌（無字）');
    } else if (everyUnitTerminalOrHonor) {
      push('hun_dai_yao', '混帶么', 20, '五組面子及將眼均帶有么九或字牌');
    }
  }

  // 全帶X (80) & 混帶 X/XX/XXX (20/30/40)
  const numberUnits: number[][] = [];
  for (const m of allMelds) {
    if (!meldIsHonor(m)) {
      numberUnits.push(m.tiles.map((t) => TILE_META_MAP[t].value));
    }
  }
  if (!pairMeta.isHonor) {
    numberUnits.push([pairMeta.value]);
  }

  if (numberUnits.length > 0) {
    const commonNums: number[] = [];
    for (let n = 1; n <= 9; n++) {
      if (numberUnits.every((u) => u.includes(n))) {
        commonNums.push(n);
      }
    }
    if (!hasHonors && commonNums.length >= 1 && !allTerminalsOnly) {
      push('quan_dai_x', '全帶X', 80, `全副五組面子及將眼皆包含數字「${commonNums.join('/')}」`);
    } else if (hasHonors && commonNums.length >= 1) {
      if (commonNums.length >= 3) {
        push('hun_dai_xxx', '混帶XXX', 40, `除字牌外每組皆同時帶「${commonNums.slice(0, 3).join('、')}」三個數字`);
      } else if (commonNums.length === 2) {
        push('hun_dai_xx', '混帶XX', 30, `除字牌外每組皆同時帶「${commonNums.join('、')}」兩個數字`);
      } else {
        push('hun_dai_x', '混帶X', 20, `除字牌外每組及數牌眼皆帶數字「${commonNums[0]}」`);
      }
    }
  }

  // ==================== 順子系 (Column 2) ====================
  if (chis.length >= 2) {
    // Group chis by start value (1..7) and by suit+val
    const byVal = new Map<number, EvalMeld[]>();
    const bySuitVal = new Map<string, EvalMeld[]>();
    for (const c of chis) {
      byVal.set(c.val, [...(byVal.get(c.val) ?? []), c]);
      const sv = `${c.suit}${c.val}`;
      bySuitVal.set(sv, [...(bySuitVal.get(sv) ?? []), c]);
    }

    // 般高系: 一般高(5), 明/暗雙般高(20/40), 明/暗三般高(20/40), 明/暗四般高(80/160)
    let banGaoPairSets: EvalMeld[][] = [];
    let hasFourBanGao = false;
    let hasThreeBanGao = false;

    for (const [, list] of bySuitVal.entries()) {
      if (list.length === 4) {
        hasFourBanGao = true;
        const allConc = list.every((m) => m.concealed);
        push(
          allConc ? 'an_si_ban_gao' : 'ming_si_ban_gao',
          allConc ? '暗四般高' : '明四般高',
          allConc ? 160 : 80,
          `同一花色四組相同順子（${TILE_META_MAP[list[0].tiles[0]].shortLabel}起）`
        );
      } else if (list.length === 3) {
        hasThreeBanGao = true;
        const allConc = list.every((m) => m.concealed);
        push(
          allConc ? 'an_san_ban_gao' : 'ming_san_ban_gao',
          allConc ? '暗三般高' : '明三般高',
          allConc ? 40 : 20,
          `同一花色三組相同順子（${TILE_META_MAP[list[0].tiles[0]].shortLabel}起）`
        );
      } else if (list.length === 2) {
        banGaoPairSets.push(list);
      }
    }

    if (banGaoPairSets.length === 2) {
      const allConc = banGaoPairSets.every((s) => s.every((m) => m.concealed));
      push(
        allConc ? 'an_shuang_ban_gao' : 'ming_shuang_ban_gao',
        allConc ? '暗雙般高' : '明雙般高',
        allConc ? 40 : 20,
        '兩組一般高組合'
      );
    } else if (banGaoPairSets.length === 1 && !hasFourBanGao) {
      push('yi_ban_gao', '一般高', 5, '同一花色兩組相同順子');
    }

    // 同順 / 相逢系: 五同順(60), 四同順(20), 明/暗三相逢(10/20), 雙同順(10), 相逢(3), 全姊妹(三色)(20)
    let xiangFengValues: { val: number; suits: Set<NumberSuit>; list: EvalMeld[] }[] = [];
    for (const [val, list] of byVal.entries()) {
      const suits = new Set(list.map((m) => m.suit as NumberSuit));
      if (list.length === 5 && !hasFourBanGao) {
        push('wu_tong_shun', '五同順', 60, `五組相同數字（${val}${val + 1}${val + 2}）順子`);
      } else if (list.length === 4 && !hasFourBanGao) {
        push('si_tong_shun', '四同順', 20, `四組相同數字（${val}${val + 1}${val + 2}）順子`);
      } else if (suits.size === 3) {
        const onePerSuit = NUMBER_SUITS.map((s) => list.filter((m) => m.suit === s));
        const hasAllConc = onePerSuit.every((arr) => arr.some((m) => m.concealed));
        push(
          hasAllConc ? 'an_san_xiang_feng' : 'ming_san_xiang_feng',
          hasAllConc ? '暗三相逢' : '明三相逢',
          hasAllConc ? 20 : 10,
          `萬、筒、索三色同順（${val}${val + 1}${val + 2}）`
        );
        xiangFengValues.push({ val, suits, list });
      } else if (suits.size === 2) {
        xiangFengValues.push({ val, suits, list });
      }
    }

    const twoSuitPairs = xiangFengValues.filter((x) => x.suits.size === 2);
    if (twoSuitPairs.length >= 2) {
      push('shuang_tong_shun', '雙同順', 10, '兩組不同數字的跨色相逢順子');
    } else if (twoSuitPairs.length === 1) {
      push('xiang_feng', '相逢', 3, `兩色同數順子（${twoSuitPairs[0].val}${twoSuitPairs[0].val + 1}${twoSuitPairs[0].val + 2}）`);
    }

    // 全姊妹 (三色) 20: 無字且5組面子皆為順子，每組順子皆參與相逢且覆蓋三色
    const allSuitsCoveredInChis = new Set(chis.map((c) => c.suit)).size === 3;
    const everyChiHasPartner =
      chis.length === 5 &&
      !hasHonors &&
      chis.every((c) =>
        chis.some((other) => other !== c && other.val === c.val && other.suit !== c.suit)
      );
    if (allSuitsCoveredInChis && everyChiHasPartner) {
      push('quan_zi_mei', '全姊妹 (三色)', 20, '五組順子橫跨三色且每組皆成相逢姊妹');
    }

    // 清龍 (15/30) & 雜龍 (10/20)
    let foundDragon = false;
    for (const s of NUMBER_SUITS) {
      const s1 = chis.filter((c) => c.suit === s && c.val === 1);
      const s4 = chis.filter((c) => c.suit === s && c.val === 4);
      const s7 = chis.filter((c) => c.suit === s && c.val === 7);
      if (s1.length > 0 && s4.length > 0 && s7.length > 0) {
        foundDragon = true;
        const allConc =
          s1.some((m) => m.concealed) &&
          s4.some((m) => m.concealed) &&
          s7.some((m) => m.concealed);
        push(
          allConc ? 'an_qing_long' : 'ming_qing_long',
          allConc ? '暗清龍' : '明清龍',
          allConc ? 30 : 15,
          `同一花色集齊 123、456、789 一氣通貫`
        );
      }
    }
    if (!foundDragon) {
      // Check 3 distinct suits forming 123, 456, 789
      const perms: [NumberSuit, NumberSuit, NumberSuit][] = [
        ['m', 'p', 's'], ['m', 's', 'p'],
        ['p', 'm', 's'], ['p', 's', 'm'],
        ['s', 'm', 'p'], ['s', 'p', 'm'],
      ];
      let bestZaLong: 'an' | 'ming' | null = null;
      for (const [a, b, c] of perms) {
        const m1 = chis.filter((x) => x.suit === a && x.val === 1);
        const m4 = chis.filter((x) => x.suit === b && x.val === 4);
        const m7 = chis.filter((x) => x.suit === c && x.val === 7);
        if (m1.length && m4.length && m7.length) {
          const isAn =
            m1.some((x) => x.concealed) &&
            m4.some((x) => x.concealed) &&
            m7.some((x) => x.concealed);
          if (isAn) bestZaLong = 'an';
          else if (!bestZaLong) bestZaLong = 'ming';
        }
      }
      if (bestZaLong) {
        push(
          bestZaLong === 'an' ? 'an_za_long' : 'ming_za_long',
          bestZaLong === 'an' ? '暗雜龍' : '明雜龍',
          bestZaLong === 'an' ? 20 : 10,
          '萬、筒、索三色分別組成 123、456、789'
        );
      }
    }

    // V系 (步步高):
    // 明/暗清全V (160/320), 明/暗全V (80/160), 明/暗清跳V (25/50), 明/暗清V (15/30), 明/暗跳V (10/20), 明/暗V (5/10)
    let hasFullV = false;
    if (chis.length === 5) {
      const sortedVals = [...chis].map((c) => c.val).sort((a, b) => a - b);
      const isFiveStep1 = sortedVals.every((v, idx) => idx === 0 || v === sortedVals[idx - 1] + 1);
      if (isFiveStep1) {
        hasFullV = true;
        const sameSuit = new Set(chis.map((c) => c.suit)).size === 1;
        const allConc = chis.every((c) => c.concealed);
        if (sameSuit) {
          push(
            allConc ? 'an_qing_quan_v' : 'ming_qing_quan_v',
            allConc ? '暗清全V' : '明清全V',
            allConc ? 320 : 160,
            '同一花色五組順子連續遞增一步（一色五步高／清天梯）'
          );
        } else {
          push(
            allConc ? 'an_quan_v' : 'ming_quan_v',
            allConc ? '暗全V' : '明全V',
            allConc ? 160 : 80,
            '五組順子連續遞增一步（五步高／雜天梯）'
          );
        }
      }
    }

    if (!hasFullV && chis.length >= 3) {
      // Check 清V (step 1, same suit) & 清跳V (step 2, same suit)
      let foundQingV = false;
      for (const s of NUMBER_SUITS) {
        const sChis = chis.filter((c) => c.suit === s);
        if (sChis.length >= 3) {
          for (let start = 1; start <= 5; start++) {
            const g1 = sChis.filter((c) => c.val === start);
            const g2 = sChis.filter((c) => c.val === start + 1);
            const g3 = sChis.filter((c) => c.val === start + 2);
            if (g1.length && g2.length && g3.length) {
              foundQingV = true;
              const isAn = g1.some((c) => c.concealed) && g2.some((c) => c.concealed) && g3.some((c) => c.concealed);
              push(
                isAn ? 'an_qing_v' : 'ming_qing_v',
                isAn ? '暗清V' : '明清V',
                isAn ? 30 : 15,
                `同一花色三組順子遞增一步（${start}${start + 1}${start + 2}・${start + 1}${start + 2}${start + 3}・${start + 2}${start + 3}${start + 4}）`
              );
              break;
            }
          }
          for (let start = 1; start <= 3; start++) {
            // Note: 1,4,7 is 清龍 (step 3); step 2 is 1,3,5 / 2,4,6 / 3,5,7!
            const g1 = sChis.filter((c) => c.val === start);
            const g2 = sChis.filter((c) => c.val === start + 2);
            const g3 = sChis.filter((c) => c.val === start + 4);
            if (g1.length && g2.length && g3.length) {
              foundQingV = true;
              const isAn = g1.some((c) => c.concealed) && g2.some((c) => c.concealed) && g3.some((c) => c.concealed);
              push(
                isAn ? 'an_qing_tiao_v' : 'ming_qing_tiao_v',
                isAn ? '暗清跳V' : '明清跳V',
                isAn ? 50 : 25,
                `同一花色三組順子跳步遞增二（${start}${start + 1}${start + 2}・${start + 2}${start + 3}${start + 4}・${start + 4}${start + 5}${start + 6}）`
              );
              break;
            }
          }
        }
      }

      if (!foundQingV) {
        // Check 3-suit 雜V (step 1) & 3-suit 跳V (step 2)
        const perms: [NumberSuit, NumberSuit, NumberSuit][] = [
          ['m', 'p', 's'], ['m', 's', 'p'],
          ['p', 'm', 's'], ['p', 's', 'm'],
          ['s', 'm', 'p'], ['s', 'p', 'm'],
        ];
        let bestV: 'an' | 'ming' | null = null;
        for (let start = 1; start <= 5; start++) {
          for (const [a, b, c] of perms) {
            const g1 = chis.filter((x) => x.suit === a && x.val === start);
            const g2 = chis.filter((x) => x.suit === b && x.val === start + 1);
            const g3 = chis.filter((x) => x.suit === c && x.val === start + 2);
            if (g1.length && g2.length && g3.length) {
              const isAn = g1.some((x) => x.concealed) && g2.some((x) => x.concealed) && g3.some((x) => x.concealed);
              if (isAn) bestV = 'an';
              else if (!bestV) bestV = 'ming';
            }
          }
        }
        if (bestV) {
          push(
            bestV === 'an' ? 'an_v' : 'ming_v',
            bestV === 'an' ? '暗V' : '明V',
            bestV === 'an' ? 10 : 5,
            '萬、筒、索三色各一組順子依次遞增一步（三色步步高）'
          );
        }

        let bestTiaoV: 'an' | 'ming' | null = null;
        for (let start = 1; start <= 3; start++) {
          for (const [a, b, c] of perms) {
            const g1 = chis.filter((x) => x.suit === a && x.val === start);
            const g2 = chis.filter((x) => x.suit === b && x.val === start + 2);
            const g3 = chis.filter((x) => x.suit === c && x.val === start + 4);
            if (g1.length && g2.length && g3.length) {
              const isAn = g1.some((x) => x.concealed) && g2.some((x) => x.concealed) && g3.some((x) => x.concealed);
              if (isAn) bestTiaoV = 'an';
              else if (!bestTiaoV) bestTiaoV = 'ming';
            }
          }
        }
        if (bestTiaoV) {
          push(
            bestTiaoV === 'an' ? 'an_tiao_v' : 'ming_tiao_v',
            bestTiaoV === 'an' ? '暗跳V' : '明跳V',
            bestTiaoV === 'an' ? 20 : 10,
            '萬、筒、索三色各一組順子跳步遞增二（三色跳步高）'
          );
        }
      }
    }
  }

  // ==================== 刻子系 (Column 3) ====================
  const numPons = pons.filter((m) => m.suit === 'm' || m.suit === 'p' || m.suit === 's');
  if (numPons.length >= 2) {
    // 同刻: 三同刻(20), 小三同刻(10), 雙同刻(20), 二同刻(5)
    const ponsByVal = new Map<number, EvalMeld[]>();
    for (const p of numPons) {
      ponsByVal.set(p.val, [...(ponsByVal.get(p.val) ?? []), p]);
    }
    let erTongKeCount = 0;
    for (const [val, list] of ponsByVal.entries()) {
      const suits = new Set(list.map((m) => m.suit));
      if (suits.size === 3) {
        push('san_tong_ke', '三同刻', 20, `萬、筒、索三色同數字「${val}」刻子`);
      } else if (suits.size === 2) {
        if (!pairMeta.isHonor && pairMeta.value === val && !suits.has(pairMeta.suit as EvalMeld['suit'])) {
          push('xiao_san_tong_ke', '小三同刻', 10, `三色同數字「${val}」兩組刻子加一對將眼`);
        } else {
          erTongKeCount++;
        }
      }
    }
    if (erTongKeCount >= 2) {
      push('shuang_tong_ke', '雙同刻', 20, '兩組不同數字的二同刻');
    } else if (erTongKeCount === 1) {
      push('er_tong_ke', '二同刻', 5, '兩色相同數字刻子');
    }

    // 同色連刻: 五連刻(120), 小六連刻(160), 四連刻(60), 小五連刻(80), 三連刻(30), 小四連刻(40), 小三連刻(20), 雙連刻(20), 二連刻(5)
    let erLianKeCount = 0;
    let usedSameSuitVals = new Set<string>();

    for (const s of NUMBER_SUITS) {
      const sPons = numPons.filter((p) => p.suit === s).map((p) => p.val).sort((a, b) => a - b);
      if (sPons.length < 2) continue;
      const eyeSameSuitVal = pairMeta.suit === s ? pairMeta.value : null;

      // Find longest consecutive run of pon values (and check adjacent eye for 小N連刻)
      const ponSet = new Set(sPons);
      let bestKind: { id: string; name: string; fan: number; desc: string; vals: number[] } | null = null;

      for (let len = 6; len >= 3; len--) {
        for (let start = 1; start <= 10 - len; start++) {
          const seq = Array.from({ length: len }, (_, i) => start + i);
          const ponMatches = seq.filter((v) => ponSet.has(v));
          if (ponMatches.length === len && len <= 5) {
            const fanMap: Record<number, [string, string, number]> = {
              5: ['wu_lian_ke', '五連刻', 120],
              4: ['si_lian_ke', '四連刻', 60],
              3: ['san_lian_ke', '三連刻', 30],
            };
            const [id, name, fan] = fanMap[len];
            if (!bestKind || fan > bestKind.fan) {
              bestKind = { id, name, fan, desc: `同花色連續 ${len} 組刻子（${seq.join('-')}）`, vals: ponMatches };
            }
          } else if (
            ponMatches.length === len - 1 &&
            eyeSameSuitVal !== null &&
            seq.includes(eyeSameSuitVal) &&
            !ponSet.has(eyeSameSuitVal)
          ) {
            const smallMap: Record<number, [string, string, number]> = {
              6: ['xiao_liu_lian_ke', '小六連刻', 160],
              5: ['xiao_wu_lian_ke', '小五連刻', 80],
              4: ['xiao_si_lian_ke', '小四連刻', 40],
              3: ['xiao_san_lian_ke', '小三連刻', 20],
            };
            const [id, name, fan] = smallMap[len];
            if (!bestKind || fan > bestKind.fan) {
              bestKind = {
                id,
                name,
                fan,
                desc: `同花色連續數字 ${len - 1} 組刻子加將眼（${seq.join('-')}）`,
                vals: ponMatches,
              };
            }
          }
        }
      }

      if (bestKind) {
        push(bestKind.id, bestKind.name, bestKind.fan, bestKind.desc);
        bestKind.vals.forEach((v) => usedSameSuitVals.add(`${s}${v}`));
      }

      // Check remaining pairs of adjacent pon values in this suit for 二連刻 / 雙連刻
      const remVals = sPons.filter((v) => !usedSameSuitVals.has(`${s}${v}`));
      let i = 0;
      while (i < remVals.length - 1) {
        if (remVals[i + 1] === remVals[i] + 1) {
          erLianKeCount++;
          usedSameSuitVals.add(`${s}${remVals[i]}`);
          usedSameSuitVals.add(`${s}${remVals[i + 1]}`);
          i += 2;
        } else {
          i += 1;
        }
      }
    }

    if (erLianKeCount >= 2) {
      push('shuang_lian_ke', '雙連刻', 20, '兩組二連刻組合');
    } else if (erLianKeCount === 1) {
      push('er_lian_ke', '二連刻', 5, '同一花色相連數字的兩組刻子');
    }

    // 三色連刻系: 小三色六連刻(240), 三色五連刻(120), 小三色五連刻(80), 三色四連刻(60), 小三色四連刻(40), 三色連刻(20), 小三色連刻(10)
    const ponSuitsAtVal = (v: number) => numPons.filter((p) => p.val === v).map((p) => p.suit as NumberSuit);
    let bestTriColorRun: { id: string; name: string; fan: number; desc: string } | null = null;

    const canCoverAll3Suits = (valSuitsList: NumberSuit[][]): boolean => {
      // Backtrack assignment of 1 suit per position so all 3 suits appear at least once
      const chosen: NumberSuit[] = [];
      function bt(idx: number): boolean {
        if (idx === valSuitsList.length) {
          return new Set(chosen).size === 3;
        }
        for (const s of valSuitsList[idx]) {
          chosen.push(s);
          if (bt(idx + 1)) return true;
          chosen.pop();
        }
        return false;
      }
      return bt(0);
    };

    for (let len = 6; len >= 3; len--) {
      for (let start = 1; start <= 10 - len; start++) {
        const seq = Array.from({ length: len }, (_, i) => start + i);
        // Full pon version (len <= 5)
        if (len <= 5 && seq.every((v) => ponSuitsAtVal(v).length > 0)) {
          const suitOptions = seq.map((v) => ponSuitsAtVal(v));
          // Make sure it's not purely single-suit (which is same-suit lian ke)
          if (canCoverAll3Suits(suitOptions)) {
            const mapFull: Record<number, [string, string, number]> = {
              5: ['san_se_wu_lian_ke', '三色五連刻', 120],
              4: ['san_se_si_lian_ke', '三色四連刻', 60],
              3: ['san_se_lian_ke', '三色連刻', 20],
            };
            const [id, name, fan] = mapFull[len];
            if (!bestTriColorRun || fan > bestTriColorRun.fan) {
              bestTriColorRun = { id, name, fan, desc: `跨萬筒索三色連續 ${len} 個數字刻子（${seq.join('-')}）` };
            }
          }
        }
        // Small version (len - 1 pons + 1 number pair in seq)
        if (!pairMeta.isHonor && seq.includes(pairMeta.value)) {
          const otherVals = seq.filter((v) => v !== pairMeta.value);
          if (otherVals.every((v) => ponSuitsAtVal(v).length > 0)) {
            const suitOptions = seq.map((v) =>
              v === pairMeta.value ? [pairMeta.suit as NumberSuit] : ponSuitsAtVal(v)
            );
            if (canCoverAll3Suits(suitOptions)) {
              const mapSmall: Record<number, [string, string, number]> = {
                6: ['xiao_san_se_liu_lian_ke', '小三色六連刻', 240],
                5: ['xiao_san_se_wu_lian_ke', '小三色五連刻', 80],
                4: ['xiao_san_se_si_lian_ke', '小三色四連刻', 40],
                3: ['xiao_san_se_lian_ke', '小三色連刻', 10],
              };
              const [id, name, fan] = mapSmall[len];
              if (!bestTriColorRun || fan > bestTriColorRun.fan) {
                bestTriColorRun = {
                  id,
                  name,
                  fan,
                  desc: `跨萬筒索三色連續數字 ${len - 1} 組刻子加將眼（${seq.join('-')}）`,
                };
              }
            }
          }
        }
      }
    }
    if (bestTriColorRun) {
      push(bestTriColorRun.id, bestTriColorRun.name, bestTriColorRun.fan, bestTriColorRun.desc);
    }

    // 老少刻 (5) & 明/暗雙龍袍 (40/80)
    // 老少刻: same suit 111 + 999. 雙龍袍: two suits each having 111 + 999 (or same suit 123+789 x2 / 兩套老少刻)
    const laoShaoSuits: { suit: NumberSuit; allConc: boolean }[] = [];
    for (const s of NUMBER_SUITS) {
      const p1 = numPons.find((p) => p.suit === s && p.val === 1);
      const p9 = numPons.find((p) => p.suit === s && p.val === 9);
      if (p1 && p9) {
        laoShaoSuits.push({ suit: s, allConc: p1.concealed && p9.concealed });
      }
    }
    if (laoShaoSuits.length >= 2) {
      const isAn = laoShaoSuits.every((x) => x.allConc);
      push(
        isAn ? 'an_shuang_long_pao' : 'ming_shuang_long_pao',
        isAn ? '暗雙龍袍' : '明雙龍袍',
        isAn ? 80 : 40,
        '兩門花色同時集齊么九老少刻（111＋999 ×2）'
      );
    } else if (laoShaoSuits.length === 1 && !allTerminalsOnly) {
      push('lao_shao_ke', '老少刻', 5, '同一花色集齊一、九老少刻子（111＋999）');
    }

    // 同路刻 (147 / 258 / 369) 20
    const tracks: [number, number, number][] = [
      [1, 4, 7],
      [2, 5, 8],
      [3, 6, 9],
    ];
    for (const [a, b, c] of tracks) {
      const hasSameSuitTrack = NUMBER_SUITS.some(
        (s) =>
          numPons.some((p) => p.suit === s && p.val === a) &&
          numPons.some((p) => p.suit === s && p.val === b) &&
          numPons.some((p) => p.suit === s && p.val === c)
      );
      const hasAnyTrack =
        numPons.some((p) => p.val === a) &&
        numPons.some((p) => p.val === b) &&
        numPons.some((p) => p.val === c);
      if (hasSameSuitTrack || hasAnyTrack) {
        push('tong_lu_ke', '同路刻', 20, `集齊 ${a}、${b}、${c} 同路三組刻子`);
        break;
      }
    }
  }

  // 明/暗雙龍袍 (順子雙清龍／雙老少順版本兼容：若同一花色兩對 123+789 共4組順子)
  if (!items.some((x) => x.id === 'an_shuang_long_pao' || x.id === 'ming_shuang_long_pao')) {
    for (const s of NUMBER_SUITS) {
      const c1 = chis.filter((c) => c.suit === s && c.val === 1);
      const c7 = chis.filter((c) => c.suit === s && c.val === 7);
      if (c1.length >= 2 && c7.length >= 2) {
        const isAn = c1.slice(0, 2).every((x) => x.concealed) && c7.slice(0, 2).every((x) => x.concealed);
        push(
          isAn ? 'an_shuang_long_pao' : 'ming_shuang_long_pao',
          isAn ? '暗雙龍袍' : '明雙龍袍',
          isAn ? 80 : 40,
          '同一花色雙老少龍袍組合（123×2＋789×2）'
        );
        break;
      }
    }
  }

  // ==================== 四歸系 (明/暗四歸一 5/10, 四歸二 10/20, 四歸四 40/80) ====================
  // Exclude tiles declared as kan (4 tiles in a single kan meld do not count as 四歸)
  const nonKanTiles: { tile: TileId; unitIdx: number; concealed: boolean; unitType: 'chi' | 'pon' | 'pair' }[] = [];
  allMelds.forEach((m, idx) => {
    if (m.type !== 'kan') {
      for (const t of m.tiles) {
        nonKanTiles.push({ tile: t, unitIdx: idx, concealed: m.concealed, unitType: m.type });
      }
    }
  });
  for (const t of decomp.pair) {
    nonKanTiles.push({ tile: t, unitIdx: 99, concealed: true, unitType: 'pair' });
  }

  const byTile = new Map<TileId, typeof nonKanTiles>();
  for (const entry of nonKanTiles) {
    byTile.set(entry.tile, [...(byTile.get(entry.tile) ?? []), entry]);
  }
  for (const [tile, entries] of byTile.entries()) {
    if (entries.length === 4) {
      const distinctUnits = new Set(entries.map((e) => e.unitIdx));
      const allConc = entries.every((e) => e.concealed);
      const tLabel = TILE_META_MAP[tile].label;
      if (distinctUnits.size === 4) {
        push(
          allConc ? 'an_si_gui_si' : 'ming_si_gui_si',
          allConc ? '暗四歸四' : '明四歸四',
          allConc ? 80 : 40,
          `四張「${tLabel}」分別歸入四組順子`
        );
      } else if (distinctUnits.size === 3) {
        push(
          allConc ? 'an_si_gui_er' : 'ming_si_gui_er',
          allConc ? '暗四歸二' : '明四歸二',
          allConc ? 20 : 10,
          `四張「${tLabel}」歸入兩組順子及將眼`
        );
      } else if (distinctUnits.size === 2) {
        push(
          allConc ? 'an_si_gui_yi' : 'ming_si_gui_yi',
          allConc ? '暗四歸一' : '明四歸一',
          allConc ? 10 : 5,
          `四張「${tLabel}」歸入一組刻子及一組順子`
        );
      }
    }
  }

  // ==================== 聽牌與將眼 (對碰 2 / 獨獨 2 / 假獨 1 / 將眼 2) ====================
  if (!pairMeta.isHonor && (pairMeta.value === 2 || pairMeta.value === 5 || pairMeta.value === 8)) {
    push('jiang_yan', '將眼', 2, `以 2、5、8（${pairMeta.label}）作將眼`);
  }

  if (winTile) {
    // Check how winningTile fits into concealed units
    const matchesPair = pairTile === winTile;
    const matchingConcPons = concealedEvalMelds.filter(
      (m) => m.type === 'pon' && m.tiles[0] === winTile
    );
    const matchingConcChis = concealedEvalMelds.filter(
      (m) => m.type === 'chi' && m.tiles.includes(winTile)
    );

    const isEdgeOrClosedChi = matchingConcChis.some((c) => {
      const wVal = TILE_META_MAP[winTile].value;
      const isMiddle = wVal === c.val + 1; // 卡窿
      const isEdge = (c.val === 1 && wVal === 3) || (c.val === 7 && wVal === 7); // 12聽3 或 89聽7
      return isMiddle || isEdge;
    });
    const isTwoSidedChi = matchingConcChis.some((c) => {
      const wVal = TILE_META_MAP[winTile].value;
      const isMiddle = wVal === c.val + 1;
      const isEdge = (c.val === 1 && wVal === 3) || (c.val === 7 && wVal === 7);
      return !isMiddle && !isEdge;
    });

    // Check if the 16 concealed+meld tiles before winningTile had >1 distinct winning tiles (multi-wait => 假獨 if decomposed as pair/closed)
    if (matchingConcPons.length > 0 && !matchesPair && matchingConcChis.length === 0) {
      push('dui_peng', '對碰', 2, `雙碰聽牌食「${TILE_META_MAP[winTile].label}」成刻`);
    } else if ((matchesPair || isEdgeOrClosedChi) && !isTwoSidedChi) {
      // Distinguish 真獨獨 (2) vs 假獨 (1): check if another tile could also win from the 16-tile hand
      const pre16 = [...input.concealedTiles];
      const otherWins = countDistinctWinningTilesForStandard(pre16, declaredMelds.length);
      if (otherWins <= 1) {
        push('du_du', '獨獨', 2, `單吊／卡窿／邊張獨聽「${TILE_META_MAP[winTile].label}」`);
      } else {
        push('jia_du', '假獨', 1, `複合多面聽牌拆作單吊／邊嵌（共聽 ${otherWins} 扉）`);
      }
    }
  }

  // Global suit / number rules
  addGlobalSuitAndNumberFans(input, all17PlayTiles, pons.length === 5, false, items);

  // 大鴨 (15) / 大雞 (30):
  // 除門清/叮/自摸/花字/莊/偶然類之外，牌面本身無任何組合番及無對碰/獨獨/假獨/將眼
  const nonPatternIds = new Set([
    'tian_di_hu', 'ren_hu', 'si_zi_nei', 'qi_zi_nei', 'shi_zi_nei',
    'tian_ding', 'di_ding', 'men_ding', 'men_mo_combo', 'men_mo', 'men_qing', 'ding', 'zi_mo',
    'ji_shi', 'ding_tong', 'hai_di', 'qiang_gang', 'wei_pai_lian_mo', 'hua_mo', 'gang_mo',
    'shuang_xiang', 'san_xiang', 'fan_shuang_xiang', 'fan_san_xiang',
    'qi_qiang_yi', 'yi_qiang_qi', 'ba_xian_guo_hai',
    'wu_zi_hua', 'wu_zi', 'wu_hua', 'yi_tai_hua', 'zheng_hua', 'hua_pai',
    'zheng_zi', 'zi_pai',
  ]);
  const hasAnyHandPatternFan = items.some((it) => !nonPatternIds.has(it.id));
  if (!hasAnyHandPatternFan) {
    if (chis.length === 5) {
      push('da_ya', '大鴨', 15, '五組全順子且無對碰／獨獨／假獨／將眼及其他牌型番（大鴨糊）');
    } else {
      push('da_ji', '大雞', 30, '有刻有順且無對碰／獨獨／假獨／將眼及其他牌型番（大雞糊）');
    }
  }

  const totalHandFan = items.reduce((s, x) => s + x.fan, 0);
  const structure: DecomposedStructure = {
    kind: 'standard',
    label: pons.length === 5 ? '五刻一將（對對糊型）' : chis.length === 5 ? '五順一將（平糊型）' : '標準五面子一將眼',
    melds: allMelds.map((m) => ({
      type: m.type,
      concealed: m.concealed,
      tiles: m.tiles,
      completedByRon: m.completedByRon,
    })),
    pair: decomp.pair,
  };

  return { items, structure, totalHandFan };
}

function countDistinctWinningTilesForStandard(concealed16: TileId[], declaredCount: number): number {
  const needed = 5 - declaredCount;
  if (concealed16.length !== needed * 3 + 1) return 1;
  const baseCounts = countTiles(concealed16);
  let winCount = 0;
  for (const t of Object.keys(TILE_META_MAP) as TileId[]) {
    if (TILE_META_MAP[t].suit === 'f') continue;
    if ((baseCounts.get(t) ?? 0) >= 4) continue;
    const test = [...concealed16, t];
    if (decomposeConcealedStandard(test, needed).length > 0) {
      winCount++;
    }
  }
  return winCount;
}

/**
 * Try 嚦咕嚦咕 (7 pairs + 1 triplet = 17 tiles, menqing only, no declared melds).
 */
function tryScoreLikGu(input: HandInput, all17: TileId[]): { items: ScoredFanItem[]; structure: DecomposedStructure; totalHandFan: number } | null {
  if (input.melds.length > 0 || all17.length !== 17) return null;
  const counts = countTiles(all17);
  let oddTiles: TileId[] = [];
  for (const [t, c] of counts.entries()) {
    if (c % 2 === 1) oddTiles.push(t);
  }
  // In 7 pairs + 1 triplet (total 17):
  // Exactly ONE tile type has odd count (either count===3 -> 1 triplet, leaving 14 tiles with even counts! Notice count===1 is invalid)
  if (oddTiles.length !== 1) return null;
  const tripletTile = oddTiles[0];
  const tripletTileCount = counts.get(tripletTile) ?? 0;
  if (tripletTileCount < 3) return null;

  // Build pairs + 1 triplet
  const remCounts = new Map(counts);
  remCounts.set(tripletTile, tripletTileCount - 3);
  const pairs: TileId[][] = [];
  let fourOfKindTiles: TileId[] = [];
  for (const t of sortTiles(Array.from(remCounts.keys()))) {
    const c = remCounts.get(t) ?? 0;
    if (c % 2 !== 0) return null;
    if ((counts.get(t) ?? 0) === 4) {
      fourOfKindTiles.push(t);
    }
    for (let k = 0; k < c / 2; k++) {
      pairs.push([t, t]);
    }
  }
  if (pairs.length !== 7) return null;

  const items: ScoredFanItem[] = [];
  const push = (id: string, name: string, fan: number, reason: string) => {
    items.push({ id, name, fan, reason });
  };

  addSituationalAndFlowerFans(input, all17, true, false, items);

  // 八扉嚦咕 (60) vs 嚦咕嚦咕 (50):
  // 八扉嚦咕: 8 distinct tiles (no 4-of-a-kind) AND winningTile formed the 3rd tile of the triplet (meaning before winning, player held 8 distinct pairs waiting on all 8 tiles!)
  const distinctCount = counts.size;
  const isEightWayWait =
    distinctCount === 8 &&
    (!input.winningTile || input.winningTile === tripletTile);

  if (isEightWayWait) {
    push('ba_fei_lik_gu', '八扉嚦咕', 60, '手持八對不同牌叫八飛食糊成七對一刻');
  } else {
    push('lik_gu_lik_gu', '嚦咕嚦咕', 50, '門清七對加一組刻子（八對半）');
  }

  // 四歸 in 嚦咕 (4 identical tiles acting as 2 pairs -> 暗四歸一 10)
  for (const ft of fourOfKindTiles) {
    push('an_si_gui_yi', '暗四歸一', 10, `嚦咕內四張「${TILE_META_MAP[ft].label}」拆作兩對`);
  }

  // 三元嚦咕 (15) & 四喜嚦咕 (40)
  if (DRAGON_TILES.every((d) => (counts.get(d) ?? 0) >= 2)) {
    push('san_yuan_lik_gu', '三元嚦咕', 15, '嚦咕牌型內齊集中、發、白三對／刻');
  }
  if (WIND_TILES.every((w) => (counts.get(w) ?? 0) >= 2)) {
    push('si_xi_lik_gu', '四喜嚦咕', 40, '嚦咕牌型內齊集東、南、西、北四對／刻');
  }

  // 三色同對 (10)
  for (let v = 1; v <= 9; v++) {
    if (
      (counts.get(`m${v}` as TileId) ?? 0) >= 2 &&
      (counts.get(`p${v}` as TileId) ?? 0) >= 2 &&
      (counts.get(`s${v}` as TileId) ?? 0) >= 2
    ) {
      push('san_se_tong_dui', '三色同對', 10, `萬、筒、索三色皆有數字「${v}」對子`);
    }
  }

  // 三連對(5) / 四連對(20) / 五連對(40) / 六連對(80) / 七連對(160) / 八連對(320)
  for (const s of NUMBER_SUITS) {
    let run = 0;
    let maxRun = 0;
    for (let v = 1; v <= 9; v++) {
      if ((counts.get(`${s}${v}` as TileId) ?? 0) >= 2) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        run = 0;
      }
    }
    const lianDuiTable: Record<number, [string, string, number]> = {
      8: ['ba_lian_dui', '八連對', 320],
      7: ['qi_lian_dui', '七連對', 160],
      6: ['liu_lian_dui', '六連對', 80],
      5: ['wu_lian_dui', '五連對', 40],
      4: ['si_lian_dui', '四連對', 20],
      3: ['san_lian_dui', '三連對', 5],
    };
    if (maxRun >= 3) {
      const capped = Math.min(8, maxRun);
      const [id, name, fan] = lianDuiTable[capped];
      push(id, name, fan, `同一花色連續 ${capped} 對相連數牌對子`);
    }
  }

  addGlobalSuitAndNumberFans(input, all17, true, false, items);

  const totalHandFan = items.reduce((s, x) => s + x.fan, 0);
  return {
    items,
    structure: {
      kind: 'likgu',
      label: isEightWayWait ? '八扉嚦咕（7對＋1刻）' : '嚦咕嚦咕（7對＋1刻）',
      melds: [{ type: 'pon', concealed: true, tiles: [tripletTile, tripletTile, tripletTile] }],
      specialGroups: pairs,
    },
    totalHandFan,
  };
}

/**
 * Try 十六不搭 (All 7 honors + 3 disjoint number tiles in each of m/p/s = 16 distinct disjoint tiles + 1 pair duplicate = 17 tiles).
 */
function tryScoreSixteenDisjoint(input: HandInput, all17: TileId[]): { items: ScoredFanItem[]; structure: DecomposedStructure; totalHandFan: number } | null {
  if (input.melds.length > 0 || all17.length !== 17) return null;
  const counts = countTiles(all17);
  if (counts.size !== 16) return null;

  let pairTile: TileId | null = null;
  for (const [t, c] of counts.entries()) {
    if (c === 2) pairTile = t;
    else if (c !== 1) return null;
  }
  if (!pairTile) return null;

  // Must contain all 7 honors
  for (const h of [...WIND_TILES, ...DRAGON_TILES]) {
    if (!counts.has(h)) return null;
  }

  // Each number suit must have 3 distinct values with gap >= 3
  const suitTriples: Record<NumberSuit, number[]> = { m: [], p: [], s: [] };
  for (const s of NUMBER_SUITS) {
    const vals: number[] = [];
    for (let v = 1; v <= 9; v++) {
      if (counts.has(`${s}${v}` as TileId)) vals.push(v);
    }
    if (vals.length !== 3) return null;
    if (vals[1] - vals[0] < 3 || vals[2] - vals[1] < 3) return null;
    suitTriples[s] = vals;
  }

  const items: ScoredFanItem[] = [];
  const push = (id: string, name: string, fan: number, reason: string) => {
    items.push({ id, name, fan, reason });
  };

  addSituationalAndFlowerFans(input, all17, true, false, items);

  // Check 十六扉不搭: winningTile === pairTile (before winning, held 16 single tiles waiting on all 16!)
  const isSixteenWay = !input.winningTile || input.winningTile === pairTile;

  const keyM = suitTriples.m.join('');
  const keyP = suitTriples.p.join('');
  const keyS = suitTriples.s.join('');
  const isSanXiang = keyM === keyP && keyP === keyS;
  const setKeys = new Set([keyM, keyP, keyS]);
  const isZaLong = setKeys.has('147') && setKeys.has('258') && setKeys.has('369');

  if (isSanXiang) {
    push(
      isSixteenWay ? 'bu_da_san_xiang_an' : 'bu_da_san_xiang_ming',
      isSixteenWay ? '不搭三相 (暗/16扉)' : '不搭三相 (明)',
      isSixteenWay ? 70 : 60,
      `十六不搭且萬、筒、索三門同為 ${keyM}`
    );
  } else if (isZaLong) {
    push(
      isSixteenWay ? 'bu_da_za_long_an' : 'bu_da_za_long_ming',
      isSixteenWay ? '不搭雜龍 (暗/16扉)' : '不搭雜龍 (明)',
      isSixteenWay ? 70 : 60,
      '十六不搭且三門分別為 147、258、369 湊齊 1–9 雜龍'
    );
  } else if (isSixteenWay) {
    push('shi_liu_fei_bu_da', '十六扉不搭', 60, '手持16張單張不搭牌聽16飛食糊');
  } else {
    push('shi_liu_bu_da', '十六不搭', 50, '東南西北中發白加三門各三張互不搭數牌成糊');
  }

  // 五門齊 / 七門齊 also checkable
  addGlobalSuitAndNumberFans(input, all17, false, true, items);

  const totalHandFan = items.reduce((s, x) => s + x.fan, 0);
  const singles = sortTiles(Array.from(counts.keys()).filter((t) => t !== pairTile));
  return {
    items,
    structure: {
      kind: 'sixteen_disjoint',
      label: isSixteenWay ? '十六扉不搭' : '十六不搭',
      melds: [],
      pair: [pairTile, pairTile],
      specialGroups: [
        singles.filter((t) => !TILE_META_MAP[t].isHonor),
        singles.filter((t) => TILE_META_MAP[t].isHonor),
      ],
    },
    totalHandFan,
  };
}

/**
 * Try 十三么 (16-tile Taiwanese Mahjong = 13 terminals & honors + 1 meld (3 tiles) + 1 pair among the 13 = 17 tiles).
 */
function tryScoreThirteenOrphans(input: HandInput, all17: TileId[]): { items: ScoredFanItem[]; structure: DecomposedStructure; totalHandFan: number } | null {
  if (all17.length !== 17) return null;
  // Can have at most 1 declared meld (the extra 3-tile meld), or 0 declared melds
  if (input.melds.length > 1) return null;

  let extraMeld: EvalMeld | null = null;
  let orphanPool: TileId[] = [];

  if (input.melds.length === 1) {
    extraMeld = toEvalMeldFromDeclared(input.melds[0]);
    orphanPool = [...input.concealedTiles, ...(input.winningTile ? [input.winningTile] : [])];
  } else {
    // Try extracting 1 chi or 1 pon from all17 such that remaining 14 tiles are the 13 orphans + 1 duplicate among the 13
    const counts = countTiles(all17);
    const candidates: { type: 'chi' | 'pon'; tiles: TileId[] }[] = [];
    for (const t of sortTiles(Array.from(counts.keys()))) {
      if ((counts.get(t) ?? 0) >= 3) {
        candidates.push({ type: 'pon', tiles: [t, t, t] });
      }
      const meta = TILE_META_MAP[t];
      if ((meta.suit === 'm' || meta.suit === 'p' || meta.suit === 's') && meta.value <= 7) {
        const t2 = `${meta.suit}${meta.value + 1}` as TileId;
        const t3 = `${meta.suit}${meta.value + 2}` as TileId;
        if ((counts.get(t2) ?? 0) >= 1 && (counts.get(t3) ?? 0) >= 1) {
          candidates.push({ type: 'chi', tiles: [t, t2, t3] });
        }
      }
    }

    for (const cand of candidates) {
      const rem = new Map(counts);
      for (const ct of cand.tiles) rem.set(ct, (rem.get(ct) ?? 0) - 1);
      const hasAll13 = TERMINAL_HONOR_13.every((th) => (rem.get(th) ?? 0) >= 1);
      let totalRem = 0;
      for (const v of rem.values()) totalRem += v;
      const onlyOrphansLeft = Array.from(rem.entries()).every(
        ([k, v]) => v === 0 || TERMINAL_HONOR_13.includes(k)
      );
      if (hasAll13 && totalRem === 14 && onlyOrphansLeft) {
        const m0 = TILE_META_MAP[cand.tiles[0]];
        extraMeld = {
          type: cand.type,
          concealed: true,
          tiles: cand.tiles,
          suit: m0.suit as EvalMeld['suit'],
          val: m0.value,
        };
        orphanPool = [];
        for (const [k, v] of rem.entries()) {
          for (let i = 0; i < v; i++) orphanPool.push(k);
        }
        break;
      }
    }
  }

  if (!extraMeld || orphanPool.length !== 14) return null;
  const oCounts = countTiles(orphanPool);
  if (!TERMINAL_HONOR_13.every((th) => (oCounts.get(th) ?? 0) >= 1)) return null;
  let pairTile: TileId | null = null;
  for (const [k, v] of oCounts.entries()) {
    if (!TERMINAL_HONOR_13.includes(k)) return null;
    if (v === 2) pairTile = k;
    else if (v !== 1) return null;
  }
  if (!pairTile) return null;

  const isMenQing = input.melds.every((m) => m.type === 'ankan');
  const items: ScoredFanItem[] = [];
  const push = (id: string, name: string, fan: number, reason: string) => {
    items.push({ id, name, fan, reason });
  };

  addSituationalAndFlowerFans(input, all17, isMenQing, false, items);

  const is13Way =
    Boolean(input.isThirteenWait13Orphans) ||
    (isMenQing && input.winningTile === pairTile);

  if (is13Way) {
    push('shi_san_fei_shi_san_yao', '十三扉十三么*', 170, '集齊十三么連一組面子聽十三飛食糊');
  } else {
    push('shi_san_yao', '十三么', 160, '集齊十三隻么九番字加一組面子及么九字眼');
  }

  addGlobalSuitAndNumberFans(input, all17, false, true, items);

  const totalHandFan = items.reduce((s, x) => s + x.fan, 0);
  return {
    items,
    structure: {
      kind: 'thirteen_orphans',
      label: is13Way ? '十三扉十三么' : '台牌十三么（13么九字＋1面子＋1眼）',
      melds: [
        {
          type: extraMeld.type,
          concealed: extraMeld.concealed,
          tiles: extraMeld.tiles,
        },
      ],
      pair: [pairTile, pairTile],
      specialGroups: [TERMINAL_HONOR_13],
    },
    totalHandFan,
  };
}

/**
 * Compute dealer / streak fan (`莊家 1` or `拉莊 1 + 2n`).
 */
export function calculateDealerExtraFan(isDealer: boolean, dealerStreak: number): {
  fan: number;
  label: string;
} {
  if (dealerStreak > 0) {
    const fan = 1 + 2 * dealerStreak;
    return { fan, label: `拉莊 (連${dealerStreak}莊: 1+2×${dealerStreak})` };
  }
  if (isDealer) {
    return { fan: 1, label: '莊家' };
  }
  return { fan: 0, label: '' };
}

/**
 * Main NEXUS 17-tile Taiwanese Mahjong Automatic Scorer.
 */
export function scoreNexusHand(input: HandInput): ScoreResult {
  const declaredMelds = input.melds.map(toEvalMeldFromDeclared);
  const effectiveDeclaredTileCount = declaredMelds.length * 3;
  const concealedWithWin: TileId[] = [
    ...input.concealedTiles,
    ...(input.winningTile ? [input.winningTile] : []),
  ];
  // For global suit checks, represent each kan by 3 tiles (or all tiles; suit/value properties are identical)
  const all17Equivalent: TileId[] = [
    ...declaredMelds.flatMap((m) => m.tiles.slice(0, 3)),
    ...concealedWithWin,
  ];

  // Special case: 八仙過海 / 7搶1 / 1搶7 flower instant win even without 17 play tiles
  if (input.flowerSteal !== 'none' && all17Equivalent.length < 17) {
    const items: ScoredFanItem[] = [];
    if (input.flowerSteal === '8immortals') {
      items.push({ id: 'ba_xian_guo_hai', name: '八仙過海', fan: 100, reason: '一人集齊全部8隻花牌直接食糊' });
    } else if (input.flowerSteal === '7steal1') {
      items.push({ id: 'qi_qiang_yi', name: '7搶1', fan: 50, reason: '集齊7隻花搶第8隻花直接食糊' });
    } else if (input.flowerSteal === '1steal7') {
      items.push({ id: 'yi_qiang_qi', name: '1搶7', fan: 25, reason: '手持1隻花摸第8隻花反搶7花家' });
    }
    const dealerInfo = calculateDealerExtraFan(input.isDealer, input.dealerStreak);
    const handFan = items.reduce((s, i) => s + i.fan, 0);
    const allItems = dealerInfo.fan > 0
      ? [...items, { id: input.dealerStreak > 0 ? 'la_zhuang' : 'zhuang_jia', name: input.dealerStreak > 0 ? '拉莊' : '莊家', fan: dealerInfo.fan, reason: dealerInfo.label }]
      : items;
    return {
      isValidWin: true,
      structure: { kind: 'flower_win', label: '花牌特殊食糊', melds: [] },
      items: allItems,
      handFan,
      dealerFan: dealerInfo.fan,
      totalFanWithDealer: handFan + dealerInfo.fan,
    };
  }

  const totalEffectiveCount = effectiveDeclaredTileCount + concealedWithWin.length;
  if (totalEffectiveCount !== 17) {
    return {
      isValidWin: false,
      validationMessage: `台牌食糊需共 17 張有效牌（五面子＋一將眼），目前為 ${totalEffectiveCount} 張（副露 ${declaredMelds.length} 組＝${effectiveDeclaredTileCount} 張，手牌連食糊牌 ${concealedWithWin.length} 張）。`,
      structure: { kind: 'incomplete', label: '牌數未足 17 張', melds: [] },
      items: [],
      handFan: 0,
      dealerFan: 0,
      totalFanWithDealer: 0,
    };
  }

  // Check tile copy limit (<= 4 per play tile across hand + melds)
  const physicalTiles = [
    ...input.melds.flatMap((m) => m.tiles),
    ...concealedWithWin,
  ];
  const physCounts = countTiles(physicalTiles);
  for (const [t, c] of physCounts.entries()) {
    if (c > 4) {
      return {
        isValidWin: false,
        validationMessage: `「${TILE_META_MAP[t].label}」超過 4 張（目前有 ${c} 張），請檢查牌面。`,
        structure: { kind: 'incomplete', label: '牌張數量異常', melds: [] },
        items: [],
        handFan: 0,
        dealerFan: 0,
        totalFanWithDealer: 0,
      };
    }
  }

  const candidates: { items: ScoredFanItem[]; structure: DecomposedStructure; totalHandFan: number }[] = [];

  // 1. Standard 5 melds + 1 pair
  const neededMelds = 5 - declaredMelds.length;
  if (neededMelds >= 0) {
    const decomps = decomposeConcealedStandard(concealedWithWin, neededMelds);
    for (const d of decomps) {
      candidates.push(scoreStandardDecomposition(input, declaredMelds, d, all17Equivalent));
    }
  }

  // 2. 嚦咕嚦咕 (7 pairs + 1 triplet)
  const likgu = tryScoreLikGu(input, all17Equivalent);
  if (likgu) candidates.push(likgu);

  // 3. 十六不搭
  const disjoint16 = tryScoreSixteenDisjoint(input, all17Equivalent);
  if (disjoint16) candidates.push(disjoint16);

  // 4. 十三么
  const orphans13 = tryScoreThirteenOrphans(input, all17Equivalent);
  if (orphans13) candidates.push(orphans13);

  if (candidates.length === 0) {
    return {
      isValidWin: false,
      validationMessage: '此 17 張牌未能組成合法台牌食糊牌型（標準五面子一眼／嚦咕嚦咕／十六不搭／十三么）。',
      structure: { kind: 'incomplete', label: '未成糊（詐糊／未聽齊）', melds: [] },
      items: [],
      handFan: 0,
      dealerFan: 0,
      totalFanWithDealer: 0,
    };
  }

  // Choose maximum-fan valid interpretation
  candidates.sort((a, b) => b.totalHandFan - a.totalHandFan);
  const best = candidates[0];

  const dealerInfo = calculateDealerExtraFan(input.isDealer, input.dealerStreak);
  const finalItems = [...best.items];
  if (dealerInfo.fan > 0) {
    finalItems.push({
      id: input.dealerStreak > 0 ? 'la_zhuang' : 'zhuang_jia',
      name: input.dealerStreak > 0 ? '拉莊' : '莊家',
      fan: dealerInfo.fan,
      reason: dealerInfo.label,
    });
  }

  return {
    isValidWin: true,
    structure: best.structure,
    items: finalItems,
    handFan: best.totalHandFan,
    dealerFan: dealerInfo.fan,
    totalFanWithDealer: best.totalHandFan + dealerInfo.fan,
  };
}

export function createDefaultHandInput(): HandInput {
  return {
    concealedTiles: [],
    melds: [],
    winningTile: null,
    flowers: [],
    seatWind: 1,
    roundWind: 1,
    winMethod: 'zimo',
    isDealer: false,
    dealerStreak: 0,
    dingType: 'none',
    isJiShi: false,
    isDingTong: false,
    isHaidi: false,
    isQiangGang: false,
    isHuaMo: false,
    isGangMo: false,
    tailComboCount: 0,
    earlyWin: 'none',
    multiWin: 'none',
    flowerSteal: 'none',
    isThirteenWait13Orphans: false,
    manualFanIds: [],
  };
}
