import { AnyTileId, FlowerId, Meld, MeldType, NumberSuit, Suit, TileId, WindIndex } from '@/src/types/mahjong';

export interface TileMeta {
  id: AnyTileId;
  suit: Suit;
  value: number; // 1..9 for m/p/s, 1..4 for winds (東南西北), 1..3 for dragons (中發白), 1..8 for flowers
  label: string;
  shortLabel: string;
  glyphTop: string;
  glyphBottom?: string;
  color: 'crimson' | 'jade' | 'cobalt' | 'ink' | 'gold' | 'plum';
  flowerSeat?: WindIndex;
  isHonor: boolean;
  isTerminal: boolean;
  isTerminalOrHonor: boolean;
}

const CN_NUMS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

const buildSuitTiles = (
  suit: NumberSuit,
  suffix: string,
  color: TileMeta['color']
): TileMeta[] => {
  const list: TileMeta[] = [];
  for (let v = 1; v <= 9; v++) {
    const id = `${suit}${v}` as TileId;
    const isTerminal = v === 1 || v === 9;
    list.push({
      id,
      suit,
      value: v,
      label: `${CN_NUMS[v]}${suffix}`,
      shortLabel: `${v}${suffix}`,
      glyphTop: suit === 'm' ? CN_NUMS[v] : `${v}`,
      glyphBottom: suffix,
      color: suit === 's' && (v === 2 || v === 3 || v === 4 || v === 6 || v === 8)
        ? 'jade'
        : suit === 's'
          ? 'crimson'
          : color,
      isHonor: false,
      isTerminal,
      isTerminalOrHonor: isTerminal,
    });
  }
  return list;
};

export const ALL_PLAY_TILES: TileMeta[] = [
  ...buildSuitTiles('m', '萬', 'crimson'),
  ...buildSuitTiles('p', '筒', 'cobalt'),
  ...buildSuitTiles('s', '索', 'jade'),
  {
    id: 'we', suit: 'w', value: 1, label: '東風', shortLabel: '東',
    glyphTop: '東', color: 'ink', isHonor: true, isTerminal: false, isTerminalOrHonor: true,
  },
  {
    id: 'ws', suit: 'w', value: 2, label: '南風', shortLabel: '南',
    glyphTop: '南', color: 'ink', isHonor: true, isTerminal: false, isTerminalOrHonor: true,
  },
  {
    id: 'ww', suit: 'w', value: 3, label: '西風', shortLabel: '西',
    glyphTop: '西', color: 'ink', isHonor: true, isTerminal: false, isTerminalOrHonor: true,
  },
  {
    id: 'wn', suit: 'w', value: 4, label: '北風', shortLabel: '北',
    glyphTop: '北', color: 'ink', isHonor: true, isTerminal: false, isTerminalOrHonor: true,
  },
  {
    id: 'dr', suit: 'd', value: 1, label: '紅中', shortLabel: '中',
    glyphTop: '中', color: 'crimson', isHonor: true, isTerminal: false, isTerminalOrHonor: true,
  },
  {
    id: 'dg', suit: 'd', value: 2, label: '發財', shortLabel: '發',
    glyphTop: '發', color: 'jade', isHonor: true, isTerminal: false, isTerminalOrHonor: true,
  },
  {
    id: 'dw', suit: 'd', value: 3, label: '白板', shortLabel: '白',
    glyphTop: '白', color: 'cobalt', isHonor: true, isTerminal: false, isTerminalOrHonor: true,
  },
];

