import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { HandSpectrumView } from '@/src/components/HandSpectrumView';
import { MahjongTile } from '@/src/components/MahjongTile';
import { ALL_PLAY_TILES, TILE_META_MAP } from '@/src/constants/tiles';
import { THEME } from '@/src/constants/theme';
import { createDefaultHandInput, scoreNexusHand } from '@/src/engine/nexusScorer';
import { fanToMoney } from '@/src/engine/payoutCalculator';
import {
  getActiveRecognizerName,
  PhotoRecognitionResult,
  recognizeMahjongPhoto,
  SIMULATION_PRESETS,
} from '@/src/services/photoRecognizer';
import { useAppStore } from '@/src/store/AppContext';
import { TileId } from '@/src/types/mahjong';

type ReplaceTarget =
  | { kind: 'concealed'; index: number; currentTile: TileId }
  | { kind: 'winning'; currentTile: TileId }
  | null;

export default function PhotoScanScreen() {
  const router = useRouter();
  const { setHandInput, payoutConfig } = useAppStore();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(SIMULATION_PRESETS[0].id);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [scanResult, setScanResult] = useState<PhotoRecognitionResult | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<ReplaceTarget>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runRecognition = async (uri: string, presetOverride?: string) => {
    setErrorMsg(null);
    setIsAnalyzing(true);
    setReplaceTarget(null);
    try {
      const res = await recognizeMahjongPhoto(uri, presetOverride);
      setScanResult(res);
    } catch {
      setErrorMsg('辨識過程發生錯誤，請重試。');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleOpenLiveCamera = async () => {
    setErrorMsg(null);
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
        setErrorMsg('瀏覽器未能直接喚起相機，請改用「從相簿上載」或下方模擬辨識範本。');
        return;
      }
    }
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        setErrorMsg('未獲授權使用相機，你仍可從相簿上載相片或使用下方模擬辨識測試。');
        return;
      }
    }
    setCameraOpen(true);
  };

  const handleCaptureFromCameraView = async () => {
    try {
      if (cameraRef.current) {
        const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
        setCameraOpen(false);
        if (photo?.uri) {
          setImageUri(photo.uri);
          await runRecognition(photo.uri, selectedPresetId);
          return;
        }
      }
    } catch {
      // Fallback to simulated frame if web/virtual device camera has no stream
      setCameraOpen(false);
      const fallbackUri = `simulated://camera_capture_${Date.now()}`;
      setImageUri(fallbackUri);
      await runRecognition(fallbackUri, selectedPresetId);
    }
  };

  const handlePickFromGallery = async () => {
    setErrorMsg(null);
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
      setErrorMsg('無法開啟相簿，請嘗試使用模擬相片辨識流程。');
    }
  };

  const handleRunSimulatedScan = async (presetId: string) => {
    setSelectedPresetId(presetId);
    const virtualUri = `simulated://preset_${presetId}`;
    setImageUri(virtualUri);
    await runRecognition(virtualUri, presetId);
  };

  // Live score of the scanned (and user-corrected) hand
  const liveScannedScore = useMemo(() => {
    if (!scanResult) return null;
    return scoreNexusHand({
      ...createDefaultHandInput(),
      concealedTiles: scanResult.concealedTiles,
      melds: scanResult.melds,
      winningTile: scanResult.winningTile,
      flowers: scanResult.flowers,
      winMethod: scanResult.suggestedWinMethod,
    });
  }, [scanResult]);

  const handleReplaceTile = (newTile: TileId) => {
    if (!scanResult || !replaceTarget) return;
    if (replaceTarget.kind === 'winning') {
      setScanResult({
        ...scanResult,
        winningTile: newTile,
      });
    } else {
      const nextConc = [...scanResult.concealedTiles];
      nextConc[replaceTarget.index] = newTile;
      setScanResult({
        ...scanResult,
        concealedTiles: nextConc,
      });
    }
    setReplaceTarget(null);
  };

  const handleSendToCalculator = () => {
    if (!scanResult) return;
    setHandInput((prev) => ({
      ...prev,
      concealedTiles: [...scanResult.concealedTiles],
      melds: scanResult.melds.map((m) => ({ ...m, tiles: [...m.tiles] })),
      winningTile: scanResult.winningTile,
      flowers: [...scanResult.flowers],
      winMethod: scanResult.suggestedWinMethod,
    }));
    router.push('/(tabs)');
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* Architecture Status Header */}
      <View style={styles.headerBanner}>
        <View style={styles.rowBetween}>
          <Text style={styles.badgeTag}>AI 牌面辨識管道</Text>
          <Text style={styles.adapterText}>{getActiveRecognizerName()}</Text>
        </View>
        <Text style={styles.bannerTitle}>影相／上載相片自動計番</Text>
        <Text style={styles.bannerDesc}>
          拍攝食糊 17 張台牌（手牌、副露及花牌），系統辨識後可點擊任何牌張即時執正，並自動以 NEXUS 番表拆牌計錢。
        </Text>
      </View>

      {/* Camera Viewfinder OR Capture Action Buttons */}
      {cameraOpen ? (
        <View style={styles.cameraBox}>
          <CameraView ref={cameraRef} style={styles.cameraView} facing="back">
            <View style={styles.cameraOverlay}>
              <View style={styles.alignmentFrame}>
                <Text style={styles.alignmentHint}>
                  請將 17 張手牌、副露及花牌橫向置於框內
                </Text>
              </View>
              <View style={styles.cameraBtnRow}>
                <Pressable
                  style={styles.cancelCamBtn}
                  onPress={() => setCameraOpen(false)}
                >
                  <Text style={styles.cancelCamText}>關閉相機</Text>
                </Pressable>
                <Pressable
                  style={styles.shutterBtn}
                  onPress={handleCaptureFromCameraView}
                >
                  <View style={styles.shutterInner} />
                </Pressable>
              </View>
            </View>
          </CameraView>
        </View>
      ) : (
        <View style={styles.actionRow}>
          <Pressable style={styles.primaryActionCard} onPress={handleOpenLiveCamera}>
            <Text style={styles.actionIconGlyph}>攝</Text>
            <Text style={styles.actionTitle}>開啟相機影相</Text>
            <Text style={styles.actionSub}>對準麻雀牌面即時拍攝</Text>
          </Pressable>

          <Pressable style={styles.secondaryActionCard} onPress={handlePickFromGallery}>
            <Text style={styles.actionIconGlyph}>圖</Text>
            <Text style={styles.actionTitle}>從相簿上載</Text>
            <Text style={styles.actionSub}>選取手機內的牌局相片</Text>
          </Pressable>
        </View>
      )}

      {errorMsg ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      {/* Simulated Recognition Presets for testing before connecting YOLO/API */}
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>模擬辨識測試範本（預覽 YOLO／API 輸出流程）</Text>
        <Text style={styles.panelSub}>
          未接駁自訓練 YOLO 模型前，可點選以下台牌實戰牌面模擬影相辨識與互動執牌修正：
        </Text>
        <View style={styles.presetList}>
          {SIMULATION_PRESETS.map((p) => {
            const active = selectedPresetId === p.id && Boolean(scanResult);
            return (
              <Pressable
                key={p.id}
                style={[styles.presetCard, active && styles.presetCardActive]}
                onPress={() => handleRunSimulatedScan(p.id)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.presetTitle}>{p.title}</Text>
                  <Text style={styles.presetSubtitle}>{p.subtitle}</Text>
                </View>
                <Text style={styles.runSimTag}>模擬掃描 →</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Loading Indicator */}
      {isAnalyzing && (
        <View style={styles.loadingCard}>
          <ActivityIndicator size="large" color={THEME.gold} />
          <Text style={styles.loadingText}>正在定位麻雀邊界框並辨識花色與副露…</Text>
        </View>
      )}

      {/* Photo Preview + Bounding Boxes + Interactive Correction + Instant NEXUS Score */}
      {!isAnalyzing && scanResult && (
        <View style={styles.panel}>
          <View style={styles.rowBetween}>
            <Text style={styles.panelTitle}>牌面辨識結果與互動執正</Text>
            <Text style={styles.confBadge}>
              信心度 {(scanResult.averageConfidence * 100).toFixed(1)}%・{scanResult.latencyMs}ms
            </Text>
          </View>

          {/* Image / Simulated Frame Preview with Detection Boxes */}
          <View style={styles.previewBox}>
            {imageUri && !imageUri.startsWith('simulated://') ? (
              <Image source={{ uri: imageUri }} style={styles.uploadedImage} resizeMode="cover" />
            ) : (
              <View style={styles.simulatedTableMat}>
                <Text style={styles.simMatWatermark}>模擬台牌桌面偵測框預覽（{scanResult.detections.length} 個目標框）</Text>
                <View style={styles.simBboxRow}>
                  {scanResult.detections.slice(0, 17).map((d, i) => (
                    <View key={i} style={styles.simDetectionChip}>
                      <Text style={styles.simDetectionLabel}>
                        {TILE_META_MAP[d.tile].shortLabel}
                      </Text>
                      <Text style={styles.simDetectionConf}>
                        {Math.round(d.confidence * 100)}%
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>

          <Text style={styles.noteText}>{scanResult.notes}</Text>

          {/* Interactive Hand Spectrum (Tap any tile to replace if misread!) */}
          <View style={styles.correctionBox}>
            <View style={styles.rowBetween}>
              <Text style={styles.correctionTitle}>點擊下方任何暗手牌或食糊張即可替換修正：</Text>
              <View style={styles.winMethodSwitch}>
                <Pressable
                  style={[
                    styles.miniSwitchBtn,
                    scanResult.suggestedWinMethod === 'zimo' && styles.miniSwitchBtnActive,
                  ]}
                  onPress={() =>
                    setScanResult({ ...scanResult, suggestedWinMethod: 'zimo' })
                  }
                >
                  <Text style={styles.miniSwitchText}>自摸</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.miniSwitchBtn,
                    scanResult.suggestedWinMethod === 'ron' && styles.miniSwitchBtnActive,
                  ]}
                  onPress={() =>
                    setScanResult({ ...scanResult, suggestedWinMethod: 'ron' })
                  }
                >
                  <Text style={styles.miniSwitchText}>出銃</Text>
                </Pressable>
              </View>
            </View>

            <HandSpectrumView
              concealedTiles={scanResult.concealedTiles}
              melds={scanResult.melds}
              winningTile={scanResult.winningTile}
              flowers={scanResult.flowers}
              size="md"
              onPressConcealedTile={(tile, idx) =>
                setReplaceTarget({ kind: 'concealed', index: idx, currentTile: tile })
              }
              onPressWinningTile={() =>
                setReplaceTarget({ kind: 'winning', currentTile: scanResult.winningTile })
              }
            />

            {replaceTarget && (
              <View style={styles.replacementDrawer}>
                <View style={styles.rowBetween}>
                  <Text style={styles.replacementTitle}>
                    替換「{TILE_META_MAP[replaceTarget.currentTile].label}」為：
                  </Text>
                  <Pressable onPress={() => setReplaceTarget(null)}>
                    <Text style={styles.closeDrawerText}>取消</Text>
                  </Pressable>
                </View>
                <View style={styles.replaceTileGrid}>
                  {ALL_PLAY_TILES.map((tm) => (
                    <MahjongTile
                      key={tm.id}
                      tile={tm.id}
                      size="xs"
                      selected={tm.id === replaceTarget.currentTile}
                      onPress={() => handleReplaceTile(tm.id as TileId)}
                    />
                  ))}
                </View>
              </View>
            )}
          </View>

          {/* Instant Automatic NEXUS Score Summary */}
          {liveScannedScore && (
            <View style={styles.instantScoreCard}>
              {liveScannedScore.isValidWin ? (
                <>
                  <View style={styles.rowBetween}>
                    <View>
                      <Text style={styles.instantLabel}>{liveScannedScore.structure.label}</Text>
                      <Text style={styles.instantSub}>
                        單家連底：${fanToMoney(liveScannedScore.totalFanWithDealer, payoutConfig)}（${payoutConfig.baseAmount}底 / ${payoutConfig.fanAmount}番）
                      </Text>
                    </View>
                    <Text style={styles.instantFanBig}>
                      {liveScannedScore.totalFanWithDealer} 番
                    </Text>
                  </View>

                  <View style={styles.tagWrap}>
                    {liveScannedScore.items.map((it, i) => (
                      <View key={`${it.id}_${i}`} style={styles.fanPill}>
                        <Text style={styles.fanPillText}>
                          {it.name} +{it.fan}
                        </Text>
                      </View>
                    ))}
                  </View>
                </>
              ) : (
                <Text style={styles.invalidWarnText}>
                  {liveScannedScore.validationMessage}（請點擊上方認錯的牌張進行修正）
                </Text>
              )}

              <Pressable style={styles.sendCalcBtn} onPress={handleSendToCalculator}>
                <Text style={styles.sendCalcBtnText}>
                  載入完整計番器（設定莊拉／叮牌／記落戰績）→
                </Text>
              </Pressable>
            </View>
          )}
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
  headerBanner: {
    backgroundColor: THEME.bgCard,
    borderRadius: 14,
    padding: 15,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    gap: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  badgeTag: {
    fontSize: 11,
    fontWeight: '800',
    color: '#191306',
    backgroundColor: THEME.gold,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  adapterText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textMuted,
  },
  bannerTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: THEME.text,
    marginTop: 2,
  },
  bannerDesc: {
    fontSize: 12,
    color: THEME.textMuted,
    lineHeight: 18,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  primaryActionCard: {
    flex: 1,
    backgroundColor: THEME.bgElevated,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.gold,
    alignItems: 'center',
    gap: 6,
  },
  secondaryActionCard: {
    flex: 1,
    backgroundColor: THEME.bgElevated,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    alignItems: 'center',
    gap: 6,
  },
  actionIconGlyph: {
    width: 40,
    height: 44,
    borderRadius: 8,
    backgroundColor: THEME.tileFace,
    color: THEME.glyphCrimson,
    textAlign: 'center',
    textAlignVertical: 'center',
    lineHeight: 42,
    fontSize: 20,
    fontWeight: '900',
    overflow: 'hidden',
  },
  actionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.text,
  },
  actionSub: {
    fontSize: 11,
    color: THEME.textMuted,
    textAlign: 'center',
  },
  cameraBox: {
    height: 270,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: THEME.gold,
  },
  cameraView: {
    flex: 1,
  },
  cameraOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.28)',
    justifyContent: 'space-between',
    padding: 16,
  },
  alignmentFrame: {
    marginTop: 24,
    height: 110,
    borderWidth: 2,
    borderColor: THEME.gold,
    borderStyle: 'dashed',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11,30,23,0.35)',
  },
  alignmentHint: {
    color: THEME.text,
    fontSize: 12,
    fontWeight: '700',
  },
  cameraBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cancelCamBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  cancelCamText: {
    color: THEME.text,
    fontSize: 13,
    fontWeight: '700',
  },
  shutterBtn: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 3,
    borderColor: '#FFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: THEME.gold,
  },
  errorBox: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: THEME.crimsonSoft,
    borderWidth: 1,
    borderColor: THEME.crimson,
  },
  errorText: {
    fontSize: 12,
    color: '#FFB4B4',
  },
  panel: {
    backgroundColor: THEME.bgElevated,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 10,
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.text,
  },
  panelSub: {
    fontSize: 12,
    color: THEME.textMuted,
    lineHeight: 17,
  },
  presetList: {
    gap: 8,
  },
  presetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 11,
    borderRadius: 10,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 10,
  },
  presetCardActive: {
    borderColor: THEME.gold,
    backgroundColor: THEME.goldSoft,
  },
  presetTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.text,
  },
  presetSubtitle: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 2,
  },
  runSimTag: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.gold,
  },
  loadingCard: {
    padding: 24,
    borderRadius: 14,
    backgroundColor: THEME.bgElevated,
    borderWidth: 1,
    borderColor: THEME.border,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  confBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6BF0AC',
    backgroundColor: THEME.jadeSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  previewBox: {
    borderRadius: 11,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: THEME.borderStrong,
  },
  uploadedImage: {
    width: '100%',
    height: 170,
  },
  simulatedTableMat: {
    padding: 12,
    backgroundColor: '#0A291D',
    gap: 8,
  },
  simMatWatermark: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textMuted,
  },
  simBboxRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  simDetectionChip: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#3FE08F',
    backgroundColor: 'rgba(40,168,107,0.16)',
    alignItems: 'center',
  },
  simDetectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.text,
  },
  simDetectionConf: {
    fontSize: 9,
    color: '#6BF0AC',
  },
  noteText: {
    fontSize: 11,
    color: THEME.textMuted,
    lineHeight: 16,
  },
  correctionBox: {
    padding: 11,
    borderRadius: 11,
    backgroundColor: THEME.bgInput,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
  },
  correctionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.gold,
  },
  winMethodSwitch: {
    flexDirection: 'row',
    gap: 5,
  },
  miniSwitchBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: THEME.border,
    backgroundColor: THEME.bgElevated,
  },
  miniSwitchBtnActive: {
    borderColor: THEME.jade,
    backgroundColor: THEME.jadeSoft,
  },
  miniSwitchText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.text,
  },
  replacementDrawer: {
    marginTop: 4,
    padding: 10,
    borderRadius: 10,
    backgroundColor: THEME.bgElevated,
    borderWidth: 1,
    borderColor: THEME.gold,
    gap: 8,
  },
  replacementTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.text,
  },
  closeDrawerText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.gold,
  },
  replaceTileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  instantScoreCard: {
    padding: 13,
    borderRadius: 12,
    backgroundColor: THEME.bgCard,
    borderWidth: 1,
    borderColor: THEME.gold,
    gap: 10,
  },
  instantLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.text,
  },
  instantSub: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 2,
  },
  instantFanBig: {
    fontSize: 24,
    fontWeight: '900',
    color: THEME.gold,
  },
  tagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  fanPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: THEME.goldSoft,
    borderWidth: 1,
    borderColor: 'rgba(224,177,83,0.45)',
  },
  fanPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.gold,
  },
  invalidWarnText: {
    fontSize: 12,
    color: '#FFA5A5',
    lineHeight: 18,
  },
  sendCalcBtn: {
    backgroundColor: THEME.gold,
    paddingVertical: 11,
    borderRadius: 9,
    alignItems: 'center',
  },
  sendCalcBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#1A1305',
  },
});
