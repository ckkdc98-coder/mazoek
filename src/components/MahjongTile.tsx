import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TILE_META_MAP } from '@/src/constants/tiles';
import { THEME } from '@/src/constants/theme';
import { AnyTileId } from '@/src/types/mahjong';

export type TileSize = 'xs' | 'sm' | 'md' | 'lg';

interface MahjongTileProps {
  tile: AnyTileId;
  size?: TileSize;
  selected?: boolean;
  highlighted?: boolean; // e.g., winning tile badge
  faceDown?: boolean;    // e.g., ankan side tiles
  badgeText?: string;
  disabled?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
}

const SIZE_DIMS: Record<TileSize, { w: number; h: number; topFont: number; botFont: number; radius: number }> = {
  xs: { w: 28, h: 38, topFont: 13, botFont: 9, radius: 5 },
  sm: { w: 34, h: 47, topFont: 16, botFont: 11, radius: 6 },
  md: { w: 42, h: 58, topFont: 19, botFont: 13, radius: 7 },
  lg: { w: 50, h: 68, topFont: 23, botFont: 15, radius: 8 },
};

function getGlyphColor(colorKey: string): string {
  switch (colorKey) {
    case 'crimson':
      return THEME.glyphCrimson;
    case 'jade':
      return THEME.glyphJade;
    case 'cobalt':
      return THEME.glyphCobalt;
    case 'gold':
      return THEME.glyphGold;
    case 'plum':
      return THEME.glyphPlum;
    default:
      return THEME.glyphInk;
  }
}

export function MahjongTile({
  tile,
  size = 'md',
  selected = false,
  highlighted = false,
  faceDown = false,
  badgeText,
  disabled = false,
  onPress,
  onLongPress,
}: MahjongTileProps) {
  const dims = SIZE_DIMS[size];
  const meta = TILE_META_MAP[tile];
  const glyphColor = getGlyphColor(meta.color);

  const content = faceDown ? (
    <View
      style={[
        styles.tileBack,
        {
          width: dims.w,
          height: dims.h,
          borderRadius: dims.radius,
        },
      ]}
    >
      <View style={styles.tileBackInner} />
    </View>
  ) : (
    <View
      style={[
        styles.tileOuter,
        {
          width: dims.w,
          height: dims.h,
          borderRadius: dims.radius,
        },
        selected && styles.tileSelected,
        highlighted && styles.tileHighlighted,
        disabled && styles.tileDisabled,
      ]}
    >
      {/* Top 3D ivory sheen */}
      <View
        style={[
          styles.tileFace,
          {
            borderRadius: dims.radius - 1,
          },
        ]}
      >
        {tile === 'dw' ? (
          // Classic 白板 cobalt blue double-border frame
          <View
            style={[
              styles.baiBanFrame,
              {
                width: dims.w * 0.64,
                height: dims.h * 0.66,
              },
            ]}
          >
            <View style={styles.baiBanInner} />
          </View>
        ) : meta.suit === 'p' ? (
          // 筒子: circle emblem + number & 筒
          <View style={styles.centerCol}>
            <View
              style={[
                styles.pinCircle,
                {
                  width: dims.topFont + 4,
                  height: dims.topFont + 4,
                  borderRadius: (dims.topFont + 4) / 2,
                  borderColor: meta.value === 1 || meta.value === 5 ? THEME.glyphCrimson : THEME.glyphCobalt,
                },
              ]}
            >
              <Text
                style={[
                  styles.pinNumber,
                  {
                    fontSize: dims.botFont,
                    color: meta.value === 1 || meta.value === 5 ? THEME.glyphCrimson : THEME.glyphCobalt,
                  },
                ]}
              >
                {meta.value}
              </Text>
            </View>
            <Text
              style={[
                styles.subGlyph,
                { fontSize: dims.botFont, color: THEME.glyphCobalt },
              ]}
            >
              筒
            </Text>
          </View>
        ) : meta.suit === 'f' ? (
          // 花牌: corner seat number + flower character
          <View style={styles.flowerContainer}>
            <Text style={[styles.flowerNumber, { fontSize: Math.max(9, dims.botFont - 1), color: glyphColor }]}>
              {meta.glyphBottom}
            </Text>
            <Text style={[styles.mainGlyph, { fontSize: dims.topFont, color: glyphColor }]}>
              {meta.glyphTop}
            </Text>
          </View>
        ) : meta.glyphBottom ? (
          // 萬子 / 索子
          <View style={styles.centerCol}>
            <Text
              style={[
                styles.mainGlyph,
                {
                  fontSize: dims.topFont - 1,
                  lineHeight: dims.topFont + 1,
                  color: meta.suit === 'm' ? THEME.glyphInk : glyphColor,
                },
              ]}
            >
              {meta.glyphTop}
            </Text>
            <Text
              style={[
                styles.subGlyph,
                {
                  fontSize: dims.botFont,
                  lineHeight: dims.botFont + 2,
                  color: meta.suit === 'm' ? THEME.glyphCrimson : glyphColor,
                },
              ]}
            >
              {meta.glyphBottom}
            </Text>
          </View>
        ) : (
          // 東南西北中發
          <Text
            style={[
              styles.honorGlyph,
              {
                fontSize: dims.topFont + 2,
                color: glyphColor,
              },
            ]}
          >
            {meta.glyphTop}
          </Text>
        )}
      </View>

      {badgeText ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badgeText}</Text>
        </View>
      ) : null}
    </View>
  );

  if (!onPress && !onLongPress) {
    return content;
  }

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [pressed && !disabled ? styles.pressed : undefined]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tileOuter: {
    backgroundColor: THEME.tileEdge,
    paddingBottom: 3,
    borderWidth: 1,
    borderColor: '#C5B89E',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 2,
    elevation: 3,
  },
  tileFace: {
    flex: 1,
    backgroundColor: THEME.tileFace,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: THEME.tileFaceHighlight,
  },
  tileBack: {
    backgroundColor: THEME.tileBackBorder,
    paddingBottom: 3,
    borderWidth: 1,
    borderColor: '#0D3B28',
  },
  tileBackInner: {
    flex: 1,
    margin: 2,
    borderRadius: 4,
    backgroundColor: THEME.tileBack,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  tileSelected: {
    borderColor: THEME.gold,
    borderWidth: 2,
    transform: [{ translateY: -4 }],
  },
  tileHighlighted: {
    borderColor: THEME.gold,
    borderWidth: 2,
    shadowColor: THEME.gold,
    shadowOpacity: 0.5,
    shadowRadius: 4,
  },
  tileDisabled: {
    opacity: 0.36,
  },
  pressed: {
    transform: [{ scale: 0.95 }],
  },
  centerCol: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainGlyph: {
    fontWeight: '800',
  },
  subGlyph: {
    fontWeight: '800',
    marginTop: 1,
  },
  honorGlyph: {
    fontWeight: '900',
  },
  baiBanFrame: {
    borderWidth: 2,
    borderColor: THEME.glyphCobalt,
    borderRadius: 3,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  baiBanInner: {
    flex: 1,
    alignSelf: 'stretch',
    borderWidth: 1,
    borderColor: THEME.glyphCobalt,
    borderRadius: 1,
  },
  pinCircle: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(26, 86, 158, 0.08)',
  },
  pinNumber: {
    fontWeight: '900',
  },
  flowerContainer: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flowerNumber: {
    position: 'absolute',
    top: 1,
    right: 3,
    fontWeight: '800',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -5,
    backgroundColor: THEME.gold,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#181307',
  },
});
