import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { HandSpectrumView } from '@/src/components/HandSpectrumView';
import { WIND_LABELS } from '@/src/constants/tiles';
import { THEME } from '@/src/constants/theme';
import { INSTANT_EVENT_META } from '@/src/engine/payoutCalculator';
import { useAppStore } from '@/src/store/AppContext';
import { InstantEventType, MatchRoundRecord, PlayerSeat } from '@/src/types/mahjong';

const SEAT_WINDS = ['東位', '南位', '西位', '北位'];

export default function MatchRecordsScreen() {
  const router = useRouter();
  const {
    matchSession,
    archivedSessions,
    setHandInput,
    updatePlayerName,
    recordInstantEventToMatch,
    recordDrawRoundToMatch,
    undoLastMatchRecord,
    startNewMatchSession,
  } = useAppStore();

  const [instantActor, setInstantActor] = useState<PlayerSeat>(0);
  const [onlySpectrums, setOnlySpectrums] = useState(false);
  const [editingPlayerSeat, setEditingPlayerSeat] = useState<PlayerSeat | null>(null);
  const [tempPlayerName, setTempPlayerName] = useState('');

  const visibleRecords = onlySpectrums
    ? matchSession.records.filter((r) => r.kind === 'win')
    : matchSession.records;

  const handleLoadRecordIntoCalculator = (rec: MatchRoundRecord) => {
    if (!rec.handSnapshot) return;
    setHandInput(JSON.parse(JSON.stringify(rec.handSnapshot.handInput)));
    router.push('/(tabs)');
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* 1. Table Header & 4-Player Live Scoreboard */}
      <View style={styles.scoreboardCard}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.sessionTitle}>{matchSession.name}</Text>
            <Text style={styles.sessionMeta}>
              {WIND_LABELS[matchSession.roundWind]}風圈・${matchSession.config.baseAmount}底 / ${matchSession.config.fanAmount}番・莊番{' '}
              {1 + 2 * matchSession.dealerStreak}番
            </Text>
          </View>
          <View style={styles.topActionRow}>
            <Pressable style={styles.ghostSmallBtn} onPress={recordDrawRoundToMatch}>
              <Text style={styles.ghostSmallText}>臭局連莊</Text>
            </Pressable>
            <Pressable
              style={styles.ghostSmallBtn}
              onPress={() => startNewMatchSession()}
            >
              <Text style={styles.ghostSmallText}>開新局</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.playerGrid}>
          {matchSession.players.map((pl) => {
            const isDealer = matchSession.dealerSeat === pl.seat;
            const balColor =
              pl.balance > 0 ? '#53E69D' : pl.balance < 0 ? '#FF8888' : THEME.text;
            return (
              <Pressable
                key={pl.seat}
                style={[styles.playerCard, isDealer && styles.playerCardDealer]}
                onPress={() => {
                  setEditingPlayerSeat(pl.seat);
                  setTempPlayerName(pl.name);
                }}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.seatTag}>{SEAT_WINDS[pl.seat]}</Text>
                  {isDealer && (
                    <Text style={styles.dealerBadge}>
                      莊{matchSession.dealerStreak > 0 ? ` 連${matchSession.dealerStreak}` : ''}
                    </Text>
                  )}
                </View>
                <Text style={styles.playerName}>{pl.name}</Text>
                <Text style={[styles.playerBalance, { color: balColor }]}>
                  {pl.balance >= 0 ? `+$${pl.balance}` : `-$${Math.abs(pl.balance)}`}
                </Text>
                <Text style={styles.editHint}>點擊改名</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 2. NEXUS Instant Base-Unit Bonuses & Penalties (暗槓 / 圍骰 / 追三 / 追四) */}
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>NEXUS 即時底數獎罰（按每門 ${matchSession.config.baseAmount} 底計）</Text>
        <View style={styles.actorRow}>
          <Text style={styles.actorLabel}>當事玩家：</Text>
          {matchSession.players.map((pl) => (
            <Pressable
              key={`act_${pl.seat}`}
              style={[
                styles.actorChip,
                instantActor === pl.seat && styles.actorChipActive,
              ]}
              onPress={() => setInstantActor(pl.seat)}
            >
              <Text
                style={[
                  styles.actorChipText,
                  instantActor === pl.seat && styles.actorChipTextActive,
                ]}
              >
                {pl.name}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.instantBtnGrid}>
          {(
            [
              'ankan',
              'weisai',
              'zhuisan',
              'zhuisi_terminal',
              'zhuisi_middle',
            ] as InstantEventType[]
          ).map((evKey) => {
            const meta = INSTANT_EVENT_META[evKey];
            const isReward = meta.signedBasePerOpponent > 0;
            const totalEffect =
              meta.signedBasePerOpponent * 3 * matchSession.config.baseAmount;
            return (
              <Pressable
                key={evKey}
                style={[
                  styles.instantActionBtn,
                  isReward ? styles.instantRewardBtn : styles.instantPenaltyBtn,
                ]}
                onPress={() => recordInstantEventToMatch(evKey, instantActor)}
              >
                <Text style={styles.instantBtnTitle}>{meta.title}</Text>
                <Text style={styles.instantBtnSub}>
                  {meta.ruleText}（{totalEffect >= 0 ? `+$${totalEffect}` : `-$${Math.abs(totalEffect)}`}）
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 3. Round-by-Round Hand Spectrums (牌譜) & Transaction Log */}
      <View style={styles.panel}>
        <View style={styles.rowBetween}>
          <Text style={styles.panelTitle}>
            對局牌譜與流水（共 {matchSession.records.length} 筆）
          </Text>
          <View style={styles.topActionRow}>
            <Pressable
              style={[styles.filterBtn, onlySpectrums && styles.filterBtnActive]}
              onPress={() => setOnlySpectrums((v) => !v)}
            >
              <Text style={[styles.filterBtnText, onlySpectrums && styles.filterBtnTextActive]}>
                {onlySpectrums ? '顯示全部' : '只睇牌譜'}
              </Text>
            </Pressable>
            {matchSession.records.length > 0 && (
              <Pressable style={styles.undoBtn} onPress={undoLastMatchRecord}>
                <Text style={styles.undoBtnText}>復原上筆</Text>
              </Pressable>
            )}
          </View>
        </View>

        {visibleRecords.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              尚無紀錄。可於「計番計錢」頁面食糊後一鍵儲存牌譜，或使用上方即時底數獎罰按鈕。
            </Text>
          </View>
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

                {/* Saved 17-tile Mahjong Hand Spectrum */}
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
                      <Text style={styles.reloadSpectrumText}>載入計番器重溫此牌譜 →</Text>
                    </Pressable>
                  </View>
                )}

                {/* 4-Player Money Deltas */}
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

      {/* Archived Sessions */}
      {archivedSessions.length > 0 && (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>已封存歷史雀局（{archivedSessions.length} 場）</Text>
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

      {/* Rename Player Modal */}
      <Modal
        visible={editingPlayerSeat !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingPlayerSeat(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setEditingPlayerSeat(null)}
        >
          <Pressable style={styles.modalBox} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.panelTitle}>
              更改{editingPlayerSeat !== null ? SEAT_WINDS[editingPlayerSeat] : ''}玩家名稱
            </Text>
            <TextInput
              style={styles.nameInput}
              value={tempPlayerName}
              onChangeText={setTempPlayerName}
              placeholder="輸入玩家名稱"
              placeholderTextColor={THEME.textSubtle}
              autoFocus
            />
            <View style={styles.modalBtnRow}>
              <Pressable
                style={styles.ghostSmallBtn}
                onPress={() => setEditingPlayerSeat(null)}
              >
                <Text style={styles.ghostSmallText}>取消</Text>
              </Pressable>
              <Pressable
                style={styles.saveNameBtn}
                onPress={() => {
                  if (editingPlayerSeat !== null) {
                    updatePlayerName(editingPlayerSeat, tempPlayerName);
                  }
                  setEditingPlayerSeat(null);
                }}
              >
                <Text style={styles.saveNameBtnText}>儲存</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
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
  scoreboardCard: {
    backgroundColor: THEME.bgCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  sessionTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: THEME.text,
  },
  sessionMeta: {
    fontSize: 11,
    color: THEME.gold,
    fontWeight: '700',
    marginTop: 2,
  },
  topActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  ghostSmallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
  },
  ghostSmallText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.text,
  },
  playerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  playerCard: {
    width: '48.3%',
    backgroundColor: THEME.bgInput,
    borderRadius: 11,
    padding: 11,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 3,
  },
  playerCardDealer: {
    borderColor: THEME.gold,
    backgroundColor: 'rgba(224, 177, 83, 0.09)',
  },
  seatTag: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  dealerBadge: {
    fontSize: 10,
    fontWeight: '900',
    color: '#191306',
    backgroundColor: THEME.gold,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
  },
  playerName: {
    fontSize: 16,
    fontWeight: '800',
    color: THEME.text,
    marginTop: 2,
  },
  playerBalance: {
    fontSize: 20,
    fontWeight: '900',
  },
  editHint: {
    fontSize: 10,
    color: THEME.textSubtle,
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
  actorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
  },
  actorLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  actorChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  actorChipActive: {
    borderColor: THEME.gold,
    backgroundColor: THEME.goldSoft,
  },
  actorChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  actorChipTextActive: {
    color: THEME.gold,
    fontWeight: '800',
  },
  instantBtnGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  instantActionBtn: {
    width: '48.5%',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 2,
  },
  instantRewardBtn: {
    backgroundColor: THEME.jadeSoft,
    borderColor: THEME.jade,
  },
  instantPenaltyBtn: {
    backgroundColor: THEME.crimsonSoft,
    borderColor: THEME.crimson,
  },
  instantBtnTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.text,
  },
  instantBtnSub: {
    fontSize: 11,
    color: THEME.textMuted,
  },
  filterBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    backgroundColor: THEME.bgInput,
  },
  filterBtnActive: {
    borderColor: THEME.gold,
    backgroundColor: THEME.goldSoft,
  },
  filterBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  filterBtnTextActive: {
    color: THEME.gold,
  },
  undoBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: THEME.crimsonSoft,
    borderWidth: 1,
    borderColor: 'rgba(223,74,74,0.45)',
  },
  undoBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FF9E9E',
  },
  emptyBox: {
    padding: 18,
    borderRadius: 10,
    backgroundColor: THEME.bgInput,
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'center',
    padding: 24,
  },
  modalBox: {
    backgroundColor: THEME.bgElevated,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.gold,
    gap: 12,
  },
  nameInput: {
    backgroundColor: THEME.bgInput,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
    color: THEME.text,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 9,
  },
  saveNameBtn: {
    backgroundColor: THEME.gold,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  saveNameBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#191306',
  },
});
