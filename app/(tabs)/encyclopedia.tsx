import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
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
import { THEME } from '@/src/constants/theme';
import { FAN_CATEGORIES, NEXUS_FAN_TABLE } from '@/src/data/nexusFanTable';
import { useAppStore } from '@/src/store/AppContext';
import { FanCategory, NexusFanEntry } from '@/src/types/mahjong';

type ViewMode = 'encyclopedia' | 'pdf_table';

const PAGE_SIZE = 20;

const PDF_COL_TITLES: Record<number, string> = {
  1: '第一欄：門清・叮摸・花字・莊響',
  2: '第二欄：相逢・龍・步步高(V)・般高',
  3: '第三欄：對對・暗刻・同刻・連刻',
  4: '第四欄：四喜三元・么九・門齊・一色・四歸',
  5: '第五欄：嚦咕・連對・不搭・十三么・天地求人',
  6: '附表：即時底數獎罰（暗槓・圍骰・追三追四）',
};

export default function EncyclopediaScreen() {
  const router = useRouter();
  const { loadExampleIntoCalculator } = useAppStore();

  const [viewMode, setViewMode] = useState<ViewMode>('encyclopedia');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'全部' | FanCategory>('全部');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [expandedSpectrumIds, setExpandedSpectrumIds] = useState<Record<string, boolean>>({});
  const [activeEntry, setActiveEntry] = useState<NexusFanEntry | null>(null);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return NEXUS_FAN_TABLE.filter((item) => {
      if (selectedCategory !== '全部' && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.fanDisplay.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.rulesDetail.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedCategory]);

  const pagedEntries = useMemo(
    () => filteredEntries.slice(0, visibleCount),
    [filteredEntries, visibleCount]
  );

  const pdfGroupedColumns = useMemo(() => {
    return ([1, 2, 3, 4, 5, 6] as const).map((col) => ({
      col,
      title: PDF_COL_TITLES[col],
      rows: NEXUS_FAN_TABLE.filter((e) => e.pdfColumn === col).sort(
        (a, b) => a.pdfRowOrder - b.pdfRowOrder
      ),
    }));
  }, []);

  const handleSelectCategory = (cat: '全部' | FanCategory) => {
    setSelectedCategory(cat);
    setVisibleCount(PAGE_SIZE);
  };

  const handleChangeSearch = (txt: string) => {
    setSearchQuery(txt);
    setVisibleCount(PAGE_SIZE);
  };

  const handleTryInCalculator = (entry: NexusFanEntry) => {
    if (!entry.example) return;
    loadExampleIntoCalculator(entry.example);
    setActiveEntry(null);
    router.push('/(tabs)/calculator');
  };

  return (
    <View style={styles.screen}>
      {/* Top Controls: View Switcher + Search + Category Strip */}
      <View style={styles.topControls}>
        <View style={styles.modeSwitchBar}>
          <Pressable
            style={[
              styles.modeSwitchBtn,
              viewMode === 'encyclopedia' && styles.modeSwitchBtnActive,
            ]}
            onPress={() => setViewMode('encyclopedia')}
          >
            <Text
              style={[
                styles.modeSwitchText,
                viewMode === 'encyclopedia' && styles.modeSwitchTextActive,
              ]}
            >
              牌譜圖鑑（{NEXUS_FAN_TABLE.length}項）
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.modeSwitchBtn,
              viewMode === 'pdf_table' && styles.modeSwitchBtnActive,
            ]}
            onPress={() => setViewMode('pdf_table')}
          >
            <Text
              style={[
                styles.modeSwitchText,
                viewMode === 'pdf_table' && styles.modeSwitchTextActive,
              ]}
            >
              原版 NEXUS 番表速查
            </Text>
          </Pressable>
        </View>

        {viewMode === 'encyclopedia' && (
          <>
            <TextInput
              style={styles.searchInput}
              placeholder="搜尋番種名稱、番數或規則（如：跳V、雙龍袍、嚦咕、四歸、追四）"
              placeholderTextColor={THEME.textSubtle}
              value={searchQuery}
              onChangeText={handleChangeSearch}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.catScroll}
              contentContainerStyle={styles.catStrip}
            >
              {(['全部', ...FAN_CATEGORIES] as const).map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <Pressable
                    key={cat}
                    style={[styles.catChip, active && styles.catChipActive]}
                    onPress={() => handleSelectCategory(cat)}
                  >
                    <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        )}
      </View>

      {/* Main Scrollable Content */}
      {viewMode === 'encyclopedia' ? (
        <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.listContent}>
          <Text style={styles.resultCountText}>
            共找到 {filteredEntries.length} 項番種（點擊卡片可查看完整細則與牌譜）
          </Text>

          {pagedEntries.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>找不到符合「{searchQuery}」的 NEXUS 台牌番種</Text>
            </View>
          ) : (
            pagedEntries.map((item, idx) => {
              // Auto-show visual tiles for the first 8 items or whenever user expands
              const showTiles = idx < 8 || Boolean(expandedSpectrumIds[item.id]);
              return (
                <Pressable
                  key={item.id}
                  style={styles.fanCard}
                  onPress={() => setActiveEntry(item)}
                >
                  <View style={styles.cardHeader}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.titleRow}>
                        <Text style={styles.fanName}>{item.name}</Text>
                        <Text style={styles.categoryTag}>{item.category}</Text>
                      </View>
                      <Text style={styles.fanSummary}>{item.summary}</Text>
                    </View>
                    <View style={styles.fanBadgeBox}>
                      <Text style={styles.fanBadgeNumber}>{item.fanDisplay}</Text>
                      {item.baseFan !== null && <Text style={styles.fanBadgeUnit}>番</Text>}
                    </View>
                  </View>

                  {item.example ? (
                    <View style={styles.exampleBox}>
                      {showTiles ? (
                        <HandSpectrumView
                          concealedTiles={item.example.concealedTiles}
                          melds={item.example.melds}
                          winningTile={item.example.winningTile}
                          flowers={item.example.flowers}
                          size="xs"
                          scrollable={false}
                        />
                      ) : (
                        <Pressable
                          style={styles.expandSpectrumBtn}
                          onPress={() =>
                            setExpandedSpectrumIds((prev) => ({
                              ...prev,
                              [item.id]: true,
                            }))
                          }
                        >
                          <Text style={styles.expandSpectrumText}>展開 17 張麻雀牌譜圖例</Text>
                        </Pressable>
                      )}
                      <View style={styles.exampleFooter}>
                        <Text style={styles.exampleCaption} numberOfLines={2}>
                          牌譜：{item.example.caption}
                        </Text>
                        <Pressable
                          style={styles.tryBtn}
                          onPress={() => handleTryInCalculator(item)}
                        >
                          <Text style={styles.tryBtnText}>試算此牌譜 →</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.detailPreviewText}>{item.rulesDetail}</Text>
                  )}
                </Pressable>
              );
            })
          )}

          {visibleCount < filteredEntries.length && (
            <Pressable
              style={styles.loadMoreBtn}
              onPress={() => setVisibleCount((c) => c + PAGE_SIZE)}
            >
              <Text style={styles.loadMoreBtnText}>
                載入更多番種（尚有 {filteredEntries.length - visibleCount} 項）
              </Text>
            </Pressable>
          )}
        </ScrollView>
      ) : (
        <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.tableScrollContent}>
          <Text style={styles.pdfIntroNote}>
            完整對照 NEXUS 台牌番表（點擊任何一行可查看詳細規則與 17 張牌譜圖例）：
          </Text>
          {pdfGroupedColumns.map((group) => (
            <View key={group.col} style={styles.tableSection}>
              <Text style={styles.tableSectionTitle}>{group.title}</Text>
              <View style={styles.twoColGrid}>
                {group.rows.map((row) => (
                  <Pressable
                    key={row.id}
                    style={[
                      styles.tableCell,
                      group.col === 6 && styles.tableCellFullWidth,
                    ]}
                    onPress={() => setActiveEntry(row)}
                  >
                    <Text style={styles.tableCellName}>{row.name}</Text>
                    <Text style={styles.tableCellFan}>{row.fanDisplay}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      )}

      {/* Detail & Spectrum Modal */}
      <Modal
        visible={Boolean(activeEntry)}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveEntry(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setActiveEntry(null)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {activeEntry && (
              <ScrollView contentContainerStyle={{ gap: 12 }}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.categoryTag}>{activeEntry.category}</Text>
                    <Text style={styles.modalTitle}>{activeEntry.name}</Text>
                  </View>
                  <View style={styles.fanBadgeBox}>
                    <Text style={styles.fanBadgeNumber}>{activeEntry.fanDisplay}</Text>
                    {activeEntry.baseFan !== null && (
                      <Text style={styles.fanBadgeUnit}>番</Text>
                    )}
                  </View>
                </View>

                <Text style={styles.modalSummary}>{activeEntry.summary}</Text>

                <View style={styles.ruleDetailBox}>
                  <Text style={styles.ruleDetailHeading}>計番細則與明暗條件</Text>
                  <Text style={styles.ruleDetailBody}>{activeEntry.rulesDetail}</Text>
                </View>

                {activeEntry.example && (
                  <View style={styles.exampleBox}>
                    <Text style={styles.ruleDetailHeading}>17 張台牌牌譜圖例</Text>
                    <HandSpectrumView
                      concealedTiles={activeEntry.example.concealedTiles}
                      melds={activeEntry.example.melds}
                      winningTile={activeEntry.example.winningTile}
                      flowers={activeEntry.example.flowers}
                      size="sm"
                    />
                    <Text style={styles.exampleCaption}>
                      {activeEntry.example.caption}
                    </Text>
                    <Pressable
                      style={styles.modalPrimaryBtn}
                      onPress={() => handleTryInCalculator(activeEntry)}
                    >
                      <Text style={styles.modalPrimaryBtnText}>
                        一鍵載入計番器試算此牌譜 →
                      </Text>
                    </Pressable>
                  </View>
                )}

                <Pressable
                  style={styles.modalCloseBtn}
                  onPress={() => setActiveEntry(null)}
                >
                  <Text style={styles.modalCloseBtnText}>關閉</Text>
                </Pressable>
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: THEME.bg,
  },
  bodyScroll: {
    flex: 1,
  },
  topControls: {
    backgroundColor: THEME.bgElevated,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
    gap: 9,
  },
  modeSwitchBar: {
    flexDirection: 'row',
    backgroundColor: THEME.bgInput,
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  modeSwitchBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
  },
  modeSwitchBtnActive: {
    backgroundColor: THEME.gold,
  },
  modeSwitchText: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.textMuted,
  },
  modeSwitchTextActive: {
    color: '#191306',
  },
  searchInput: {
    backgroundColor: THEME.bgInput,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: THEME.text,
  },
  catScroll: {
    flexGrow: 0,
  },
  catStrip: {
    gap: 7,
  },
  catChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  catChipActive: {
    backgroundColor: THEME.jadeSoft,
    borderColor: THEME.jade,
  },
  catChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  catChipTextActive: {
    color: THEME.text,
  },
  resultCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textSubtle,
  },
  listContent: {
    padding: 14,
    paddingBottom: 32,
    gap: 12,
  },
  fanCard: {
    backgroundColor: THEME.bgElevated,
    borderRadius: 13,
    padding: 13,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 9,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  fanName: {
    fontSize: 16,
    fontWeight: '900',
    color: THEME.text,
  },
  categoryTag: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.gold,
    backgroundColor: THEME.goldSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    alignSelf: 'flex-start',
  },
  fanSummary: {
    fontSize: 12,
    color: THEME.textMuted,
    marginTop: 4,
    lineHeight: 17,
  },
  fanBadgeBox: {
    minWidth: 54,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fanBadgeNumber: {
    fontSize: 16,
    fontWeight: '900',
    color: THEME.gold,
  },
  fanBadgeUnit: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  exampleBox: {
    backgroundColor: THEME.bgInput,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 6,
  },
  expandSpectrumBtn: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 7,
    backgroundColor: THEME.bgElevated,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    alignSelf: 'flex-start',
  },
  expandSpectrumText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.gold,
  },
  exampleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  exampleCaption: {
    flex: 1,
    fontSize: 11,
    color: THEME.textMuted,
  },
  tryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: THEME.bgCard,
    borderWidth: 1,
    borderColor: THEME.gold,
  },
  tryBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.gold,
  },
  detailPreviewText: {
    fontSize: 11,
    color: THEME.textSubtle,
    lineHeight: 16,
  },
  loadMoreBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: THEME.bgCard,
    borderWidth: 1,
    borderColor: THEME.gold,
    alignItems: 'center',
  },
  loadMoreBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.gold,
  },
  emptyBox: {
    padding: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: THEME.textMuted,
  },
  tableScrollContent: {
    padding: 14,
    paddingBottom: 36,
    gap: 14,
  },
  pdfIntroNote: {
    fontSize: 12,
    color: THEME.textMuted,
  },
  tableSection: {
    backgroundColor: THEME.bgElevated,
    borderRadius: 13,
    padding: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 9,
  },
  tableSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.gold,
  },
  twoColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  tableCell: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.bgInput,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  tableCellFullWidth: {
    width: '100%',
  },
  tableCellName: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.text,
    flexShrink: 1,
  },
  tableCellFan: {
    fontSize: 13,
    fontWeight: '900',
    color: THEME.gold,
    marginLeft: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    maxHeight: '85%',
    backgroundColor: THEME.bgElevated,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.gold,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: THEME.text,
    marginTop: 4,
  },
  modalSummary: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.text,
    lineHeight: 19,
  },
  ruleDetailBox: {
    padding: 11,
    borderRadius: 10,
    backgroundColor: THEME.bgCard,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 5,
  },
  ruleDetailHeading: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.gold,
  },
  ruleDetailBody: {
    fontSize: 12,
    color: THEME.textMuted,
    lineHeight: 18,
  },
  modalPrimaryBtn: {
    marginTop: 4,
    backgroundColor: THEME.gold,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: 'center',
  },
  modalPrimaryBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#191306',
  },
  modalCloseBtn: {
    paddingVertical: 10,
    borderRadius: 9,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    alignItems: 'center',
  },
  modalCloseBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textMuted,
  },
});
