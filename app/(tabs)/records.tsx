import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { HandSpectrumView } from '@/src/components/HandSpectrumView';
import { WIND_LABELS } from '@/src/constants/tiles';
import { THEME } from '@/src/constants/theme';
import { useAppStore } from '@/src/store/AppContext';
import { MatchRoundRecord, PlayerSeat } from '@/src/types/mahjong';

export default function StatsAndSpectrumArchiveScreen() {
  const router = useRouter();
  const { matchSession, archivedSessions, setHandInput } = useAppStore();
  const [filterKind, setFilterKind] = useState<'all' | 'spectrum'>('all');

  // Compute rich per-player statistics across current match
  const playerStats = useMemo(() => {
    const stats = [0, 1, 2, 3].map((seat) => ({
      seat: seat as PlayerSeat,
      wins: 0,
      zimos: 0,
      discarded: 0,
      instantsWon: 0,
      instantsPenalized: 0,
      maxFan: 0,
    }));

    for (const rec of matchSession.records) {
      if (rec.kind === 'win') {
        if (rec.handSnapshot) {
          const w = rec.handSnapshot.winnerSeat;
          stats[w].wins += 1;
          if (rec.handSnapshot.handInput.winMethod === 'zimo') {
            stats[w].zimos += 1;
          } else if (rec.handSnapshot.discarderSeat !== undefined) {
            stats[rec.handSnapshot.discarderSeat].discarded += 1;
          }
          const f = rec.handSnapshot.scoreResult.totalFanWithDealer;
          if (f > stats[w].maxFan) stats[w].maxFan = f;
        } else {
          // Quick fan win record: infer winner & payer from deltas
          const winnerIdx = rec.deltas.findIndex((d) => d > 0);
          if (winnerIdx >= 0) {
            stats[winnerIdx].wins += 1;
            const payers = rec.deltas.filter((d) => d < 0).length;
            if (payers >= 3) {
              stats[winnerIdx].zimos += 1;
            } else {
              const discIdx = rec.deltas.findIndex((d) => d < 0);
              if (discIdx >= 0) stats[discIdx].discarded += 1;
            }
          }
        }
      } else if (rec.kind === 'instant' && rec.instantSnapshot) {
        const actor = rec.instantSnapshot.actorSeat;
        if (rec.instantSnapshot.baseMultiplierPerOpponent > 0) {
          stats[actor].instantsWon += 1;
        } else {
          stats[actor].instantsPenalized += 1;
        }
      }
    }
    return stats;
  }, [matchSession.records]);

  const topWinner = useMemo(() => {
    const sorted = [...matchSession.players].sort((a, b) => b.balance - a.balance);
    return sorted[0];
  }, [matchSession.players]);

  const visibleRecords = useMemo(() => {
    if (filterKind === 'spectrum') {
      return matchSession.records.filter((r) => Boolean(r.handSnapshot));
    }
    return matchSession.records;
  }, [matchSession.records, filterKind]);

  const handleLoadRecordIntoCalculator = (rec: MatchRoundRecord) => {
    if (!rec.handSnapshot) return;
    setHandInput(JSON.parse(JSON.stringify(rec.handSnapshot.handInput)));
    router.push('/(tabs)/calculator');
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* 1. Match Overview & Big Winner Summary */}
      <View style={styles.heroCard}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.eyebrow}>本場戰績統計總覽</Text>
            <Text style={styles.heroTitle}>{matchSession.name}</Text>
          </View>
          <View style={styles.trophyBox}>
            <Text style={styles.trophyLabel}>目前大贏家</Text>
            <Text style={styles.trophyName}>
              {topWinner.name} ({topWinner.balance >= 0 ? `+$${topWinner.balance}` : `-$${Math.abs(topWinner.balance)}`})
            </Text>
          </View>
        </View>

        <View style={styles.statsTable}>
          <View style={styles.statsHeaderRow}>
            <Text style={[styles.statColPlayer, styles.statHeadText]}>玩家</Text>
            <Text style={[styles.statColNum, styles.statHeadText]}>食糊</Text>
            <Text style={[styles.statColNum, styles.statHeadText]}>自摸</Text>
            <Text style={[styles.statColNum, styles.statHeadText]}>出銃</Text>
            <Text style={[styles.statColNum, styles.statHeadText]}>最高番</Text>
            <Text style={[styles.statColBal, styles.statHeadText]}>累計銀碼</Text>
          </View>
          {matchSession.players.map((pl, idx) => {
            const st = playerStats[idx];
            const balCol =
              pl.balance > 0 ? '#53E69D' : pl.balance < 0 ? '#FF8888' : THEME.text;
            return (
              <View key={pl.seat} style={styles.statsDataRow}>
                <Text style={[styles.statColPlayer, styles.playerCellText]}>
                  {pl.name}
                </Text>
                <Text style={[styles.statColNum, styles.numCellText]}>{st.wins}</Text>
                <Text style={[styles.statColNum, styles.numCellText]}>{st.zimos}</Text>
                <Text style={[styles.statColNum, styles.numCellText]}>
                  {st.discarded}
                </Text>
                <Text style={[styles.statColNum, { color: THEME.gold, fontWeight: '800' }]}>
                  {st.maxFan > 0 ? `${st.maxFan}番` : '—'}
                </Text>
                <Text style={[styles.statColBal, { color: balCol, fontWeight: '900' }]}>
                  {pl.balance >= 0 ? `+$${pl.balance}` : `-$${Math.abs(pl.balance)}`}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      {/* 2. Complete Saved Hand Spectrums (牌譜庫) & Round History */}
      <View style={styles.panel}>
        <View style={styles.rowBetween}>
          <Text style={styles.panelTitle}>
            對局牌譜與完整流水（{visibleRecords.length} 筆）
          </Text>
          <View style={styles.filterGroup}>
            <Pressable
              style={[
                styles.filterBtn,
                filterKind === 'all' && styles.filterBtnActive,
              ]}
              onPress={() => setFilterKind('all')}
            >
              <Text
                style={[
                  styles.filterText,
                  filterKind === 'all' && styles.filterTextActive,
                ]}
              >
                全部紀錄
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.filterBtn,
                filterKind === 'spectrum' && styles.filterBtnActive,
              ]}
              onPress={() => setFilterKind('spectrum')}
            >
              <Text
                style={[
                  styles.filterText,
                  filterKind === 'spectrum' && styles.filterTextActive,
                ]}
              >
                17 張牌譜
              </Text>
            </Pressable>
          </View>
        </View>

        {visibleRecords.length === 0 ? (
          <Text style={styles.emptyText}>
            尚無符合條件的牌譜紀錄。於第一頁「開枱計分」使用影相自動計番或於「執牌計番」入數即可自動保存 17 張牌譜。
          </Text>
        ) : (
          <View style={styles.recordList}>
            {visibleRecords.map((rec) => (
              <View key={rec.id} style={styles.recordCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.recordTitle}>{rec.title}</Text>
                  <Text style={styles.recordTime}>
                    {WIND_LABELS[rec.roundWind]}圈・
                    {new Date(rec.timestamp).toLocaleTimeString('zh-HK', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
                <Text style={styles.recordSubtitle}>{rec.subtitle}</Text>

                {rec.handSnapshot && (
                  <View style={styles.spectrumBox}>
                    <HandSpectrumView
                      concealedTiles={rec.handSnapshot.handInput.concealedTiles}
                      melds={rec.handSnapshot.handInput.melds}
                      winningTile={rec.handSnapshot.handInput.winningTile}
                      flowers={rec.handSnapshot.handInput.flowers}
                      size="xs"
                    />
                    <Pressable
                      style={styles.reloadSpectrumBtn}
                      onPress={() => handleLoadRecordIntoCalculator(rec)}
                    >
                      <Text style={styles.reloadSpectrumText}>
                        載入執牌器重溫複算 →
                      </Text>
                    </Pressable>
                  </View>
                )}

                <View style={styles.deltaRow}>
                  {matchSession.players.map((pl, idx) => {
                    const d = rec.deltas[idx];
                    const col =
                      d > 0 ? '#53E69D' : d < 0 ? '#FF8888' : THEME.textSubtle;
                    return (
                      <View key={pl.seat} style={styles.deltaCell}>
                        <Text style={styles.deltaName}>{pl.name}</Text>
                        <Text style={[styles.deltaVal, { color: col }]}>
                          {d > 0 ? `+$${d}` : d < 0 ? `-$${Math.abs(d)}` : '$0'}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* 3. Archived Past Match Sessions */}
      {archivedSessions.length > 0 && (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>
            已封存歷史雀局（共 {archivedSessions.length} 場）
          </Text>
          {archivedSessions.map((sess) => (
            <View key={sess.id} style={styles.archiveCard}>
              <Text style={styles.recordTitle}>
                {sess.name}（共 {sess.records.length} 筆紀錄）
              </Text>
              <View style={styles.deltaRow}>
                {sess.players.map((pl) => (
                  <View key={pl.seat} style={styles.deltaCell}>
                    <Text style={styles.deltaName}>{pl.name}</Text>
                    <Text
                      style={[
                        styles.deltaVal,
                        { color: pl.balance >= 0 ? '#53E69D' : '#FF8888' },
                      ]}
                    >
                      {pl.balance >= 0 ? `+$${pl.balance}` : `-$${Math.abs(pl.balance)}`}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      )}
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
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  heroCard: {
    backgroundColor: THEME.bgCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    gap: 12,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.gold,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: THEME.text,
    marginTop: 2,
  },
  trophyBox: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: THEME.goldSoft,
    borderWidth: 1,
    borderColor: THEME.gold,
    alignItems: 'flex-end',
  },
  trophyLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.gold,
  },
  trophyName: {
    fontSize: 13,
    fontWeight: '900',
    color: THEME.text,
  },
  statsTable: {
    backgroundColor: THEME.bgInput,
    borderRadius: 11,
    padding: 10,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 6,
  },
  statsHeaderRow: {
    flexDirection: 'row',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
  },
  statsDataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  statHeadText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  statColPlayer: {
    flex: 1.3,
  },
  statColNum: {
    flex: 0.85,
    textAlign: 'center',
    fontSize: 12,
  },
  statColBal: {
    flex: 1.3,
    textAlign: 'right',
    fontSize: 13,
  },
  playerCellText: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.text,
  },
  numCellText: {
    color: THEME.text,
    fontWeight: '700',
  },
  panel: {
    backgroundColor: THEME.bgElevated,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 11,
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.text,
  },
  filterGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  filterBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  filterBtnActive: {
    borderColor: THEME.gold,
    backgroundColor: THEME.goldSoft,
  },
  filterText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  filterTextActive: {
    color: THEME.gold,
  },
  emptyText: {
    fontSize: 12,
    color: THEME.textMuted,
    lineHeight: 18,
  },
  recordList: {
    gap: 10,
  },
  recordCard: {
    backgroundColor: THEME.bgInput,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
  },
  recordTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.text,
  },
  recordTime: {
    fontSize: 11,
    color: THEME.textSubtle,
  },
  recordSubtitle: {
    fontSize: 12,
    color: THEME.gold,
    lineHeight: 17,
  },
  spectrumBox: {
    backgroundColor: THEME.bgElevated,
    borderRadius: 9,
    padding: 9,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 6,
  },
  reloadSpectrumBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: THEME.gold,
    backgroundColor: THEME.goldSoft,
  },
  reloadSpectrumText: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.gold,
  },
  deltaRow: {
    flexDirection: 'row',
    backgroundColor: THEME.bgElevated,
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 6,
  },
  deltaCell: {
    flex: 1,
    alignItems: 'center',
  },
  deltaName: {
    fontSize: 11,
    color: THEME.textMuted,
  },
  deltaVal: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  archiveCard: {
    padding: 11,
    borderRadius: 10,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
  },
});
