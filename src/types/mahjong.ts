export type Suit = 'm' | 'p' | 's' | 'w' | 'd' | 'f';

export type NumberSuit = 'm' | 'p' | 's';

export type WindIndex = 1 | 2 | 3 | 4; // 1=東, 2=南, 3=西, 4=北

export type TileId =
  | 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7' | 'm8' | 'm9'
  | 'p1' | 'p2' | 'p3' | 'p4' | 'p5' | 'p6' | 'p7' | 'p8' | 'p9'
  | 's1' | 's2' | 's3' | 's4' | 's5' | 's6' | 's7' | 's8' | 's9'
  | 'we' | 'ws' | 'ww' | 'wn'
  | 'dr' | 'dg' | 'dw';

export type FlowerId = 'f1' | 'f2' | 'f3' | 'f4' | 'f5' | 'f6' | 'f7' | 'f8';

export type AnyTileId = TileId | FlowerId;

export type MeldType = 'chi' | 'pon' | 'minkan' | 'ankan';

export interface Meld {
  id: string;
  type: MeldType;
  /** For chi: 3 consecutive tiles sorted ascending; for pon: 3 identical; for kan: 4 identical */
  tiles: TileId[];
}

export type WinMethod = 'zimo' | 'ron';

export type EarlyWinType =
  | 'none'
  | 'tian_di'    // 天/地糊 120
  | 'ren'        // 人糊 80
  | 'within4'    // 四子內 60
  | 'within7'    // 七子內 30
  | 'within10';  // 十子內 15

export type MultiWinType =
  | 'none'
  | 'double'     // 雙響 5
  | 'triple'     // 三響 10
  | 'rev_double' // 反雙響 10
  | 'rev_triple';// 反三響 20

export type FlowerStealType =
  | 'none'
  | '7steal1'    // 7搶1 50
  | '1steal7'    // 1搶7 25
  | '8immortals';// 八仙過海 100

export type DingType =
  | 'none'
  | 'ding'       // 叮 5 (若門清自動升為門叮 15)
  | 'tian_ding'  // 天叮 60
  | 'di_ding';   // 地叮 40

export interface HandInput {
  /** Concealed tiles in hand EXCLUDING exposed melds and EXCLUDING winningTile.
   *  In 16-tile Taiwanese Mahjong:
   *  concealedTiles.length + melds.length * 3 === 16, plus 1 winningTile = 17 effective tiles.
   */
  concealedTiles: TileId[];
  /** Exposed / declared melds (chi, pon, minkan, ankan) */
  melds: Meld[];
  /** The 17th winning tile */
  winningTile: TileId | null;
  /** Flower tiles collected (0–8) */
  flowers: FlowerId[];
  /** Player seat wind: 1=東(1花), 2=南(2花), 3=西(3花), 4=北(4花) */
  seatWind: WindIndex;
  /** Table round wind: 1=東, 2=南, 3=西, 4=北 */
  roundWind: WindIndex;
  /** Win method */
  winMethod: WinMethod;
  /** Is winner the dealer (莊家)? */
  isDealer: boolean;
  /** Consecutive dealer streak count n (0 = 首莊 1番, n >= 1 = 拉莊 1+2n 番) */
  dealerStreak: number;
  /** Ding declaration state */
  dingType: DingType;
  /** 即食 (叮後第一巡即食糊) */
  isJiShi: boolean;
  /** 叮統 */
  isDingTong: boolean;
  /** 海底 (最後一隻牌自摸或食糊) */
  isHaidi: boolean;
  /** 搶槓 */
  isQiangGang: boolean;
  /** 花摸 */
  isHuaMo: boolean;
  /** 槓摸 */
  isGangMo: boolean;
  /** 尾牌連摸 n (0 = 無連摸; n >= 1 => 5 * 2^n 番, 取代單次花摸/槓摸) */
  tailComboCount: number;
  /** 速度糊牌 (天地人糊 / 四七十子內) */
  earlyWin: EarlyWinType;
  /** 一炮多響 / 反響 */
  multiWin: MultiWinType;
  /** 搶花 / 八仙過海 */
  flowerSteal: FlowerStealType;
  /** 十三扉十三么 (食糊前已集齊13隻么九番字連面子聽13飛) */
  isThirteenWait13Orphans?: boolean;
  /** Optional manual extra fan IDs toggled by user */
  manualFanIds?: string[];
}

