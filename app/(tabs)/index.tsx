import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { HandSpectrumView } from '@/src/components/HandSpectrumView';
import { MahjongTile } from '@/src/components/MahjongTile';
import {
  ALL_FLOWER_TILES,
  ALL_PLAY_TILES,
  TILE_META_MAP,
  WIND_LABELS,
} from '@/src/constants/tiles';
import { THEME } from '@/src/constants/theme';
import {
  calculateWinPayout,
  fanToMoney,
  PAYOUT_PRESETS,
} from '@/src/engine/payoutCalculator';
import { SIMULATION_PRESETS } from '@/src/services/photoRecognizer';
import { useAppStore } from '@/src/store/AppContext';
import {
  DingType,
  EarlyWinType,
  FlowerId,
  FlowerStealType,
  MeldType,
  MultiWinType,
  PlayerSeat,
  TileId,
  WindIndex,
} from '@/src/types/mahjong';

type InputMode = 'concealed' | 'winning' | 'chi' | 'pon' | 'minkan' | 'ankan' | 'flower';

const INPUT_MODES: { key: InputMode; label: string; hint: string }[] = [
  { key: 'concealed', label: '暗手牌', hint: '點擊下方麻雀加入手牌；點擊上方手牌即可移除' },
  { key: 'winning', label: '食糊張', hint: '點擊下方麻雀設定第 17 張食糊牌（影響獨獨／對碰／暗刻判定）' },
  { key: 'chi', label: '上 (明順)', hint: '點擊順子第一隻牌（如二萬＝一鍵加入 二三四萬 明上）' },
  { key: 'pon', label: '碰 (明刻)', hint: '點擊任意牌一鍵加入三張明碰副露' },
  { key: 'minkan', label: '明槓', hint: '點擊任意牌一鍵加入四張明槓副露' },
  { key: 'ankan', label: '暗槓', hint: '點擊任意牌一鍵加入四張暗槓（不破門清）' },
  { key: 'flower', label: '花牌', hint: '點擊春夏秋冬／梅蘭竹菊切換花牌（每款限 1 隻）' },
];