export const ALL_FLOWER_TILES: TileMeta[] = [
  {
    id: 'f1', suit: 'f', value: 1, label: '春 (1花)', shortLabel: '春1',
    glyphTop: '春', glyphBottom: '1', color: 'gold', flowerSeat: 1,
    isHonor: false, isTerminal: false, isTerminalOrHonor: false,
  },
  {
    id: 'f2', suit: 'f', value: 2, label: '夏 (2花)', shortLabel: '夏2',
    glyphTop: '夏', glyphBottom: '2', color: 'gold', flowerSeat: 2,
    isHonor: false, isTerminal: false, isTerminalOrHonor: false,
  },
  {
    id: 'f3', suit: 'f', value: 3, label: '秋 (3花)', shortLabel: '秋3',
    glyphTop: '秋', glyphBottom: '3', color: 'gold', flowerSeat: 3,
    isHonor: false, isTerminal: false, isTerminalOrHonor: false,
  },
  {
    id: 'f4', suit: 'f', value: 4, label: '冬 (4花)', shortLabel: '冬4',
    glyphTop: '冬', glyphBottom: '4', color: 'gold', flowerSeat: 4,
    isHonor: false, isTerminal: false, isTerminalOrHonor: false,
  },
  {
    id: 'f5', suit: 'f', value: 5, label: '梅 (1花)', shortLabel: '梅1',
    glyphTop: '梅', glyphBottom: '1', color: 'plum', flowerSeat: 1,
    isHonor: false, isTerminal: false, isTerminalOrHonor: false,
  },
  {
    id: 'f6', suit: 'f', value: 6, label: '蘭 (2花)', shortLabel: '蘭2',
    glyphTop: '蘭', glyphBottom: '2', color: 'plum', flowerSeat: 2,
    isHonor: false, isTerminal: false, isTerminalOrHonor: false,
  },
  {
    id: 'f7', suit: 'f', value: 7, label: '竹 (3花)', shortLabel: '竹3',
    glyphTop: '竹', glyphBottom: '3', color: 'plum', flowerSeat: 3,
    isHonor: false, isTerminal: false, isTerminalOrHonor: false,
  },
  {
    id: 'f8', suit: 'f', value: 8, label: '菊 (4花)', shortLabel: '菊4',
    glyphTop: '菊', glyphBottom: '4', color: 'plum', flowerSeat: 4,
    isHonor: false, isTerminal: false, isTerminalOrHonor: false,
  },
];

export const TILE_META_MAP: Record<AnyTileId, TileMeta> = [...ALL_PLAY_TILES, ...ALL_FLOWER_TILES].reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AnyTileId, TileMeta>
);

export const TILE_ORDER: Record<AnyTileId, number> = [...ALL_PLAY_TILES, ...ALL_FLOWER_TILES].reduce(
  (acc, item, idx) => {
    acc[item.id] = idx;
    return acc;
  },
  {} as Record<AnyTileId, number>
);

export const WIND_LABELS: Record<WindIndex, string> = {
  1: '東',
  2: '南',
  3: '西',
  4: '北',
};

export const WIND_TILE_BY_INDEX: Record<WindIndex, TileId> = {
  1: 'we',
  2: 'ws',
  3: 'ww',
  4: 'wn',
};

export const sortTiles = <T extends AnyTileId>(tiles: T[]): T[] =>
  [...tiles].sort((a, b) => TILE_ORDER[a] - TILE_ORDER[b]);

/**
 * Helper to parse compact tile notation into TileId[]:
 * - '123m' -> ['m1','m2','m3']
 * - '444p' -> ['p4','p4','p4']
 * - '789s' -> ['s7','s8','s9']
 * - 'EE' -> ['we','we'], 'SSS' -> ['ws','ws','ws'], 'WWW' -> ['ww','ww','ww'], 'NNN' -> ['wn','wn','wn']
 * - 'RRR' -> ['dr','dr','dr'] (中), 'GGG' -> ['dg','dg','dg'] (發), 'BBB' -> ['dw','dw','dw'] (白)
 */
export function parseTiles(notation: string): TileId[] {
  const tokens = notation.trim().split(/\s+/).filter(Boolean);
  const out: TileId[] = [];
  const honorMap: Record<string, TileId> = {
    E: 'we',
    S: 'ws',
    W: 'ww',
    N: 'wn',
    R: 'dr',
    G: 'dg',
    B: 'dw',
  };

  for (const token of tokens) {
    const suitMatch = token.match(/^([1-9]+)([mps])$/);
    if (suitMatch) {
      const [, digits, suit] = suitMatch;
      for (const ch of digits) {
        out.push(`${suit}${ch}` as TileId);
      }
      continue;
    }
    for (const ch of token) {
      if (honorMap[ch]) {
        out.push(honorMap[ch]);
      }
    }
  }
  return out;
}

export function makeMeld(type: MeldType, notation: string, idSuffix = '1'): Meld {
  return {
    id: `${type}_${notation}_${idSuffix}`,
    type,
    tiles: sortTiles(parseTiles(notation)),
  };
}