export interface ScoredFanItem {
  id: string;
  name: string;
  fan: number;
  count?: number;
  reason: string;
}

export interface DecomposedStructure {
  kind: 'standard' | 'likgu' | 'sixteen_disjoint' | 'thirteen_orphans' | 'flower_win' | 'incomplete';
  label: string;
  melds: {
    type: 'chi' | 'pon' | 'kan';
    concealed: boolean;
    tiles: TileId[];
    completedByRon?: boolean;
  }[];
  pair?: TileId[];
  specialGroups?: TileId[][];
}

export interface ScoreResult {
  isValidWin: boolean;
  validationMessage?: string;
  structure: DecomposedStructure;
  items: ScoredFanItem[];
  /** Hand + situational fans BEFORE dealer/streak extra against non-dealer */
  handFan: number;
  /** Dealer / streak fan (莊家 1 or 拉莊 1+2n) */
  dealerFan: number;
  /** Total fan displayed when dealer factor applies */
  totalFanWithDealer: number;
}

export interface PayoutConfig {
  /** 底金 (e.g., 30, 50, 10) */
  baseAmount: number;
  /** 每番金額 (e.g., 10, 5, 2) */
  fanAmount: number;
}

export type PlayerSeat = 0 | 1 | 2 | 3; // 東位起 4 位玩家 index

export interface PayoutTransfer {
  fromSeat: PlayerSeat;
  toSeat: PlayerSeat;
  fanApplied: number;
  amount: number;
  note: string;
}

export interface RoundPayoutResult {
  config: PayoutConfig;
  transfers: PayoutTransfer[];
  deltas: [number, number, number, number];
  totalWinnerGain: number;
}

export type InstantEventType =
  | 'ankan'            // 暗槓：收每門一底
  | 'weisai'           // 圍骰：收每門一底
  | 'zhuisan'          // 追三：罰每門一底
  | 'zhuisi_terminal'  // 追四 (么九番字)：罰每門一底
  | 'zhuisi_middle';   // 追四 (非么九番字)：罰每門兩底

export type FanCategory =
  | '門清・叮摸・偶然'
  | '花字・聽牌・莊響'
  | '順子・相逢・般高'
  | '龍・步步高 (V系)'
  | '刻子・暗刻・連刻'
  | '字風・三元・么九'
  | '門齊・一色・四歸'
  | '嚦咕・連對・不搭'
  | '十三么・天地・求人'
  | '即時底數獎罰';

export interface FanExamplePreset {
  concealedTiles: TileId[];
  melds?: Meld[];
  winningTile: TileId;
  flowers?: FlowerId[];
  winMethod?: WinMethod;
  seatWind?: WindIndex;
  roundWind?: WindIndex;
  dingType?: DingType;
  caption: string;
}

export interface NexusFanEntry {
  id: string;
  name: string;
  fanDisplay: string;
  baseFan: number | null; // null for 底數獎罰
  category: FanCategory;
  pdfColumn: 1 | 2 | 3 | 4 | 5 | 6; // 1..5 = 5 main columns in PDF, 6 = bottom instant table
  pdfRowOrder: number;
  summary: string;
  rulesDetail: string;
  excludes?: string[];
  example?: FanExamplePreset;
}

export interface MatchPlayer {
  seat: PlayerSeat;
  name: string;
  balance: number;
}

export interface MatchRoundRecord {
  id: string;
  timestamp: number;
  roundWind: WindIndex;
  dealerSeat: PlayerSeat;
  dealerStreak: number;
  kind: 'win' | 'instant' | 'draw';
  title: string;
  subtitle: string;
  deltas: [number, number, number, number];
  /** Saved hand spectrum (牌譜) when kind === 'win' */
  handSnapshot?: {
    winnerSeat: PlayerSeat;
    discarderSeat?: PlayerSeat;
    handInput: HandInput;
    scoreResult: ScoreResult;
  };
  instantSnapshot?: {
    eventType: InstantEventType;
    actorSeat: PlayerSeat;
    baseMultiplierPerOpponent: number;
  };
}

export interface MatchSession {
  id: string;
  name: string;
  createdAt: number;
  config: PayoutConfig;
  players: [MatchPlayer, MatchPlayer, MatchPlayer, MatchPlayer];
  roundWind: WindIndex;
  dealerSeat: PlayerSeat;
  dealerStreak: number;
  records: MatchRoundRecord[];
}
