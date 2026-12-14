import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MahjongTile, TileSize } from '@/src/components/MahjongTile';
import { sortTiles } from '@/src/constants/tiles';
import { THEME } from '@/src/constants/theme';
import { FlowerId, Meld, TileId } from '@/src/types/mahjong';

interface HandSpectrumViewProps {
  concealedTiles: TileId[];
  melds?: Meld[];
  winningTile?: TileId | null;
  flowers?: FlowerId[];
  size?: TileSize;
  onPressConcealedTile?: (tile: TileId, index: number) => void;
  onPressMeld?: (meld: Meld) => void;
  onPressWinningTile?: () => void;
  onPressFlower?: (flower: FlowerId) => void;
  scrollable?: boolean;
}

const MELD_LABEL: Record<Meld['type'], string> = {
  chi: '上',
  pon: '碰',
  minkan: '明槓',
  ankan: '暗槓',
};

export function HandSpectrumView({
  concealedTiles,
  melds = [],
  winningTile = null,
  flowers = [],
  size = 'sm',
  onPressConcealedTile,
  onPressMeld,
  onPressWinningTile,
  onPressFlower,
  scrollable = true,
}: HandSpectrumViewProps) {
  const sortedConcealed = sortTiles(concealedTiles);
  const sortedFlowers = sortTiles(flowers);

  const inner = (
    <View style={styles.wrapper}>
      <View style={[styles.mainRow, !scrollable && styles.mainRowWrapped]}>
        {/* Declared Melds */}
        {melds.map((meld) => (
          <View key={meld.id} style={styles.meldGroup}>
            <View style={styles.tilesCluster}>
              {meld.tiles.map((t, idx) => {
                const isAnkanSide =
                  meld.type === 'ankan' && (idx === 0 || idx === meld.tiles.length - 1);
                return (
                  <MahjongTile
                    key={`${meld.id}_${idx}`}
                    tile={t}
                    size={size}
                    faceDown={isAnkanSide}
                    onPress={onPressMeld ? () => onPressMeld(meld) : undefined}
                  />
                );
              })}
            </View>
            <Text style={styles.groupTag}>{MELD_LABEL[meld.type]}</Text>
          </View>
        ))}

        {/* Concealed Hand Tiles */}
        {sortedConcealed.length > 0 ? (
          <View style={styles.concealedGroup}>
            <View style={styles.tilesCluster}>
              {sortedConcealed.map((t, idx) => (
                <MahjongTile
                  key={`conc_${t}_${idx}`}
                  tile={t}
                  size={size}
                  onPress={
                    onPressConcealedTile ? () => onPressConcealedTile(t, idx) : undefined
                  }
                />
              ))}
            </View>
            <Text style={styles.groupTag}>暗手牌 ({sortedConcealed.length})</Text>
          </View>
        ) : null}

        {/* Winning Tile */}
        {winningTile ? (
          <View style={styles.winGroup}>
            <MahjongTile
              tile={winningTile}
              size={size}
              highlighted
              badgeText="糊"
              onPress={onPressWinningTile}
            />
            <Text style={[styles.groupTag, { color: THEME.gold }]}>食糊張</Text>
          </View>
        ) : null}
      </View>

      {/* Flowers Row */}
      {sortedFlowers.length > 0 ? (
        <View style={styles.flowerRow}>
          <Text style={styles.flowerLabel}>花牌：</Text>
          <View style={styles.tilesCluster}>
            {sortedFlowers.map((f, idx) => (
              <MahjongTile
                key={`fl_${f}_${idx}`}
                tile={f}
                size="xs"
                onPress={onPressFlower ? () => onPressFlower(f) : undefined}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );

  if (!scrollable) return inner;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}
    >
      {inner}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingVertical: 6,
  },
  wrapper: {
    gap: 8,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    flexWrap: 'nowrap',
    gap: 10,
  },
  mainRowWrapped: {
    flexWrap: 'wrap',
  },
  meldGroup: {
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingTop: 5,
    paddingBottom: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: THEME.border,
  },
  concealedGroup: {
    alignItems: 'center',
    paddingTop: 5,
    paddingBottom: 3,
  },
  winGroup: {
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingTop: 5,
    paddingBottom: 3,
    borderRadius: 8,
    backgroundColor: THEME.goldSoft,
    borderWidth: 1,
    borderColor: 'rgba(224, 177, 83, 0.4)',
  },
  tilesCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  groupTag: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  flowerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flowerLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.gold,
  },
});