export default function CalculatorScreen() {
  const router = useRouter();
  const {
    handInput,
    setHandInput,
    resetHandInput,
    scoreResult,
    payoutConfig,
    updatePayoutConfig,
    matchSession,
    recordWinningHandToMatch,
  } = useAppStore();

  const [inputMode, setInputMode] = useState<InputMode>('concealed');
  const [showAdvancedFlags, setShowAdvancedFlags] = useState(false);
  const [winnerSeat, setWinnerSeat] = useState<PlayerSeat>(0);
  const [discarderSeat, setDiscarderSeat] = useState<PlayerSeat>(1);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  // Count physical copies used for each play tile (max 4)
  const usedTileCounts = useMemo(() => {
    const map = new Map<TileId, number>();
    for (const t of handInput.concealedTiles) {
      map.set(t, (map.get(t) ?? 0) + 1);
    }
    if (handInput.winningTile) {
      map.set(handInput.winningTile, (map.get(handInput.winningTile) ?? 0) + 1);
    }
    for (const m of handInput.melds) {
      for (const t of m.tiles) {
        map.set(t, (map.get(t) ?? 0) + 1);
      }
    }
    return map;
  }, [handInput.concealedTiles, handInput.winningTile, handInput.melds]);

  const effectiveCount =
    handInput.melds.length * 3 +
    handInput.concealedTiles.length +
    (handInput.winningTile ? 1 : 0);

  const maxConcealedAllowed = Math.max(0, 16 - handInput.melds.length * 3);

  const handlePickPlayTile = (tile: TileId) => {
    const meta = TILE_META_MAP[tile];
    const currentCopies = usedTileCounts.get(tile) ?? 0;

    if (inputMode === 'winning') {
      if (currentCopies >= 4 && handInput.winningTile !== tile) return;
      setHandInput((prev) => ({ ...prev, winningTile: tile }));
      return;
    }

    if (inputMode === 'concealed') {
      if (currentCopies >= 4) return;
      // If concealed is already at 16 - 3*melds and winningTile is empty, automatically fill winningTile!
      if (handInput.concealedTiles.length >= maxConcealedAllowed) {
        if (!handInput.winningTile) {
          setHandInput((prev) => ({ ...prev, winningTile: tile }));
        }
        return;
      }
      setHandInput((prev) => ({
        ...prev,
        concealedTiles: [...prev.concealedTiles, tile],
      }));
      return;
    }

    if (inputMode === 'chi') {
      if (handInput.melds.length >= 5) return;
      if (meta.isHonor || meta.value > 7) return;
      const t1 = tile;
      const t2 = `${meta.suit}${meta.value + 1}` as TileId;
      const t3 = `${meta.suit}${meta.value + 2}` as TileId;
      if (
        (usedTileCounts.get(t1) ?? 0) >= 4 ||
        (usedTileCounts.get(t2) ?? 0) >= 4 ||
        (usedTileCounts.get(t3) ?? 0) >= 4
      ) {
        return;
      }
      if (handInput.concealedTiles.length + (handInput.melds.length + 1) * 3 > 16) return;
      setHandInput((prev) => ({
        ...prev,
        melds: [
          ...prev.melds,
          { id: `chi_${Date.now()}`, type: 'chi', tiles: [t1, t2, t3] },
        ],
      }));
      return;
    }

    if (inputMode === 'pon' || inputMode === 'minkan' || inputMode === 'ankan') {
      if (handInput.melds.length >= 5) return;
      const needed = inputMode === 'pon' ? 3 : 4;
      if (currentCopies + needed > 4) return;
      if (handInput.concealedTiles.length + (handInput.melds.length + 1) * 3 > 16) return;
      const meldType: MeldType = inputMode;
      setHandInput((prev) => ({
        ...prev,
        melds: [
          ...prev.melds,
          {
            id: `${meldType}_${Date.now()}`,
            type: meldType,
            tiles: Array(needed).fill(tile),
          },
        ],
      }));
    }
  };

  const handleToggleFlower = (f: FlowerId) => {
    setHandInput((prev) => {
      const exists = prev.flowers.includes(f);
      return {
        ...prev,
        flowers: exists ? prev.flowers.filter((x) => x !== f) : [...prev.flowers, f],
      };
    });
  };

  // Live payout preview for selected table seats
  const liveTablePayout = useMemo(() => {
    return calculateWinPayout({
      config: payoutConfig,
      score: scoreResult,
      winMethod: handInput.winMethod,
      winnerSeat,
      discarderSeat: winnerSeat === discarderSeat ? (((winnerSeat + 1) % 4) as PlayerSeat) : discarderSeat,
      dealerSeat: handInput.isDealer ? winnerSeat : matchSession.dealerSeat,
      dealerStreak: handInput.dealerStreak,
    });
  }, [
    payoutConfig,
    scoreResult,
    handInput.winMethod,
    handInput.isDealer,
    handInput.dealerStreak,
    winnerSeat,
    discarderSeat,
    matchSession.dealerSeat,
  ]);

  const singleUnitMoney = scoreResult.isValidWin
    ? fanToMoney(scoreResult.totalFanWithDealer, payoutConfig)
    : 0;

  const handleSaveToMatch = () => {
    if (!scoreResult.isValidWin) return;
    const validDiscarder =
      winnerSeat === discarderSeat
        ? (((winnerSeat + 1) % 4) as PlayerSeat)
        : discarderSeat;
    recordWinningHandToMatch({
      winnerSeat,
      discarderSeat: handInput.winMethod === 'ron' ? validDiscarder : undefined,
    });
    setSavedBanner(`已存入對局戰績！${matchSession.players[winnerSeat].name} +$${liveTablePayout.totalWinnerGain}`);
    setTimeout(() => setSavedBanner(null), 3500);
  };

  const activeModeMeta = INPUT_MODES.find((m) => m.key === inputMode)!;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* 1. Live Score & Payout Summary Hero */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroEyebrow}>NEXUS 十六張台牌自動拆牌</Text>
            <Text style={styles.heroStructure}>{scoreResult.structure.label}</Text>
          </View>
          <Pressable
            style={styles.cameraShortcutBtn}
            onPress={() => router.push('/(tabs)/scan')}
          >
            <Text style={styles.cameraShortcutText}>影相計番</Text>
          </Pressable>
        </View>

        {scoreResult.isValidWin ? (
          <View style={styles.heroStatsRow}>
            <View style={styles.statBlock}>
              <Text style={styles.statValueGold}>{scoreResult.totalFanWithDealer}</Text>
              <Text style={styles.statUnit}>總番數</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBlock}>
              <Text style={styles.statValue}>${singleUnitMoney}</Text>
              <Text style={styles.statUnit}>單家連底 (${payoutConfig.baseAmount}底/${payoutConfig.fanAmount}番)</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBlock}>
              <Text style={styles.statValueJade}>+${liveTablePayout.totalWinnerGain}</Text>
              <Text style={styles.statUnit}>
                {handInput.winMethod === 'zimo' ? '自摸三家總收' : '出銃實收'}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.incompleteBox}>
            <Text style={styles.incompleteText}>
              {scoreResult.validationMessage}
            </Text>
          </View>
        )}
      </View>

      {/* 2. Interactive Current Hand Tray */}
      <View style={styles.panel}>
        <View style={styles.panelHeaderRow}>
          <Text style={styles.panelTitle}>
            當前牌面（有效張數：{effectiveCount} / 17）
          </Text>
          <View style={styles.rowGap}>
            <Pressable
              style={styles.smallGhostBtn}
              onPress={() => {
                const next =
                  SIMULATION_PRESETS[Math.floor(Math.random() * SIMULATION_PRESETS.length)];
                setHandInput((prev) => ({
                  ...prev,
                  concealedTiles: [...next.concealedTiles],
                  melds: next.melds.map((m) => ({ ...m, tiles: [...m.tiles] })),
                  winningTile: next.winningTile,
                  flowers: [...next.flowers],
                  winMethod: next.winMethod,
                }));
              }}
            >
              <Text style={styles.smallGhostBtnText}>隨機示範</Text>
            </Pressable>
            <Pressable style={styles.smallDangerBtn} onPress={resetHandInput}>
              <Text style={styles.smallDangerBtnText}>清空</Text>
            </Pressable>
          </View>
        </View>

        {effectiveCount === 0 && handInput.flowers.length === 0 ? (
          <View style={styles.emptyTray}>
            <Text style={styles.emptyTrayText}>
              請點選下方麻雀牌組裝 17 張食糊牌面，或切換至「影相計番」拍攝牌面
            </Text>
          </View>
        ) : (
          <HandSpectrumView
            concealedTiles={handInput.concealedTiles}
            melds={handInput.melds}
            winningTile={handInput.winningTile}
            flowers={handInput.flowers}
            size="md"
            onPressConcealedTile={(tile) => {
              setHandInput((prev) => {
                const idx = prev.concealedTiles.indexOf(tile);
                if (idx < 0) return prev;
                const copy = [...prev.concealedTiles];
                copy.splice(idx, 1);
                return { ...prev, concealedTiles: copy };
              });
            }}
            onPressMeld={(meld) => {
              setHandInput((prev) => ({
                ...prev,
                melds: prev.melds.filter((m) => m.id !== meld.id),
              }));
            }}
            onPressWinningTile={() => {
              setHandInput((prev) => ({ ...prev, winningTile: null }));
            }}
            onPressFlower={(f) => handleToggleFlower(f)}
          />
        )}
        <Text style={styles.microHint}>提示：點擊上方任何已選手牌、副露、食糊張或花牌即可將其移除</Text>
      </View>

      {/* 3. Tile Keyboard & Meld Input Picker */}
      <View style={styles.panel}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.modeStrip}
        >
          {INPUT_MODES.map((m) => {
            const active = inputMode === m.key;
            return (
              <Pressable
                key={m.key}
                style={[styles.modeChip, active && styles.modeChipActive]}
                onPress={() => setInputMode(m.key)}
              >
                <Text style={[styles.modeChipText, active && styles.modeChipTextActive]}>
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Text style={styles.modeHint}>{activeModeMeta.hint}</Text>

        {inputMode === 'flower' ? (
          <View style={styles.keyboardSection}>
            <Text style={styles.suitHeading}>四季（春夏秋冬 1–4）及 四君子（梅蘭竹菊 1–4）</Text>
            <View style={styles.tileWrapRow}>
              {ALL_FLOWER_TILES.map((fm) => {
                const fid = fm.id as FlowerId;
                const selected = handInput.flowers.includes(fid);
                return (
                  <MahjongTile
                    key={fid}
                    tile={fid}
                    size="md"
                    selected={selected}
                    badgeText={selected ? '已選' : undefined}
                    onPress={() => handleToggleFlower(fid)}
                  />
                );
              })}
            </View>
          </View>
        ) : (
          <View style={styles.keyboardGrid}>
            {[
              { title: '萬子', filter: (s: string) => s === 'm' },
              { title: '筒子', filter: (s: string) => s === 'p' },
              { title: '索子', filter: (s: string) => s === 's' },
              { title: '番子（風牌・三元牌）', filter: (s: string) => s === 'w' || s === 'd' },
            ].map((group) => (
              <View key={group.title} style={styles.suitRowBlock}>
                <Text style={styles.suitHeading}>{group.title}</Text>
                <View style={styles.tileWrapRow}>
                  {ALL_PLAY_TILES.filter((t) => group.filter(t.suit)).map((tm) => {
                    const tid = tm.id as TileId;
                    const used = usedTileCounts.get(tid) ?? 0;
                    const invalidChi = inputMode === 'chi' && (tm.isHonor || tm.value > 7);
                    const neededCopies =
                      inputMode === 'pon' ? 3 : inputMode === 'minkan' || inputMode === 'ankan' ? 4 : 1;
                    const disabled = invalidChi || used + neededCopies > 4;
                    return (
                      <MahjongTile
                        key={tid}
                        tile={tid}
                        size="sm"
                        disabled={disabled}
                        badgeText={used > 0 ? `${4 - used}` : undefined}
                        onPress={() => handlePickPlayTile(tid)}
                      />
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* 4. Table Context & Situational Toggles */}
      <View style={styles.panel}>
        <View style={styles.panelHeaderRow}>
          <Text style={styles.panelTitle}>食糊方式・風位・檯面狀態</Text>
          <Pressable
            style={styles.smallGhostBtn}
            onPress={() => setShowAdvancedFlags((v) => !v)}
          >
            <Text style={styles.smallGhostBtnText}>
              {showAdvancedFlags ? '收起進階番種' : '更多偶然番種'}
            </Text>
          </Pressable>
        </View>

        {/* Win Method & Dealer */}
        <View style={styles.controlGroup}>
          <Text style={styles.controlLabel}>食糊／莊家</Text>
          <View style={styles.chipWrap}>
            <Pressable
              style={[styles.toggleChip, handInput.winMethod === 'zimo' && styles.toggleChipActive]}
              onPress={() => setHandInput((p) => ({ ...p, winMethod: 'zimo' }))}
            >
              <Text style={[styles.toggleChipText, handInput.winMethod === 'zimo' && styles.toggleChipTextActive]}>
                自摸
              </Text>
            </Pressable>
            <Pressable
              style={[styles.toggleChip, handInput.winMethod === 'ron' && styles.toggleChipActive]}
              onPress={() => setHandInput((p) => ({ ...p, winMethod: 'ron' }))}
            >
              <Text style={[styles.toggleChipText, handInput.winMethod === 'ron' && styles.toggleChipTextActive]}>
                出銃食糊
              </Text>
            </Pressable>
            <Pressable
              style={[styles.toggleChip, handInput.isDealer && styles.toggleChipActive]}
              onPress={() =>
                setHandInput((p) => ({
                  ...p,
                  isDealer: !p.isDealer,
                  dealerStreak: !p.isDealer ? p.dealerStreak : 0,
                }))
              }
            >
              <Text style={[styles.toggleChipText, handInput.isDealer && styles.toggleChipTextActive]}>
                莊家 (+1)
              </Text>
            </Pressable>
          </View>
        </View>

        {/* 连莊 / 拉莊 1+2n */}
        <View style={styles.controlGroup}>
          <Text style={styles.controlLabel}>拉莊連莊 n（1 + 2n 番）</Text>
          <View style={styles.chipWrap}>
            {[0, 1, 2, 3, 4, 5].map((n) => {
              const active = handInput.dealerStreak === n && (n > 0 || handInput.isDealer);
              return (
                <Pressable
                  key={`streak_${n}`}
                  style={[styles.toggleChip, active && styles.toggleChipActive]}
                  onPress={() =>
                    setHandInput((p) => ({
                      ...p,
                      isDealer: n > 0 ? true : p.isDealer,
                      dealerStreak: n,
                    }))
                  }
                >
                  <Text style={[styles.toggleChipText, active && styles.toggleChipTextActive]}>
                    {n === 0 ? '首莊 (1番)' : `連${n} (${1 + 2 * n}番)`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Seat Wind & Round Wind */}
        <View style={styles.twoColRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.controlLabel}>門風（正字／正花位）</Text>
            <View style={styles.chipWrap}>
              {([1, 2, 3, 4] as WindIndex[]).map((w) => (
                <Pressable
                  key={`sw_${w}`}
                  style={[styles.toggleChip, handInput.seatWind === w && styles.toggleChipActive]}
                  onPress={() => setHandInput((p) => ({ ...p, seatWind: w }))}
                >
                  <Text style={[styles.toggleChipText, handInput.seatWind === w && styles.toggleChipTextActive]}>
                    {WIND_LABELS[w]}{w}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.controlLabel}>圈風</Text>
            <View style={styles.chipWrap}>
              {([1, 2, 3, 4] as WindIndex[]).map((w) => (
                <Pressable
                  key={`rw_${w}`}
                  style={[styles.toggleChip, handInput.roundWind === w && styles.toggleChipActive]}
                  onPress={() => setHandInput((p) => ({ ...p, roundWind: w }))}
                >
                  <Text style={[styles.toggleChipText, handInput.roundWind === w && styles.toggleChipTextActive]}>
                    {WIND_LABELS[w]}圈
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        {/* Ding declarations */}
        <View style={styles.controlGroup}>
          <Text style={styles.controlLabel}>叮牌狀態</Text>
          <View style={styles.chipWrap}>
            {(
              [
                ['none', '無叮'],
                ['ding', '叮 (5 / 門叮15)'],
                ['tian_ding', '天叮 (60)'],
                ['di_ding', '地叮 (40)'],
              ] as [DingType, string][]
            ).map(([k, label]) => (
              <Pressable
                key={k}
                style={[styles.toggleChip, handInput.dingType === k && styles.toggleChipActive]}
                onPress={() => setHandInput((p) => ({ ...p, dingType: k }))}
              >
                <Text style={[styles.toggleChipText, handInput.dingType === k && styles.toggleChipTextActive]}>
                  {label}
                </Text>
              </Pressable>
            ))}
            {handInput.dingType !== 'none' && (
              <>
                <Pressable
                  style={[styles.toggleChip, handInput.isJiShi && styles.toggleChipActive]}
                  onPress={() => setHandInput((p) => ({ ...p, isJiShi: !p.isJiShi }))}
                >
                  <Text style={[styles.toggleChipText, handInput.isJiShi && styles.toggleChipTextActive]}>
                    即食 (+5)
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.toggleChip, handInput.isDingTong && styles.toggleChipActive]}
                  onPress={() => setHandInput((p) => ({ ...p, isDingTong: !p.isDingTong }))}
                >
                  <Text style={[styles.toggleChipText, handInput.isDingTong && styles.toggleChipTextActive]}>
                    叮統 (+5)
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>

        {/* Common situational flags */}
        <View style={styles.controlGroup}>
          <Text style={styles.controlLabel}>常見偶然狀態</Text>
          <View style={styles.chipWrap}>
            <Pressable
              style={[styles.toggleChip, handInput.isHaidi && styles.toggleChipActive]}
              onPress={() => setHandInput((p) => ({ ...p, isHaidi: !p.isHaidi }))}
            >
              <Text style={[styles.toggleChipText, handInput.isHaidi && styles.toggleChipTextActive]}>
                海底 (+10)
              </Text>
            </Pressable>
            <Pressable
              style={[styles.toggleChip, handInput.isHuaMo && styles.toggleChipActive]}
              onPress={() => setHandInput((p) => ({ ...p, isHuaMo: !p.isHuaMo, winMethod: !p.isHuaMo ? 'zimo' : p.winMethod }))}
            >
              <Text style={[styles.toggleChipText, handInput.isHuaMo && styles.toggleChipTextActive]}>
                花摸 (+5)
              </Text>
            </Pressable>
            <Pressable
              style={[styles.toggleChip, handInput.isGangMo && styles.toggleChipActive]}
              onPress={() => setHandInput((p) => ({ ...p, isGangMo: !p.isGangMo, winMethod: !p.isGangMo ? 'zimo' : p.winMethod }))}
            >
              <Text style={[styles.toggleChipText, handInput.isGangMo && styles.toggleChipTextActive]}>
                槓摸 (+5)
              </Text>
            </Pressable>
            <Pressable
              style={[styles.toggleChip, handInput.isQiangGang && styles.toggleChipActive]}
              onPress={() => setHandInput((p) => ({ ...p, isQiangGang: !p.isQiangGang, winMethod: !p.isQiangGang ? 'ron' : p.winMethod }))}
            >
              <Text style={[styles.toggleChipText, handInput.isQiangGang && styles.toggleChipTextActive]}>
                搶槓 (+10)
              </Text>
            </Pressable>
          </View>
        </View>

        {showAdvancedFlags && (
          <View style={styles.advancedBox}>
            {/* Tail combo 5*2^n */}
            <View style={styles.controlGroup}>
              <Text style={styles.controlLabel}>尾牌連摸（5 × 2^n）</Text>
              <View style={styles.chipWrap}>
                {[0, 1, 2, 3].map((n) => (
                  <Pressable
                    key={`tail_${n}`}
                    style={[styles.toggleChip, handInput.tailComboCount === n && styles.toggleChipActive]}
                    onPress={() => setHandInput((p) => ({ ...p, tailComboCount: n }))}
                  >
                    <Text style={[styles.toggleChipText, handInput.tailComboCount === n && styles.toggleChipTextActive]}>
                      {n === 0 ? '無連摸' : `連摸n=${n} (${5 * Math.pow(2, n)}番)`}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* Early win */}
            <View style={styles.controlGroup}>
              <Text style={styles.controlLabel}>天地人糊・速度番</Text>
              <View style={styles.chipWrap}>
                {(
                  [
                    ['none', '一般巡數'],
                    ['tian_di', '天/地糊 (120)'],
                    ['ren', '人糊 (80)'],
                    ['within4', '四子內 (60)'],
                    ['within7', '七子內 (30)'],
                    ['within10', '十子內 (15)'],
                  ] as [EarlyWinType, string][]
                ).map(([k, label]) => (
                  <Pressable
                    key={k}
                    style={[styles.toggleChip, handInput.earlyWin === k && styles.toggleChipActive]}
                    onPress={() => setHandInput((p) => ({ ...p, earlyWin: k }))}
                  >
                    <Text style={[styles.toggleChipText, handInput.earlyWin === k && styles.toggleChipTextActive]}>
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* Multi-win & Flower steal */}
            <View style={styles.controlGroup}>
              <Text style={styles.controlLabel}>一炮多響／反響</Text>
              <View style={styles.chipWrap}>
                {(
                  [
                    ['none', '單家食糊'],
                    ['double', '雙響 (5)'],
                    ['triple', '三響 (10)'],
                    ['rev_double', '反雙響 (10)'],
                    ['rev_triple', '反三響 (20)'],
                  ] as [MultiWinType, string][]
                ).map(([k, label]) => (
                  <Pressable
                    key={k}
                    style={[styles.toggleChip, handInput.multiWin === k && styles.toggleChipActive]}
                    onPress={() => setHandInput((p) => ({ ...p, multiWin: k }))}
                  >
                    <Text style={[styles.toggleChipText, handInput.multiWin === k && styles.toggleChipTextActive]}>
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.controlGroup}>
              <Text style={styles.controlLabel}>搶花／八仙過海</Text>
              <View style={styles.chipWrap}>
                {(
                  [
                    ['none', '無搶花'],
                    ['7steal1', '7搶1 (50)'],
                    ['1steal7', '1搶7 (25)'],
                    ['8immortals', '八仙過海 (100)'],
                  ] as [FlowerStealType, string][]
                ).map(([k, label]) => (
                  <Pressable
                    key={k}
                    style={[styles.toggleChip, handInput.flowerSteal === k && styles.toggleChipActive]}
                    onPress={() => setHandInput((p) => ({ ...p, flowerSteal: k }))}
                  >
                    <Text style={[styles.toggleChipText, handInput.flowerSteal === k && styles.toggleChipTextActive]}>
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        )}
      </View>

      {/* 5. Detailed NEXUS Fan Breakdown & Money Calculator */}
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>NEXUS 番數明細與銀碼結算</Text>

        {/* Base & Per-Fan inputs */}
        <View style={styles.moneyConfigBox}>
          <View style={styles.moneyInputsRow}>
            <View style={styles.moneyField}>
              <Text style={styles.moneyFieldLabel}>底金 ($)</Text>
              <TextInput
                style={styles.moneyInput}
                keyboardType="numeric"
                value={String(payoutConfig.baseAmount)}
                onChangeText={(txt) =>
                  updatePayoutConfig({
                    ...payoutConfig,
                    baseAmount: Number(txt.replace(/[^0-9]/g, '')) || 0,
                  })
                }
              />
            </View>
            <View style={styles.moneyField}>
              <Text style={styles.moneyFieldLabel}>每番 ($)</Text>
              <TextInput
                style={styles.moneyInput}
                keyboardType="numeric"
                value={String(payoutConfig.fanAmount)}
                onChangeText={(txt) =>
                  updatePayoutConfig({
                    ...payoutConfig,
                    fanAmount: Number(txt.replace(/[^0-9]/g, '')) || 0,
                  })
                }
              />
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetRow}>
            {PAYOUT_PRESETS.map((p) => {
              const active =
                payoutConfig.baseAmount === p.config.baseAmount &&
                payoutConfig.fanAmount === p.config.fanAmount;
              return (
                <Pressable
                  key={p.label}
                  style={[styles.presetPill, active && styles.presetPillActive]}
                  onPress={() => updatePayoutConfig(p.config)}
                >
                  <Text style={[styles.presetPillText, active && styles.presetPillTextActive]}>
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {scoreResult.isValidWin ? (
          <>
            <View style={styles.fanList}>
              {scoreResult.items.map((item, idx) => (
                <View key={`${item.id}_${idx}`} style={styles.fanRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fanName}>{item.name}</Text>
                    <Text style={styles.fanReason}>{item.reason}</Text>
                  </View>
                  <Text style={styles.fanValueBadge}>+{item.fan} 番</Text>
                </View>
              ))}
              <View style={styles.fanTotalRow}>
                <Text style={styles.fanTotalLabel}>合計總番數</Text>
                <Text style={styles.fanTotalValue}>{scoreResult.totalFanWithDealer} 番</Text>
              </View>
            </View>

            {/* Record into active 4-player match */}
            <View style={styles.recordMatchBox}>
              <Text style={styles.recordBoxTitle}>一鍵記落四家對局並儲存牌譜</Text>
              <View style={styles.controlGroup}>
                <Text style={styles.controlLabel}>食糊玩家</Text>
                <View style={styles.chipWrap}>
                  {matchSession.players.map((pl) => (
                    <Pressable
                      key={`win_${pl.seat}`}
                      style={[styles.toggleChip, winnerSeat === pl.seat && styles.toggleChipActive]}
                      onPress={() => setWinnerSeat(pl.seat)}
                    >
                      <Text style={[styles.toggleChipText, winnerSeat === pl.seat && styles.toggleChipTextActive]}>
                        {pl.name} {matchSession.dealerSeat === pl.seat ? '(莊)' : ''}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {handInput.winMethod === 'ron' && (
                <View style={styles.controlGroup}>
                  <Text style={styles.controlLabel}>出銃玩家</Text>
                  <View style={styles.chipWrap}>
                    {matchSession.players
                      .filter((pl) => pl.seat !== winnerSeat)
                      .map((pl) => (
                        <Pressable
                          key={`disc_${pl.seat}`}
                          style={[styles.toggleChip, discarderSeat === pl.seat && styles.toggleChipCrimson]}
                          onPress={() => setDiscarderSeat(pl.seat)}
                        >
                          <Text
                            style={[
                              styles.toggleChipText,
                              discarderSeat === pl.seat && styles.toggleChipTextActive,
                            ]}
                          >
                            {pl.name} {matchSession.dealerSeat === pl.seat ? '(莊)' : ''}
                          </Text>
                        </Pressable>
                      ))}
                  </View>
                </View>
              )}

              <View style={styles.transferPreviewList}>
                {liveTablePayout.transfers.map((tr, i) => (
                  <Text key={i} style={styles.transferLine}>
                    • {matchSession.players[tr.fromSeat].name} 付 {matchSession.players[tr.toSeat].name}：
                    <Text style={{ color: THEME.gold, fontWeight: '800' }}> ${tr.amount} </Text>
                    （{tr.note}）
                  </Text>
                ))}
              </View>

              <Pressable style={styles.primaryGoldBtn} onPress={handleSaveToMatch}>
                <Text style={styles.primaryGoldBtnText}>
                  記落今鋪對局戰績（實收 +${liveTablePayout.totalWinnerGain}）
                </Text>
              </Pressable>

              {savedBanner ? (
                <View style={styles.savedToast}>
                  <Text style={styles.savedToastText}>{savedBanner}</Text>
                </View>
              ) : null}
            </View>
          </>
        ) : (
          <Text style={styles.emptyCalcHint}>
            組齊 17 張合法食糊牌面後，此處將自動列出所有 NEXUS 台牌番種明細及四家應付銀碼。
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: THEME.bg,
  },
  content: {
    padding: 14,
    paddingBottom: 36,
    gap: 14,
  },
  heroCard: {
    backgroundColor: THEME.bgCard,
    borderRadius: 14,
    padding: 15,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    gap: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.gold,
    letterSpacing: 0.6,
  },
  heroStructure: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.text,
    marginTop: 2,
  },
  cameraShortcutBtn: {
    backgroundColor: THEME.gold,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  cameraShortcutText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#191306',
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.bgInput,
    borderRadius: 11,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  statBlock: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: 32,
    backgroundColor: THEME.border,
  },
  statValueGold: {
    fontSize: 26,
    fontWeight: '900',
    color: THEME.gold,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '800',
    color: THEME.text,
  },
  statValueJade: {
    fontSize: 22,
    fontWeight: '900',
    color: '#4CE095',
  },
  statUnit: {
    fontSize: 10,
    fontWeight: '600',
    color: THEME.textMuted,
    marginTop: 3,
    textAlign: 'center',
  },
  incompleteBox: {
    backgroundColor: THEME.bgInput,
    borderRadius: 10,
    padding: 11,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  incompleteText: {
    fontSize: 12,
    color: THEME.textMuted,
    lineHeight: 18,
  },
  panel: {
    backgroundColor: THEME.bgElevated,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 11,
  },
  panelHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.text,
  },
  rowGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smallGhostBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    backgroundColor: THEME.bgCard,
  },
  smallGhostBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.text,
  },
  smallDangerBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: THEME.crimsonSoft,
    borderWidth: 1,
    borderColor: 'rgba(223,74,74,0.45)',
  },
  smallDangerBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FF9696',
  },
  emptyTray: {
    paddingVertical: 18,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: THEME.bgInput,
    alignItems: 'center',
  },
  emptyTrayText: {
    fontSize: 12,
    color: THEME.textMuted,
    textAlign: 'center',
  },
  microHint: {
    fontSize: 11,
    color: THEME.textSubtle,
  },
  modeStrip: {
    gap: 7,
    paddingBottom: 2,
  },
  modeChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  modeChipActive: {
    backgroundColor: THEME.gold,
    borderColor: THEME.gold,
  },
  modeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  modeChipTextActive: {
    color: '#1A1305',
    fontWeight: '800',
  },
  modeHint: {
    fontSize: 11,
    color: THEME.gold,
  },
  keyboardGrid: {
    gap: 10,
  },
  keyboardSection: {
    gap: 8,
  },
  suitRowBlock: {
    gap: 5,
  },
  suitHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  tileWrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  controlGroup: {
    gap: 6,
  },
  twoColRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  controlLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  toggleChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  toggleChipActive: {
    backgroundColor: THEME.jadeSoft,
    borderColor: THEME.jade,
  },
  toggleChipCrimson: {
    backgroundColor: THEME.crimsonSoft,
    borderColor: THEME.crimson,
  },
  toggleChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  toggleChipTextActive: {
    color: THEME.text,
  },
  advancedBox: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: THEME.border,
    gap: 10,
  },
  moneyConfigBox: {
    backgroundColor: THEME.bgInput,
    borderRadius: 10,
    padding: 11,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 9,
  },
  moneyInputsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  moneyField: {
    flex: 1,
    gap: 4,
  },
  moneyFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  moneyInput: {
    backgroundColor: THEME.bgElevated,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    color: THEME.text,
    fontSize: 15,
    fontWeight: '800',
  },
  presetRow: {
    gap: 6,
  },
  presetPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: THEME.bgElevated,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  presetPillActive: {
    borderColor: THEME.gold,
    backgroundColor: THEME.goldSoft,
  },
  presetPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  presetPillTextActive: {
    color: THEME.gold,
  },
  fanList: {
    gap: 8,
  },
  fanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: THEME.bgCard,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 10,
  },
  fanName: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.text,
  },
  fanReason: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 2,
  },
  fanValueBadge: {
    fontSize: 14,
    fontWeight: '900',
    color: THEME.gold,
  },
  fanTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: THEME.goldSoft,
    borderWidth: 1,
    borderColor: THEME.gold,
  },
  fanTotalLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.text,
  },
  fanTotalValue: {
    fontSize: 18,
    fontWeight: '900',
    color: THEME.gold,
  },
  recordMatchBox: {
    marginTop: 6,
    padding: 12,
    borderRadius: 11,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    gap: 10,
  },
  recordBoxTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.gold,
  },
  transferPreviewList: {
    gap: 4,
  },
  transferLine: {
    fontSize: 12,
    color: THEME.textMuted,
  },
  primaryGoldBtn: {
    backgroundColor: THEME.gold,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryGoldBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#191306',
  },
  savedToast: {
    padding: 9,
    borderRadius: 8,
    backgroundColor: THEME.jadeSoft,
    borderWidth: 1,
    borderColor: THEME.jade,
    alignItems: 'center',
  },
  savedToastText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#6BF0AC',
  },
  emptyCalcHint: {
    fontSize: 12,
    color: THEME.textMuted,
    lineHeight: 18,
  },
});
