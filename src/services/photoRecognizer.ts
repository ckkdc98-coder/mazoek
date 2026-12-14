import { makeMeld, parseTiles } from '@/src/constants/tiles';
import { FlowerId, Meld, TileId, WinMethod } from '@/src/types/mahjong';

export interface DetectedTileBox {
  tile: TileId | FlowerId;
  confidence: number;
  zone: 'concealed' | 'meld' | 'winning' | 'flower';
  /** Normalized bounding box [x, y, w, h] in 0..1 image coordinates */
  bbox: [number, number, number, number];
}

export interface PhotoRecognitionResult {
  providerName: string;
  isSimulated: boolean;
  latencyMs: number;
  averageConfidence: number;
  concealedTiles: TileId[];
  melds: Meld[];
  winningTile: TileId;
  flowers: FlowerId[];
  suggestedWinMethod: WinMethod;
  detections: DetectedTileBox[];
  notes: string;
}

/**
 * Pluggable adapter interface so a real YOLO (ONNX / TFLite) or Cloud Vision API
 * model can replace `SimulatedTileRecognizer` without changing any UI code.
 */
export interface TileRecognizerAdapter {
  readonly name: string;
  recognize(imageUri: string, presetId?: string): Promise<PhotoRecognitionResult>;
}

export interface SimulationPreset {
  id: string;
  title: string;
  subtitle: string;
  concealedTiles: TileId[];
  melds: Meld[];
  winningTile: TileId;
  flowers: FlowerId[];
  winMethod: WinMethod;
}

export const SIMULATION_PRESETS: SimulationPreset[] = [
  {
    id: 'qing_yi_se_long',
    title: '清一色・暗清龍・門摸',
    subtitle: '17 張純萬子含 1–9 一氣通貫＋春梅正花',
    concealedTiles: parseTiles('123m 456m 789m 234m 55m 67m'),
    melds: [],
    winningTile: 'm8',
    flowers: ['f1', 'f5'],
    winMethod: 'zimo',
  },
  {
    id: 'da_san_yuan_duidui',
    title: '大三元・混一色・對對糊',
    subtitle: '中發白三刻＋筒子刻眼副露牌面',
    concealedTiles: parseTiles('BBB 222p 88p 55p'),
    melds: [makeMeld('pon', 'RRR', '1'), makeMeld('pon', 'GGG', '2')],
    winningTile: 'p8',
    flowers: ['f1', 'f2', 'f3', 'f4'],
    winMethod: 'ron',
  },
  {
    id: 'ba_fei_lik_gu',
    title: '八扉嚦咕・三色同對',
    subtitle: '門清八對不同牌叫八飛自摸成刻',
    concealedTiles: parseTiles('66m 66p 66s 22m 88p 33s EE RR'),
    melds: [],
    winningTile: 'dr',
    flowers: [],
    winMethod: 'zimo',
  },
  {
    id: 'an_san_xiang_quan_zimei',
    title: '暗三相逢・全姊妹・三缺',
    subtitle: '無字無花中張順子姊妹複合牌型',
    concealedTiles: parseTiles('234m 234p 234s 678m 67p 88s'),
    melds: [],
    winningTile: 'p8',
    flowers: [],
    winMethod: 'zimo',
  },
  {
    id: 'shi_san_fei_13_yao',
    title: '十三扉十三么*',
    subtitle: '13 隻么九番字單張＋一組順子聽十三飛',
    concealedTiles: parseTiles('234m 19m 19p 19s ESWNRGB'),
    melds: [],
    winningTile: 'dr',
    flowers: ['f1'],
    winMethod: 'zimo',
  },
];

function buildSimulatedBoxes(preset: SimulationPreset): DetectedTileBox[] {
  const boxes: DetectedTileBox[] = [];
  const totalMain = preset.concealedTiles.length + preset.melds.length * 3 + 1;
  let idx = 0;

  for (const m of preset.melds) {
    for (const t of m.tiles) {
      boxes.push({
        tile: t,
        confidence: 0.96 + ((idx * 7) % 4) * 0.01,
        zone: 'meld',
        bbox: [0.04 + (idx / Math.max(17, totalMain)) * 0.88, 0.25, 0.048, 0.18],
      });
      idx++;
    }
  }

  for (const t of preset.concealedTiles) {
    boxes.push({
      tile: t,
      confidence: 0.94 + ((idx * 11) % 6) * 0.01,
      zone: 'concealed',
      bbox: [0.04 + (idx / Math.max(17, totalMain)) * 0.88, 0.56, 0.048, 0.2],
    });
    idx++;
  }

  boxes.push({
    tile: preset.winningTile,
    confidence: 0.98,
    zone: 'winning',
    bbox: [0.9, 0.56, 0.052, 0.2],
  });

  preset.flowers.forEach((f, fIdx) => {
    boxes.push({
      tile: f,
      confidence: 0.97,
      zone: 'flower',
      bbox: [0.05 + fIdx * 0.06, 0.08, 0.045, 0.14],
    });
  });

  return boxes;
}

class SimulatedTileRecognizer implements TileRecognizerAdapter {
  readonly name = 'MockVision v1（預留 YOLO / Vision API 接口）';

  async recognize(imageUri: string, presetId?: string): Promise<PhotoRecognitionResult> {
    const start = Date.now();
    await new Promise((resolve) => setTimeout(resolve, 650));

    let chosen = SIMULATION_PRESETS.find((p) => p.id === presetId);
    if (!chosen) {
      // Deterministic hash from imageUri so different photos select varied sample hands
      let hash = 0;
      for (let i = 0; i < imageUri.length; i++) {
        hash = (hash * 31 + imageUri.charCodeAt(i)) >>> 0;
      }
      chosen = SIMULATION_PRESETS[hash % SIMULATION_PRESETS.length];
    }

    const detections = buildSimulatedBoxes(chosen);
    const avg =
      detections.reduce((s, d) => s + d.confidence, 0) / Math.max(1, detections.length);

    return {
      providerName: this.name,
      isSimulated: true,
      latencyMs: Date.now() - start,
      averageConfidence: Number(avg.toFixed(3)),
      concealedTiles: [...chosen.concealedTiles],
      melds: chosen.melds.map((m) => ({ ...m, tiles: [...m.tiles] })),
      winningTile: chosen.winningTile,
      flowers: [...chosen.flowers],
      suggestedWinMethod: chosen.winMethod,
      detections,
      notes: `模擬辨識範本：「${chosen.title}」。你可於下方點擊任何麻雀牌即時修正，或直接送入計番器計算番數與銀碼。`,
    };
  }
}

let activeAdapter: TileRecognizerAdapter = new SimulatedTileRecognizer();

/**
 * Swap in a custom YOLO TFLite/ONNX or REST Vision API recognizer at runtime.
 */
export function registerTileRecognizer(adapter: TileRecognizerAdapter) {
  activeAdapter = adapter;
}

export function getActiveRecognizerName(): string {
  return activeAdapter.name;
}

export async function recognizeMahjongPhoto(
  imageUri: string,
  presetId?: string
): Promise<PhotoRecognitionResult> {
  return activeAdapter.recognize(imageUri, presetId);
}
