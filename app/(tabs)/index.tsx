import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { HandSpectrumView } from '@/src/components/HandSpectrumView';
import { MahjongTile } from '@/src/components/MahjongTile';
import { ALL_PLAY_TILES, TILE_META_MAP, WIND_LABELS } from '@/src/constants/tiles';
import { THEME } from '@/src/constants/theme';
import { createDefaultHandInput, scoreNexusHand } from '@/src/engine/nexusScorer';
import {
  calculateWinPayout,
  INSTANT_EVENT_META,
  PAYOUT_PRESETS,
} from '@/src/engine/payoutCalculator';
import {
  PhotoRecognitionResult,
  recognizeMahjongPhoto,
  SIMULATION_PRESETS,
} from '@/src/services/photoRecognizer';
import { useAppStore } from '@/src/store/AppContext';
import {
  DingType,
  HandInput,
  InstantEventType,
  MatchRoundRecord,
  PlayerSeat,
  ScoreResult,
  TileId,
  WindIndex,
  WinMethod,
} from '@/src/types/mahjong';

const SEAT_WINDS = ['東位', '南位', '西位', '北位'];

type EntryTab = 'photo' | 'quick';

type ReplaceTarget =
  | { kind: 'concealed'; index: number; currentTile: TileId }
  | { kind: 'winning'; currentTile: TileId }
  | null;

const QUICK_FAN_ADDERS: { label: string; fan: number }[] = [
  { label: '門清 +5', fan: 5 },
  { label: '門摸 +10', fan: 10 },
  { label: '門叮 +15', fan: 15 },
  { label: '三相逢 +20', fan: 20 },
  { label: '清龍 +30', fan: 30 },
  { label: '對對糊 +40', fan: 40 },
  { label: '混一色 +40', fan: 40 },
  { label: '嚦咕 +50', fan: 50 },
  { label: '清一色 +100', fan: 100 },
];

