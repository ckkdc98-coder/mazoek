# Mazoek — NEXUS 十六張台牌計番・計錢・牌譜・影相辨識 App

以 **React Native (Expo SDK 58 + Expo Router + TypeScript)** 開發的港式十六張台灣麻雀（NEXUS 台牌番表）跨平台手機應用程式，支援 **iOS、Android 及 Web**。

## 核心功能

1. **NEXUS 台牌自動拆牌計番與計錢器** (`app/(tabs)/index.tsx`)
   - 完整支援十六張台牌（食糊 17 張有效牌）四大結構自動最高番拆解：
     - 標準 **五面子＋一將眼**（含明暗順、明暗刻、明暗槓、獨獨／假獨／對碰／將眼判別）
     - **嚦咕嚦咕／八扉嚦咕**（7 對＋1 刻、四歸拆對、三元／四喜嚦咕、三色同對、三至八連對）
     - **十六不搭／十六扉不搭**（含不搭三相、不搭雜龍明暗判別）
     - **台牌十三么／十三扉十三么\***（13 么九番字＋1 組面子＋1 對將眼）
   - 自訂 **「底」** 與 **「每番金額」**（`底 + 總番數 × 每番金額`），自動處理自摸三家付、出銃單家付、莊家 `1` 番及拉莊連莊 `1 + 2n` 番計算。

2. **影相／相簿上載自動執牌計番** (`app/(tabs)/scan.tsx`, `src/services/photoRecognizer.ts`)
   - 支援手機相機取景拍攝及相簿選圖，內置互動執牌修正器（點擊任何辨識牌張即可一鍵替換）及模擬辨識測試範本。
   - 預留標準 `TileRecognizerAdapter` 接口，只需呼叫 `registerTileRecognizer(adapter)` 即可無縫接入自訓練 YOLO (ONNX / TFLite) 或雲端 Vision API。

3. **完整 161 項 NEXUS 番表與 17 張牌譜圖鑑** (`app/(tabs)/encyclopedia.tsx`, `src/data/nexusFanTable.ts`)
   - 收錄 NEXUS 台牌番表全部 **161 項** 番種與底數獎罰細則。
   - 提供 **「牌譜圖鑑模式」**（附 17 張麻雀視覺圖例與一鍵送入計番器試算）及 **「原版 NEXUS 番表速查模式」**。

4. **四家即時記分板與對局牌譜歷史紀錄** (`app/(tabs)/records.tsx`, `src/store/AppContext.tsx`)
   - 四家（東南西北）即時銀碼結算、圈風與連莊自動輪轉、本機持久化儲存。
   - 內置 NEXUS 即時底數獎罰快捷面板：**暗槓**（收每門一底）、**圍骰**（收每門一底）、**追三**（罰每門一底）、**追四（么九番字）**（罰每門一底）、**追四（非么九番字）**（罰每門兩底）。
   - 每鋪食糊自動保存完整 17 張牌譜，隨時重溫及載入計番器複算。

## 啟動與測試

```bash
# 安裝依賴
npm install

# 啟動 Expo 開發伺服器（可用 Expo Go 掃描 QR Code 於 iOS / Android 預覽）
npm run start

# 瀏覽器 Web 模式預覽
npm run web

# 執行 TypeScript 檢查及 161 項 NEXUS 番表引擎測試
npx tsc --noEmit
npx tsx scripts/verifyNexusEngine.ts
```