export default function HomeScoringSystemScreen() {
  const router = useRouter();
  const {
    matchSession,
    payoutConfig,
    updatePayoutConfig,
    setHandInput,
    updatePlayerName,
    recordWinningHandToMatch,
    recordQuickFanWinToMatch,
    recordInstantEventToMatch,
    recordDrawRoundToMatch,
    undoLastMatchRecord,
    startNewMatchSession,
  } = useAppStore();

  // Scoreboard UI states
  const [showConfigDrawer, setShowConfigDrawer] = useState(false);
  const [editingPlayerSeat, setEditingPlayerSeat] = useState<PlayerSeat | null>(null);
  const [tempPlayerName, setTempPlayerName] = useState('');
  const [toastBanner, setToastBanner] = useState<string | null>(null);

  // Round Entry Mode ('photo' = 影相自動計番 [default on Page 1], 'quick' = 快速輸入番數)
  const [entryTab, setEntryTab] = useState<EntryTab>('photo');
  const [winnerSeat, setWinnerSeat] = useState<PlayerSeat>(0);
  const [discarderSeat, setDiscarderSeat] = useState<PlayerSeat>(1);

  // Photo Scan states (Integrated directly on Page 1!)
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [scanResult, setScanResult] = useState<PhotoRecognitionResult | null>(null);
  const [scanDingType, setScanDingType] = useState<DingType>('none');
  const [replaceTarget, setReplaceTarget] = useState<ReplaceTarget>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  // Quick Fan Entry states
  const [quickWinMethod, setQuickWinMethod] = useState<WinMethod>('zimo');
  const [quickFanText, setQuickFanText] = useState<string>('20');
  const [quickNote, setQuickNote] = useState<string>('');

  // Instant Base Penalty actor state
  const [instantActor, setInstantActor] = useState<PlayerSeat>(0);

  const showToast = (msg: string) => {
    setToastBanner(msg);
    setTimeout(() => setToastBanner(null), 3500);
  };

  // ==================== PHOTO RECOGNITION HANDLERS ====================
  const runRecognition = async (uri: string, presetOverride?: string) => {
    setScanError(null);
    setIsAnalyzing(true);
    setReplaceTarget(null);
    try {
      const res = await recognizeMahjongPhoto(uri, presetOverride);
      setScanResult(res);
    } catch {
      setScanError('牌面辨識失敗，請重新拍攝或選擇模擬範本。');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleOpenCamera = async () => {
    setScanError(null);
    if (Platform.OS === 'web') {
      try {
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.85,
        });
        if (!result.canceled && result.assets[0]?.uri) {
          const uri = result.assets[0].uri;
          setImageUri(uri);
          await runRecognition(uri);
        }
        return;
      } catch {
        setScanError('瀏覽器未能直接開啟鏡頭，請按「相簿選圖」或下方實戰模擬掃描。');
        return;
      }
    }

    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        setScanError('未獲相機權限，可改用「相簿選圖」或下方模擬掃描。');
        return;
      }
    }
    setCameraOpen(true);
  };

  const handleCaptureFromNativeCamera = async () => {
    try {
      if (cameraRef.current) {
        const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
        setCameraOpen(false);
        if (photo?.uri) {
          setImageUri(photo.uri);
          await runRecognition(photo.uri, selectedPresetId || undefined);
          return;
        }
      }
    } catch {
      setCameraOpen(false);
      const fallbackUri = `simulated://camera_${Date.now()}`;
      setImageUri(fallbackUri);
      await runRecognition(fallbackUri, selectedPresetId || SIMULATION_PRESETS[0].id);
    }
  };

  const handlePickGallery = async () => {
    setScanError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (!result.canceled && result.assets[0]?.uri) {
        const uri = result.assets[0].uri;
        setImageUri(uri);
        await runRecognition(uri);
      }
    } catch {
      setScanError('無法開啟相簿，請嘗試下方模擬掃描範本。');
    }
  };

  const handleRunPresetScan = async (presetId: string) => {
    setSelectedPresetId(presetId);
    const uri = `simulated://preset_${presetId}`;
    setImageUri(uri);
    await runRecognition(uri, presetId);
  };

  const handleReplaceScannedTile = (newTile: TileId) => {
    if (!scanResult || !replaceTarget) return;
    if (replaceTarget.kind === 'winning') {
      setScanResult({ ...scanResult, winningTile: newTile });
    } else {
      const next = [...scanResult.concealedTiles];
      next[replaceTarget.index] = newTile;
      setScanResult({ ...scanResult, concealedTiles: next });
    }
    setReplaceTarget(null);
  };

  // Build full HandInput from scanned result synced with live table seatWind, roundWind & dealer!
  const scannedHandInput: HandInput | null = useMemo(() => {
    if (!scanResult) return null;
    const seatWind = ((winnerSeat + 1) as WindIndex);
    const winnerIsDealer = winnerSeat === matchSession.dealerSeat;
    return {
      ...createDefaultHandInput(),
      concealedTiles: scanResult.concealedTiles,
      melds: scanResult.melds,
      winningTile: scanResult.winningTile,
      flowers: scanResult.flowers,
      winMethod: scanResult.suggestedWinMethod,
      seatWind,
      roundWind: matchSession.roundWind,
      isDealer: winnerIsDealer,
      dealerStreak: winnerIsDealer ? matchSession.dealerStreak : 0,
      dingType: scanDingType,
    };
  }, [
    scanResult,
    winnerSeat,
    matchSession.dealerSeat,
    matchSession.dealerStreak,
    matchSession.roundWind,
    scanDingType,
  ]);

  const scannedScore: ScoreResult | null = useMemo(() => {
    if (!scannedHandInput) return null;
    return scoreNexusHand(scannedHandInput);
  }, [scannedHandInput]);

  const validDiscarder: PlayerSeat =
    discarderSeat === winnerSeat
      ? (((winnerSeat + 1) % 4) as PlayerSeat)
      : discarderSeat;

  const scannedPayout = useMemo(() => {
    if (!scannedScore || !scannedHandInput) return null;
    return calculateWinPayout({
      config: payoutConfig,
      score: scannedScore,
      winMethod: scannedHandInput.winMethod,
      winnerSeat,
      discarderSeat: validDiscarder,
      dealerSeat: matchSession.dealerSeat,
      dealerStreak: matchSession.dealerStreak,
    });
  }, [
    payoutConfig,
    scannedScore,
    scannedHandInput,
    winnerSeat,
    validDiscarder,
    matchSession.dealerSeat,
    matchSession.dealerStreak,
  ]);

  const handleConfirmPhotoSettlement = () => {
    if (!scannedHandInput || !scannedScore || !scannedScore.isValidWin || !scannedPayout) {
      return;
    }
    recordWinningHandToMatch({
      winnerSeat,
      discarderSeat: scannedHandInput.winMethod === 'ron' ? validDiscarder : undefined,
      customHand: scannedHandInput,
      customScore: scannedScore,
    });
    showToast(
      `已入數！${matchSession.players[winnerSeat].name} +$${scannedPayout.totalWinnerGain}（已同時保存 17 張牌譜）`
    );
  };

  const handleOpenInFullCalculator = () => {
    if (scannedHandInput) {
      setHandInput(scannedHandInput);
    }
    router.push('/(tabs)/calculator');
  };

  // ==================== QUICK FAN ENTRY PAYOUT PREVIEW ====================
  const parsedQuickFan = Math.max(0, parseInt(quickFanText || '0', 10) || 0);

  const quickPayoutPreview = useMemo(() => {
    const dummyScore: ScoreResult = {
      isValidWin: true,
      structure: { kind: 'standard', label: '快速番數', melds: [] },
      items: [],
      handFan: parsedQuickFan,
      dealerFan: 0,
      totalFanWithDealer: parsedQuickFan,
    };
    return calculateWinPayout({
      config: payoutConfig,
      score: dummyScore,
      winMethod: quickWinMethod,
      winnerSeat,
      discarderSeat: validDiscarder,
      dealerSeat: matchSession.dealerSeat,
      dealerStreak: matchSession.dealerStreak,
    });
  }, [
    payoutConfig,
    parsedQuickFan,
    quickWinMethod,
    winnerSeat,
    validDiscarder,
    matchSession.dealerSeat,
    matchSession.dealerStreak,
  ]);

  const handleConfirmQuickSettlement = () => {
    recordQuickFanWinToMatch({
      winnerSeat,
      winMethod: quickWinMethod,
      discarderSeat: quickWinMethod === 'ron' ? validDiscarder : undefined,
      handFan: parsedQuickFan,
      note: quickNote,
    });
    showToast(
      `已入數！${matchSession.players[winnerSeat].name} +$${quickPayoutPreview.totalWinnerGain}`
    );
    setQuickNote('');
  };

  const handleLoadRecordToCalc = (rec: MatchRoundRecord) => {
    if (!rec.handSnapshot) return;
    setHandInput(JSON.parse(JSON.stringify(rec.handSnapshot.handInput)));
    router.push('/(tabs)/calculator');
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* ==================== 1. 四家即時記分板 (LIVE SCOREBOARD) ==================== */}
      <View style={styles.scoreboardCard}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eyebrow}>
              {WIND_LABELS[matchSession.roundWind]}風圈・莊番 +{1 + 2 * matchSession.dealerStreak}番
              {matchSession.dealerStreak > 0 ? `（連${matchSession.dealerStreak}拉莊）` : '（首莊）'}
            </Text>
            <Text style={styles.sessionTitle}>{matchSession.name}</Text>
          </View>
          <Pressable
            style={styles.configPillBtn}
            onPress={() => setShowConfigDrawer((v) => !v)}
          >
            <Text style={styles.configPillText}>
              ${payoutConfig.baseAmount}底 / ${payoutConfig.fanAmount}番 ▾
            </Text>
          </Pressable>
        </View>

        {/* Expandable Base & Per-Fan Settings */}
        {showConfigDrawer && (
          <View style={styles.configDrawer}>
            <View style={styles.moneyInputRow}>
              <View style={styles.moneyField}>
                <Text style={styles.smallLabel}>底金 ($)</Text>
                <TextInput
                  style={styles.moneyInput}
                  keyboardType="numeric"
                  value={String(payoutConfig.baseAmount)}
                  onChangeText={(t) =>
                    updatePayoutConfig({
                      ...payoutConfig,
                      baseAmount: Number(t.replace(/[^0-9]/g, '')) || 0,
                    })
                  }
                />
              </View>
              <View style={styles.moneyField}>
                <Text style={styles.smallLabel}>每番 ($)</Text>
                <TextInput
                  style={styles.moneyInput}
                  keyboardType="numeric"
                  value={String(payoutConfig.fanAmount)}
                  onChangeText={(t) =>
                    updatePayoutConfig({
                      ...payoutConfig,
                      fanAmount: Number(t.replace(/[^0-9]/g, '')) || 0,
                    })
                  }
                />
              </View>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={styles.presetStrip}
            >
              {PAYOUT_PRESETS.map((p) => {
                const active =
                  payoutConfig.baseAmount === p.config.baseAmount &&
                  payoutConfig.fanAmount === p.config.fanAmount;
                return (
                  <Pressable
                    key={p.label}
                    style={[styles.presetChip, active && styles.presetChipActive]}
                    onPress={() => updatePayoutConfig(p.config)}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        active && styles.presetChipTextActive,
                      ]}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* 4 Players Grid */}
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
                <Text style={styles.renameHint}>點擊改名</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Table Quick Utility Bar */}
        <View style={styles.tableActionBar}>
          <Pressable style={styles.tableUtilBtn} onPress={recordDrawRoundToMatch}>
            <Text style={styles.tableUtilText}>臭局連莊</Text>
          </Pressable>
          <Pressable
            style={[
              styles.tableUtilBtn,
              matchSession.records.length === 0 && { opacity: 0.4 },
            ]}
            disabled={matchSession.records.length === 0}
            onPress={undoLastMatchRecord}
          >
            <Text style={styles.tableUtilText}>復原上筆</Text>
          </Pressable>
          <Pressable
            style={styles.tableUtilBtn}
            onPress={() => startNewMatchSession()}
          >
            <Text style={styles.tableUtilText}>開新雀局</Text>
          </Pressable>
        </View>

        {toastBanner ? (
          <View style={styles.toastBox}>
            <Text style={styles.toastText}>{toastBanner}</Text>
          </View>
        ) : null}
      </View>

      {/* ==================== 2. 本鋪食糊計分 ＋ 影相自動計番 (INTEGRATED ON PAGE 1) ==================== */}
      <View style={styles.panel}>
        <View style={styles.rowBetween}>
          <Text style={styles.panelTitle}>本鋪食糊計分入數</Text>
          <Pressable
            style={styles.manualCalcJumpBtn}
            onPress={() => router.push('/(tabs)/calculator')}
          >
            <Text style={styles.manualCalcJumpText}>17 張手動執牌器 →</Text>
          </Pressable>
        </View>

        {/* Segmented Switcher: 影相自動計番 (Default!) vs 快速輸入番數 */}
        <View style={styles.segmentBar}>
          <Pressable
            style={[
              styles.segmentBtn,
              entryTab === 'photo' && styles.segmentBtnActive,
            ]}
            onPress={() => setEntryTab('photo')}
          >
            <Text
              style={[
                styles.segmentText,
                entryTab === 'photo' && styles.segmentTextActive,
              ]}
            >
              影相自動計番入數
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.segmentBtn,
              entryTab === 'quick' && styles.segmentBtnActive,
            ]}
            onPress={() => setEntryTab('quick')}
          >
            <Text
              style={[
                styles.segmentText,
                entryTab === 'quick' && styles.segmentTextActive,
              ]}
            >
              快速輸入番數入數
            </Text>
          </Pressable>
        </View>

        {/* Winner Selection (Shared across Photo & Quick modes) */}
        <View style={styles.fieldGroup}>
          <Text style={styles.smallLabel}>食糊贏家（自動對應門風及莊拉）</Text>
          <View style={styles.chipWrap}>
            {matchSession.players.map((pl) => {
              const active = winnerSeat === pl.seat;
              return (
                <Pressable
                  key={`w_${pl.seat}`}
                  style={[styles.playerSelectChip, active && styles.playerSelectChipActive]}
                  onPress={() => setWinnerSeat(pl.seat)}
                >
                  <Text
                    style={[
                      styles.playerSelectText,
                      active && styles.playerSelectTextActive,
                    ]}
                  >
                    {pl.name} {matchSession.dealerSeat === pl.seat ? '(莊)' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {entryTab === 'photo' ? (
          /* ---------- MODE A: 影相自動計番直接入數 ---------- */
          <View style={styles.photoSection}>
            {cameraOpen ? (
              <View style={styles.cameraBox}>
                <CameraView ref={cameraRef} style={styles.cameraView} facing="back">
                  <View style={styles.cameraOverlay}>
                    <View style={styles.alignmentFrame}>
                      <Text style={styles.alignmentHint}>
                        將 17 張食糊手牌、副露及花牌橫向置於框內
                      </Text>
                    </View>
                    <View style={styles.rowBetween}>
                      <Pressable
                        style={styles.closeCamBtn}
                        onPress={() => setCameraOpen(false)}
                      >
                        <Text style={styles.closeCamText}>關閉</Text>
                      </Pressable>
                      <Pressable
                        style={styles.shutterBtn}
                        onPress={handleCaptureFromNativeCamera}
                      >
                        <View style={styles.shutterInner} />
                      </Pressable>
                    </View>
                  </View>
                </CameraView>
              </View>
            ) : (
              <View style={styles.photoCaptureRow}>
                <Pressable style={styles.cameraMainBtn} onPress={handleOpenCamera}>
                  <View style={styles.camGlyphTile}>
                    <Text style={styles.camGlyphText}>攝</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cameraMainTitle}>影相自動計番</Text>
                    <Text style={styles.cameraMainSub}>拍低牌面即拆番計錢</Text>
                  </View>
                </Pressable>

                <Pressable style={styles.albumSubBtn} onPress={handlePickGallery}>
                  <Text style={styles.albumSubTitle}>相簿選圖</Text>
                  <Text style={styles.albumSubHint}>上載牌面相</Text>
                </Pressable>
              </View>
            )}

            {scanError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{scanError}</Text>
              </View>
            ) : null}

            {/* One-tap Simulated Scan Strip for quick demo / testing */}
            <View style={styles.fieldGroup}>
              <Text style={styles.smallLabel}>或點選實戰牌面模擬影相辨識：</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ flexGrow: 0 }}
                contentContainerStyle={styles.presetStrip}
              >
                {SIMULATION_PRESETS.map((p) => {
                  const active = selectedPresetId === p.id && Boolean(scanResult);
                  return (
                    <Pressable
                      key={p.id}
                      style={[styles.simPill, active && styles.simPillActive]}
                      onPress={() => handleRunPresetScan(p.id)}
                    >
                      <Text
                        style={[
                          styles.simPillText,
                          active && styles.simPillTextActive,
                        ]}
                      >
                        {p.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {isAnalyzing && (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color={THEME.gold} />
                <Text style={styles.loadingText}>正在辨識麻雀牌面與自動拆牌計番…</Text>
              </View>
            )}

            {!isAnalyzing && scanResult && scannedHandInput && scannedScore && (
              <View style={styles.scanResultBox}>
                <View style={styles.rowBetween}>
                  <Text style={styles.scanResultHeading}>
                    辨識牌面（點擊任何牌張可即時執正）
                  </Text>
                  <Text style={styles.confTag}>
                    信心度 {(scanResult.averageConfidence * 100).toFixed(1)}%
                  </Text>
                </View>

                {imageUri && !imageUri.startsWith('simulated://') ? (
                  <Image
                    source={{ uri: imageUri }}
                    style={styles.uploadedPhoto}
                    resizeMode="cover"
                  />
                ) : null}

                {/* Win Method & Ding Toggles */}
                <View style={styles.chipWrap}>
                  <Pressable
                    style={[
                      styles.smallToggle,
                      scanResult.suggestedWinMethod === 'zimo' && styles.smallToggleActive,
                    ]}
                    onPress={() =>
                      setScanResult({ ...scanResult, suggestedWinMethod: 'zimo' })
                    }
                  >
                    <Text style={styles.smallToggleText}>自摸</Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.smallToggle,
                      scanResult.suggestedWinMethod === 'ron' && styles.smallToggleActive,
                    ]}
                    onPress={() =>
                      setScanResult({ ...scanResult, suggestedWinMethod: 'ron' })
                    }
                  >
                    <Text style={styles.smallToggleText}>出銃</Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.smallToggle,
                      scanDingType === 'ding' && styles.smallToggleGold,
                    ]}
                    onPress={() =>
                      setScanDingType((d) => (d === 'ding' ? 'none' : 'ding'))
                    }
                  >
                    <Text style={styles.smallToggleText}>叮牌 (5 / 門叮15)</Text>
                  </Pressable>
                </View>

                {scanResult.suggestedWinMethod === 'ron' && (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.smallLabel}>出銃玩家</Text>
                    <View style={styles.chipWrap}>
                      {matchSession.players
                        .filter((pl) => pl.seat !== winnerSeat)
                        .map((pl) => (
                          <Pressable
                            key={`sd_${pl.seat}`}
                            style={[
                              styles.playerSelectChip,
                              validDiscarder === pl.seat && styles.discarderChipActive,
                            ]}
                            onPress={() => setDiscarderSeat(pl.seat)}
                          >
                            <Text style={styles.playerSelectText}>
                              {pl.name} {matchSession.dealerSeat === pl.seat ? '(莊)' : ''}
                            </Text>
                          </Pressable>
                        ))}
                    </View>
                  </View>
                )}

                <HandSpectrumView
                  concealedTiles={scanResult.concealedTiles}
                  melds={scanResult.melds}
                  winningTile={scanResult.winningTile}
                  flowers={scanResult.flowers}
                  size="sm"
                  onPressConcealedTile={(tile, idx) =>
                    setReplaceTarget({ kind: 'concealed', index: idx, currentTile: tile })
                  }
                  onPressWinningTile={() =>
                    setReplaceTarget({
                      kind: 'winning',
                      currentTile: scanResult.winningTile,
                    })
                  }
                />

                {replaceTarget && (
                  <View style={styles.replaceDrawer}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.replaceTitle}>
                        替換「{TILE_META_MAP[replaceTarget.currentTile].label}」為：
                      </Text>
                      <Pressable onPress={() => setReplaceTarget(null)}>
                        <Text style={styles.cancelReplaceText}>取消</Text>
                      </Pressable>
                    </View>
                    <View style={styles.replaceGrid}>
                      {ALL_PLAY_TILES.map((tm) => (
                        <MahjongTile
                          key={tm.id}
                          tile={tm.id}
                          size="xs"
                          selected={tm.id === replaceTarget.currentTile}
                          onPress={() => handleReplaceScannedTile(tm.id as TileId)}
                        />
                      ))}
                    </View>
                  </View>
                )}

                {/* Live NEXUS Score & 4-Player Payout Settlement */}
                {scannedScore.isValidWin && scannedPayout ? (
                  <View style={styles.settlementSummary}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.structureLabel}>
                        {scannedScore.structure.label}
                      </Text>
                      <Text style={styles.bigGoldFan}>
                        牌面 {scannedScore.handFan} 番
                        {scannedScore.dealerFan > 0 ? `（連莊共 ${scannedScore.totalFanWithDealer} 番）` : ''}
                      </Text>
                    </View>

                    <View style={styles.chipWrap}>
                      {scannedScore.items.map((it, idx) => (
                        <View key={`${it.id}_${idx}`} style={styles.fanBadgePill}>
                          <Text style={styles.fanBadgePillText}>
                            {it.name} +{it.fan}
                          </Text>
                        </View>
                      ))}
                    </View>

                    <View style={styles.transferLines}>
                      {scannedPayout.transfers.map((tr, i) => (
                        <Text key={i} style={styles.transferText}>
                          • {matchSession.players[tr.fromSeat].name} →{' '}
                          {matchSession.players[tr.toSeat].name}：
                          <Text style={styles.goldBold}> ${tr.amount} </Text>
                          （{tr.note}）
                        </Text>
                      ))}
                    </View>

                    <Pressable
                      style={styles.confirmGoldBtn}
                      onPress={handleConfirmPhotoSettlement}
                    >
                      <Text style={styles.confirmGoldBtnText}>
                        確認影相食糊入數（{matchSession.players[winnerSeat].name} +${scannedPayout.totalWinnerGain}）
                      </Text>
                    </Pressable>

                    <Pressable
                      style={styles.subLinkBtn}
                      onPress={handleOpenInFullCalculator}
                    >
                      <Text style={styles.subLinkText}>
                        送去 17 張執牌器設定更多偶然番種 →
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.invalidBox}>
                    <Text style={styles.invalidText}>
                      {scannedScore.validationMessage}（請點擊上方認錯的麻雀替換，或送去執牌器補齊）
                    </Text>
                    <Pressable
                      style={styles.subLinkBtn}
                      onPress={handleOpenInFullCalculator}
                    >
                      <Text style={styles.subLinkText}>送去 17 張執牌器執正 →</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}
          </View>
        ) : (
          /* ---------- MODE B: 快速番數直接入數 ---------- */
          <View style={styles.quickSection}>
            <View style={styles.rowBetween}>
              <View style={styles.chipWrap}>
                <Pressable
                  style={[
                    styles.smallToggle,
                    quickWinMethod === 'zimo' && styles.smallToggleActive,
                  ]}
                  onPress={() => setQuickWinMethod('zimo')}
                >
                  <Text style={styles.smallToggleText}>自摸（三家付）</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.smallToggle,
                    quickWinMethod === 'ron' && styles.smallToggleActive,
                  ]}
                  onPress={() => setQuickWinMethod('ron')}
                >
                  <Text style={styles.smallToggleText}>出銃（單家付）</Text>
                </Pressable>
              </View>
            </View>

            {quickWinMethod === 'ron' && (
              <View style={styles.fieldGroup}>
                <Text style={styles.smallLabel}>出銃玩家</Text>
                <View style={styles.chipWrap}>
                  {matchSession.players
                    .filter((pl) => pl.seat !== winnerSeat)
                    .map((pl) => (
                      <Pressable
                        key={`qd_${pl.seat}`}
                        style={[
                          styles.playerSelectChip,
                          validDiscarder === pl.seat && styles.discarderChipActive,
                        ]}
                        onPress={() => setDiscarderSeat(pl.seat)}
                      >
                        <Text style={styles.playerSelectText}>
                          {pl.name} {matchSession.dealerSeat === pl.seat ? '(莊)' : ''}
                        </Text>
                      </Pressable>
                    ))}
                </View>
              </View>
            )}

            <View style={styles.quickInputsRow}>
              <View style={{ width: 120, gap: 4 }}>
                <Text style={styles.smallLabel}>牌面番數（不含莊）</Text>
                <TextInput
                  style={styles.fanBigInput}
                  keyboardType="numeric"
                  value={quickFanText}
                  onChangeText={(t) => setQuickFanText(t.replace(/[^0-9]/g, ''))}
                />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.smallLabel}>備註番種（選填）</Text>
                <TextInput
                  style={styles.noteInput}
                  placeholder="例如：混一色對對糊"
                  placeholderTextColor={THEME.textSubtle}
                  value={quickNote}
                  onChangeText={setQuickNote}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.rowBetween}>
                <Text style={styles.smallLabel}>點擊常用番種快速累加：</Text>
                <Pressable onPress={() => { setQuickFanText('0'); setQuickNote(''); }}>
                  <Text style={styles.clearQuickText}>歸零重計</Text>
                </Pressable>
              </View>
              <View style={styles.chipWrap}>
                {QUICK_FAN_ADDERS.map((adder) => (
                  <Pressable
                    key={adder.label}
                    style={styles.adderChip}
                    onPress={() => {
                      setQuickFanText(String(parsedQuickFan + adder.fan));
                      const tagName = adder.label.split(' ')[0];
                      setQuickNote((prev) =>
                        prev ? `${prev}・${tagName}` : tagName
                      );
                    }}
                  >
                    <Text style={styles.adderChipText}>{adder.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.settlementSummary}>
              <View style={styles.transferLines}>
                {quickPayoutPreview.transfers.map((tr, i) => (
                  <Text key={i} style={styles.transferText}>
                    • {matchSession.players[tr.fromSeat].name} →{' '}
                    {matchSession.players[tr.toSeat].name}：
                    <Text style={styles.goldBold}> ${tr.amount} </Text>
                    （{tr.note}）
                  </Text>
                ))}
              </View>
              <Pressable
                style={styles.confirmGoldBtn}
                onPress={handleConfirmQuickSettlement}
              >
                <Text style={styles.confirmGoldBtnText}>
                  確認快速食糊入數（{matchSession.players[winnerSeat].name} +${quickPayoutPreview.totalWinnerGain}）
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      {/* ==================== 3. 即時底數獎罰快捷面板 ==================== */}
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>
          即時底數獎罰（暗槓・圍骰・追三・追四｜每底 ${payoutConfig.baseAmount}）
        </Text>
        <View style={styles.chipWrap}>
          {matchSession.players.map((pl) => (
            <Pressable
              key={`ia_${pl.seat}`}
              style={[
                styles.playerSelectChip,
                instantActor === pl.seat && styles.playerSelectChipActive,
              ]}
              onPress={() => setInstantActor(pl.seat)}
            >
              <Text
                style={[
                  styles.playerSelectText,
                  instantActor === pl.seat && styles.playerSelectTextActive,
                ]}
              >
                當事人：{pl.name}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.instantGrid}>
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
              meta.signedBasePerOpponent * 3 * payoutConfig.baseAmount;
            return (
              <Pressable
                key={evKey}
                style={[
                  styles.instantBtn,
                  isReward ? styles.instantRewardBtn : styles.instantPenaltyBtn,
                ]}
                onPress={() => {
                  recordInstantEventToMatch(evKey, instantActor);
                  showToast(
                    `已記錄：${matchSession.players[instantActor].name} ${meta.title}（${totalEffect >= 0 ? `+$${totalEffect}` : `-$${Math.abs(totalEffect)}`}）`
                  );
                }}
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

      {/* ==================== 4. 本場即時對局流水與牌譜 ==================== */}
      <View style={styles.panel}>
        <View style={styles.rowBetween}>
          <Text style={styles.panelTitle}>
            本場對局流水（共 {matchSession.records.length} 筆）
          </Text>
          <Pressable onPress={() => router.push('/(tabs)/records')}>
            <Text style={styles.manualCalcJumpText}>查看完整統計 →</Text>
          </Pressable>
        </View>

        {matchSession.records.length === 0 ? (
          <Text style={styles.emptyFeedText}>
            開局準備就緒！上方可用「影相自動計番」或「快速輸入番數」記錄第一鋪食糊。
          </Text>
        ) : (
          <View style={styles.feedList}>
            {matchSession.records.slice(0, 8).map((rec) => (
              <View key={rec.id} style={styles.feedCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.feedTitle}>{rec.title}</Text>
                  <Text style={styles.feedTime}>
                    {WIND_LABELS[rec.roundWind]}圈・
                    {new Date(rec.timestamp).toLocaleTimeString('zh-HK', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
                <Text style={styles.feedSubtitle}>{rec.subtitle}</Text>

                {rec.handSnapshot && (
                  <View style={styles.feedSpectrumBox}>
                    <HandSpectrumView
                      concealedTiles={rec.handSnapshot.handInput.concealedTiles}
                      melds={rec.handSnapshot.handInput.melds}
                      winningTile={rec.handSnapshot.handInput.winningTile}
                      flowers={rec.handSnapshot.handInput.flowers}
                      size="xs"
                    />
                    <Pressable
                      style={styles.reloadMiniBtn}
                      onPress={() => handleLoadRecordToCalc(rec)}
                    >
                      <Text style={styles.reloadMiniText}>於執牌器重溫 →</Text>
                    </Pressable>
                  </View>
                )}

                <View style={styles.deltaBar}>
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
              style={styles.modalInput}
              value={tempPlayerName}
              onChangeText={setTempPlayerName}
              placeholder="輸入玩家名稱"
              placeholderTextColor={THEME.textSubtle}
              autoFocus
            />
            <View style={styles.modalActions}>
              <Pressable
                style={styles.tableUtilBtn}
                onPress={() => setEditingPlayerSeat(null)}
              >
                <Text style={styles.tableUtilText}>取消</Text>
              </Pressable>
              <Pressable
                style={styles.saveModalBtn}
                onPress={() => {
                  if (editingPlayerSeat !== null) {
                    updatePlayerName(editingPlayerSeat, tempPlayerName);
                  }
                  setEditingPlayerSeat(null);
                }}
              >
                <Text style={styles.saveModalText}>儲存</Text>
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
    paddingBottom: 38,
    gap: 14,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  scoreboardCard: {
    backgroundColor: THEME.bgCard,
    borderRadius: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    gap: 11,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.gold,
  },
  sessionTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: THEME.text,
    marginTop: 2,
  },
  configPillBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.gold,
  },
  configPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.gold,
  },
  configDrawer: {
    backgroundColor: THEME.bgInput,
    borderRadius: 11,
    padding: 11,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 9,
  },
  moneyInputRow: {
    flexDirection: 'row',
    gap: 10,
  },
  moneyField: {
    flex: 1,
    gap: 4,
  },
  smallLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  moneyInput: {
    backgroundColor: THEME.bgElevated,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 7,
    color: THEME.text,
    fontSize: 15,
    fontWeight: '800',
  },
  presetStrip: {
    gap: 7,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: THEME.bgElevated,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  presetChipActive: {
    borderColor: THEME.gold,
    backgroundColor: THEME.goldSoft,
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  presetChipTextActive: {
    color: THEME.gold,
  },
  playerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  playerCard: {
    width: '48.4%',
    backgroundColor: THEME.bgInput,
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 2,
  },
  playerCardDealer: {
    borderColor: THEME.gold,
    backgroundColor: 'rgba(224, 177, 83, 0.1)',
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
    fontSize: 21,
    fontWeight: '900',
  },
  renameHint: {
    fontSize: 10,
    color: THEME.textSubtle,
  },
  tableActionBar: {
    flexDirection: 'row',
    gap: 8,
  },
  tableUtilBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    alignItems: 'center',
  },
  tableUtilText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.text,
  },
  toastBox: {
    padding: 9,
    borderRadius: 9,
    backgroundColor: THEME.jadeSoft,
    borderWidth: 1,
    borderColor: THEME.jade,
    alignItems: 'center',
  },
  toastText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#6BF0AC',
  },
  panel: {
    backgroundColor: THEME.bgElevated,
    borderRadius: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 11,
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: THEME.text,
  },
  manualCalcJumpBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: THEME.bgCard,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
  },
  manualCalcJumpText: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.gold,
  },
  segmentBar: {
    flexDirection: 'row',
    backgroundColor: THEME.bgInput,
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: THEME.gold,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.textMuted,
  },
  segmentTextActive: {
    color: '#191306',
  },
  fieldGroup: {
    gap: 6,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  playerSelectChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  playerSelectChipActive: {
    borderColor: THEME.gold,
    backgroundColor: THEME.goldSoft,
  },
  discarderChipActive: {
    borderColor: THEME.crimson,
    backgroundColor: THEME.crimsonSoft,
  },
  playerSelectText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.text,
  },
  playerSelectTextActive: {
    color: THEME.gold,
    fontWeight: '900',
  },
  photoSection: {
    gap: 11,
  },
  photoCaptureRow: {
    flexDirection: 'row',
    gap: 9,
  },
  cameraMainBtn: {
    flex: 1.7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: THEME.bgCard,
    borderRadius: 12,
    padding: 13,
    borderWidth: 1.5,
    borderColor: THEME.gold,
  },
  camGlyphTile: {
    width: 40,
    height: 46,
    borderRadius: 7,
    backgroundColor: THEME.tileFace,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
    borderBottomColor: THEME.tileEdge,
  },
  camGlyphText: {
    fontSize: 20,
    fontWeight: '900',
    color: THEME.glyphCrimson,
  },
  cameraMainTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: THEME.gold,
  },
  cameraMainSub: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 2,
  },
  albumSubBtn: {
    flex: 1,
    backgroundColor: THEME.bgInput,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  albumSubTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.text,
  },
  albumSubHint: {
    fontSize: 10,
    color: THEME.textMuted,
  },
  cameraBox: {
    height: 250,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: THEME.gold,
  },
  cameraView: {
    flex: 1,
  },
  cameraOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'space-between',
    padding: 14,
  },
  alignmentFrame: {
    marginTop: 18,
    height: 100,
    borderWidth: 2,
    borderColor: THEME.gold,
    borderStyle: 'dashed',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11,30,23,0.38)',
  },
  alignmentHint: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.text,
  },
  closeCamBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  closeCamText: {
    color: THEME.text,
    fontSize: 12,
    fontWeight: '700',
  },
  shutterBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 3,
    borderColor: '#FFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: THEME.gold,
  },
  errorBox: {
    padding: 10,
    borderRadius: 9,
    backgroundColor: THEME.crimsonSoft,
    borderWidth: 1,
    borderColor: THEME.crimson,
  },
  errorText: {
    fontSize: 12,
    color: '#FFB4B4',
  },
  simPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  simPillActive: {
    borderColor: THEME.gold,
    backgroundColor: THEME.goldSoft,
  },
  simPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  simPillTextActive: {
    color: THEME.gold,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 16,
    borderRadius: 11,
    backgroundColor: THEME.bgInput,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  scanResultBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    gap: 10,
  },
  scanResultHeading: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.gold,
  },
  confTag: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6BF0AC',
    backgroundColor: THEME.jadeSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  uploadedPhoto: {
    width: '100%',
    height: 150,
    borderRadius: 9,
  },
  smallToggle: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 7,
    backgroundColor: THEME.bgElevated,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  smallToggleActive: {
    backgroundColor: THEME.jadeSoft,
    borderColor: THEME.jade,
  },
  smallToggleGold: {
    backgroundColor: THEME.goldSoft,
    borderColor: THEME.gold,
  },
  smallToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.text,
  },
  replaceDrawer: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: THEME.bgElevated,
    borderWidth: 1,
    borderColor: THEME.gold,
    gap: 8,
  },
  replaceTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.text,
  },
  cancelReplaceText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.gold,
  },
  replaceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  settlementSummary: {
    padding: 12,
    borderRadius: 11,
    backgroundColor: THEME.bgCard,
    borderWidth: 1,
    borderColor: THEME.gold,
    gap: 9,
  },
  structureLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.text,
  },
  bigGoldFan: {
    fontSize: 15,
    fontWeight: '900',
    color: THEME.gold,
  },
  fanBadgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: THEME.goldSoft,
    borderWidth: 1,
    borderColor: 'rgba(224,177,83,0.4)',
  },
  fanBadgePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.gold,
  },
  transferLines: {
    gap: 3,
  },
  transferText: {
    fontSize: 12,
    color: THEME.textMuted,
  },
  goldBold: {
    color: THEME.gold,
    fontWeight: '900',
  },
  confirmGoldBtn: {
    backgroundColor: THEME.gold,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  confirmGoldBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#191306',
  },
  subLinkBtn: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  subLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.gold,
  },
  invalidBox: {
    padding: 10,
    borderRadius: 9,
    backgroundColor: THEME.crimsonSoft,
    borderWidth: 1,
    borderColor: THEME.crimson,
    gap: 6,
  },
  invalidText: {
    fontSize: 12,
    color: '#FFB4B4',
  },
  quickSection: {
    gap: 11,
  },
  quickInputsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  fanBigInput: {
    backgroundColor: THEME.bgInput,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: THEME.gold,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 18,
    fontWeight: '900',
    color: THEME.gold,
  },
  noteInput: {
    backgroundColor: THEME.bgInput,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: THEME.text,
  },
  clearQuickText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FF9696',
  },
  adderChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
  },
  adderChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.text,
  },
  instantGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  instantBtn: {
    width: '48.4%',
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
  emptyFeedText: {
    fontSize: 12,
    color: THEME.textMuted,
    lineHeight: 18,
  },
  feedList: {
    gap: 10,
  },
  feedCard: {
    backgroundColor: THEME.bgInput,
    borderRadius: 11,
    padding: 11,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 7,
  },
  feedTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.text,
  },
  feedTime: {
    fontSize: 11,
    color: THEME.textSubtle,
  },
  feedSubtitle: {
    fontSize: 12,
    color: THEME.gold,
  },
  feedSpectrumBox: {
    backgroundColor: THEME.bgElevated,
    borderRadius: 9,
    padding: 8,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 5,
  },
  reloadMiniBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: THEME.goldSoft,
    borderWidth: 1,
    borderColor: THEME.gold,
  },
  reloadMiniText: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.gold,
  },
  deltaBar: {
    flexDirection: 'row',
    backgroundColor: THEME.bgElevated,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 4,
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
    fontSize: 12,
    fontWeight: '800',
    marginTop: 1,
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
  modalInput: {
    backgroundColor: THEME.bgInput,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
    color: THEME.text,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  saveModalBtn: {
    backgroundColor: THEME.gold,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 8,
  },
  saveModalText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#191306',
  },
});
