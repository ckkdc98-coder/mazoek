import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { makeMeld, parseTiles, WIND_LABELS } from '@/src/constants/tiles';
import { createDefaultHandInput, scoreNexusHand } from '@/src/engine/nexusScorer';
import {
  calculateInstantEventPayout,
  calculateWinPayout,
  DEFAULT_PAYOUT_CONFIG,
  INSTANT_EVENT_META,
} from '@/src/engine/payoutCalculator';
import {
  FanExamplePreset,
  HandInput,
  InstantEventType,
  MatchRoundRecord,
  MatchSession,
  PayoutConfig,
  PlayerSeat,
  ScoreResult,
  WindIndex,
  WinMethod,
} from '@/src/types/mahjong';

const STORAGE_KEY_MATCH = '@mazoek/match_session_v1';
const STORAGE_KEY_ARCHIVES = '@mazoek/archived_sessions_v1';

function buildInitialHand(): HandInput {
  return {
    ...createDefaultHandInput(),
    concealedTiles: parseTiles('123m 456m 789m 234m 55m 67m'),
    melds: [],
    winningTile: 'm8',
    flowers: ['f1', 'f5'],
    seatWind: 1,
    roundWind: 1,
    winMethod: 'zimo',
    isDealer: true,
    dealerStreak: 0,
    dingType: 'ding',
  };
}

function buildSeedMatchSession(): MatchSession {
  const config: PayoutConfig = { ...DEFAULT_PAYOUT_CONFIG };

  // Seed 2 realistic historical records (1 winning 牌譜 + 1 追四 instant event) so 戰績/牌譜 is immediately rich
  const sampleHand1: HandInput = {
    ...createDefaultHandInput(),
    concealedTiles: parseTiles('345m 345p 345s 789m 55p 23s'),
    melds: [],
    winningTile: 's4',
    flowers: ['f1'],
    seatWind: 1,
    roundWind: 1,
    winMethod: 'zimo',
    isDealer: true,
    dealerStreak: 0,
    dingType: 'ding',
  };
  const score1 = scoreNexusHand(sampleHand1);
  const payout1 = calculateWinPayout({
    config,
    score: score1,
    winMethod: 'zimo',
    winnerSeat: 0,
    dealerSeat: 0,
    dealerStreak: 0,
  });

  const instant2 = calculateInstantEventPayout({
    config,
    eventType: 'ankan',
    actorSeat: 2,
  });

  const sampleHand3: HandInput = {
    ...createDefaultHandInput(),
    concealedTiles: parseTiles('BBB 222p 55p 88p'),
    melds: [makeMeld('pon', 'RRR', '1'), makeMeld('pon', 'GGG', '2')],
    winningTile: 'p8',
    flowers: ['f2'],
    seatWind: 2,
    roundWind: 1,
    winMethod: 'ron',
    isDealer: false,
    dealerStreak: 1,
    dingType: 'none',
  };
  const score3 = scoreNexusHand(sampleHand3);
  const payout3 = calculateWinPayout({
    config,
    score: score3,
    winMethod: 'ron',
    winnerSeat: 1,
    discarderSeat: 0,
    dealerSeat: 0,
    dealerStreak: 1,
  });

  const balances: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    balances[i] = payout1.deltas[i] + instant2.deltas[i] + payout3.deltas[i];
  }

  const now = Date.now();
  return {
    id: `session_${now}`,
    name: 'NEXUS 台牌雀局 #1',
    createdAt: now - 3600 * 1000,
    config,
    players: [
      { seat: 0, name: '阿東', balance: balances[0] },
      { seat: 1, name: '阿南', balance: balances[1] },
      { seat: 2, name: '阿西', balance: balances[2] },
      { seat: 3, name: '阿北', balance: balances[3] },
    ],
    roundWind: 1,
    dealerSeat: 1,
    dealerStreak: 0,
    records: [
      {
        id: 'seed_rec_3',
        timestamp: now - 600 * 1000,
        roundWind: 1,
        dealerSeat: 0,
        dealerStreak: 1,
        kind: 'win',
        title: `阿南 食糊 阿東（${score3.handFan + 3}番）`,
        subtitle: score3.items.map((x) => `${x.name}${x.fan}`).join('・'),
        deltas: payout3.deltas,
        handSnapshot: {
          winnerSeat: 1,
          discarderSeat: 0,
          handInput: sampleHand3,
          scoreResult: score3,
        },
      },
      {
        id: 'seed_rec_2',
        timestamp: now - 1400 * 1000,
        roundWind: 1,
        dealerSeat: 0,
        dealerStreak: 1,
        kind: 'instant',
        title: '阿西 開暗槓',
        subtitle: `收每門一底（每家 $${config.baseAmount}）`,
        deltas: instant2.deltas,
        instantSnapshot: {
          eventType: 'ankan',
          actorSeat: 2,
          baseMultiplierPerOpponent: 1,
        },
      },
      {
        id: 'seed_rec_1',
        timestamp: now - 2400 * 1000,
        roundWind: 1,
        dealerSeat: 0,
        dealerStreak: 0,
        kind: 'win',
        title: `阿東 自摸（${score1.totalFanWithDealer}番）`,
        subtitle: score1.items.map((x) => `${x.name}${x.fan}`).join('・'),
        deltas: payout1.deltas,
        handSnapshot: {
          winnerSeat: 0,
          handInput: sampleHand1,
          scoreResult: score1,
        },
      },
    ],
  };
}

interface AppContextValue {
  handInput: HandInput;
  setHandInput: React.Dispatch<React.SetStateAction<HandInput>>;
  resetHandInput: () => void;
  loadExampleIntoCalculator: (preset: FanExamplePreset) => void;
  scoreResult: ScoreResult;
  payoutConfig: PayoutConfig;
  updatePayoutConfig: (cfg: PayoutConfig) => void;
  matchSession: MatchSession;
  archivedSessions: MatchSession[];
  updatePlayerName: (seat: PlayerSeat, name: string) => void;
  recordWinningHandToMatch: (params: {
    winnerSeat: PlayerSeat;
    discarderSeat?: PlayerSeat;
    customHand?: HandInput;
    customScore?: ScoreResult;
  }) => void;
  recordQuickFanWinToMatch: (params: {
    winnerSeat: PlayerSeat;
    winMethod: WinMethod;
    discarderSeat?: PlayerSeat;
    handFan: number;
    note?: string;
  }) => void;
  recordInstantEventToMatch: (eventType: InstantEventType, actorSeat: PlayerSeat) => void;
  recordDrawRoundToMatch: () => void;
  undoLastMatchRecord: () => void;
  startNewMatchSession: (sessionName?: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [handInput, setHandInput] = useState<HandInput>(() => buildInitialHand());
  const [matchSession, setMatchSession] = useState<MatchSession>(() => buildSeedMatchSession());
  const [archivedSessions, setArchivedSessions] = useState<MatchSession[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [rawMatch, rawArch] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_MATCH),
          AsyncStorage.getItem(STORAGE_KEY_ARCHIVES),
        ]);
        if (rawMatch) {
          setMatchSession(JSON.parse(rawMatch));
        }
        if (rawArch) {
          setArchivedSessions(JSON.parse(rawArch));
        }
      } catch {
        // Ignore storage read error and fall back to seed
      } finally {
        setHydrated(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY_MATCH, JSON.stringify(matchSession)).catch(() => {});
  }, [matchSession, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY_ARCHIVES, JSON.stringify(archivedSessions)).catch(() => {});
  }, [archivedSessions, hydrated]);

  const scoreResult = useMemo(() => scoreNexusHand(handInput), [handInput]);

  const resetHandInput = useCallback(() => {
    setHandInput(createDefaultHandInput());
  }, []);

  const loadExampleIntoCalculator = useCallback((preset: FanExamplePreset) => {
    setHandInput({
      ...createDefaultHandInput(),
      concealedTiles: [...preset.concealedTiles],
      melds: preset.melds ? preset.melds.map((m) => ({ ...m, tiles: [...m.tiles] })) : [],
      winningTile: preset.winningTile,
      flowers: preset.flowers ? [...preset.flowers] : [],
      winMethod: preset.winMethod ?? 'zimo',
      seatWind: preset.seatWind ?? 1,
      roundWind: preset.roundWind ?? 1,
      dingType: preset.dingType ?? 'none',
    });
  }, []);

  const updatePayoutConfig = useCallback((cfg: PayoutConfig) => {
    setMatchSession((prev) => ({
      ...prev,
      config: {
        baseAmount: Math.max(0, cfg.baseAmount),
        fanAmount: Math.max(0, cfg.fanAmount),
      },
    }));
  }, []);

  const updatePlayerName = useCallback((seat: PlayerSeat, name: string) => {
    setMatchSession((prev) => {
      const nextPlayers = prev.players.map((p) =>
        p.seat === seat ? { ...p, name: name.trim() || p.name } : p
      ) as MatchSession['players'];
      return { ...prev, players: nextPlayers };
    });
  }, []);

  const recordWinningHandToMatch = useCallback(
    (params: {
      winnerSeat: PlayerSeat;
      discarderSeat?: PlayerSeat;
      customHand?: HandInput;
      customScore?: ScoreResult;
    }) => {
      const targetHand = params.customHand ?? handInput;
      const targetScore = params.customScore ?? scoreNexusHand(targetHand);
      if (!targetScore.isValidWin) return;

      setMatchSession((prev) => {
        const payout = calculateWinPayout({
          config: prev.config,
          score: targetScore,
          winMethod: targetHand.winMethod,
          winnerSeat: params.winnerSeat,
          discarderSeat: params.discarderSeat,
          dealerSeat: prev.dealerSeat,
          dealerStreak: prev.dealerStreak,
        });

        const nextPlayers = prev.players.map((p, i) => ({
          ...p,
          balance: p.balance + payout.deltas[i],
        })) as MatchSession['players'];

        const winnerName = prev.players[params.winnerSeat].name;
        const discarderName =
          params.discarderSeat !== undefined ? prev.players[params.discarderSeat].name : '';
        const maxFanApplied = Math.max(...payout.transfers.map((t) => t.fanApplied), targetScore.handFan);

        const rec: MatchRoundRecord = {
          id: `rec_${Date.now()}`,
          timestamp: Date.now(),
          roundWind: prev.roundWind,
          dealerSeat: prev.dealerSeat,
          dealerStreak: prev.dealerStreak,
          kind: 'win',
          title:
            targetHand.winMethod === 'zimo'
              ? `${winnerName} 自摸（最高 ${maxFanApplied} 番）`
              : `${winnerName} 食 ${discarderName}（${maxFanApplied} 番）`,
          subtitle: targetScore.items.map((x) => `${x.name}${x.fan}`).join('・'),
          deltas: payout.deltas,
          handSnapshot: {
            winnerSeat: params.winnerSeat,
            discarderSeat: params.discarderSeat,
            handInput: JSON.parse(JSON.stringify(targetHand)),
            scoreResult: JSON.parse(JSON.stringify(targetScore)),
          },
        };

        // Dealer rotation rule: if dealer wins -> streak + 1; else rotate dealer to next seat & advance roundWind on wrap
        let nextDealer = prev.dealerSeat;
        let nextStreak = prev.dealerStreak;
        let nextRoundWind = prev.roundWind;
        if (params.winnerSeat === prev.dealerSeat) {
          nextStreak = prev.dealerStreak + 1;
        } else {
          nextStreak = 0;
          nextDealer = (((prev.dealerSeat + 1) % 4) as PlayerSeat);
          if (nextDealer === 0) {
            nextRoundWind = ((prev.roundWind % 4) + 1) as WindIndex;
          }
        }

        return {
          ...prev,
          players: nextPlayers,
          dealerSeat: nextDealer,
          dealerStreak: nextStreak,
          roundWind: nextRoundWind,
          records: [rec, ...prev.records],
        };
      });
    },
    [handInput]
  );

  const recordInstantEventToMatch = useCallback(
    (eventType: InstantEventType, actorSeat: PlayerSeat) => {
      setMatchSession((prev) => {
        const meta = INSTANT_EVENT_META[eventType];
        const payout = calculateInstantEventPayout({
          config: prev.config,
          eventType,
          actorSeat,
        });
        const nextPlayers = prev.players.map((p, i) => ({
          ...p,
          balance: p.balance + payout.deltas[i],
        })) as MatchSession['players'];

        const actorName = prev.players[actorSeat].name;
        const rec: MatchRoundRecord = {
          id: `inst_${Date.now()}`,
          timestamp: Date.now(),
          roundWind: prev.roundWind,
          dealerSeat: prev.dealerSeat,
          dealerStreak: prev.dealerStreak,
          kind: 'instant',
          title: `${actorName}・${meta.title}`,
          subtitle: `${meta.ruleText}（每家 $${Math.abs(meta.signedBasePerOpponent) * prev.config.baseAmount}）`,
          deltas: payout.deltas,
          instantSnapshot: {
            eventType,
            actorSeat,
            baseMultiplierPerOpponent: meta.signedBasePerOpponent,
          },
        };

        return {
          ...prev,
          players: nextPlayers,
          records: [rec, ...prev.records],
        };
      });
    },
    []
  );

  const recordDrawRoundToMatch = useCallback(() => {
    setMatchSession((prev) => {
      const dealerName = prev.players[prev.dealerSeat].name;
      const rec: MatchRoundRecord = {
        id: `draw_${Date.now()}`,
        timestamp: Date.now(),
        roundWind: prev.roundWind,
        dealerSeat: prev.dealerSeat,
        dealerStreak: prev.dealerStreak,
        kind: 'draw',
        title: `臭局流局（${WIND_LABELS[prev.roundWind]}圈・${dealerName}連莊）`,
        subtitle: `莊家連莊次數升至 ${prev.dealerStreak + 1}（下鋪拉莊 ${1 + 2 * (prev.dealerStreak + 1)} 番）`,
        deltas: [0, 0, 0, 0],
      };
      return {
        ...prev,
        dealerStreak: prev.dealerStreak + 1,
        records: [rec, ...prev.records],
      };
    });
  }, []);

  const undoLastMatchRecord = useCallback(() => {
    setMatchSession((prev) => {
      if (prev.records.length === 0) return prev;
      const [latest, ...rest] = prev.records;
      const nextPlayers = prev.players.map((p, i) => ({
        ...p,
        balance: p.balance - latest.deltas[i],
      })) as MatchSession['players'];
      return {
        ...prev,
        players: nextPlayers,
        roundWind: latest.roundWind,
        dealerSeat: latest.dealerSeat,
        dealerStreak: latest.dealerStreak,
        records: rest,
      };
    });
  }, []);

  const startNewMatchSession = useCallback((sessionName?: string) => {
    setMatchSession((prev) => {
      if (prev.records.length > 0) {
        setArchivedSessions((arch) => [prev, ...arch].slice(0, 20));
      }
      const now = Date.now();
      return {
        id: `session_${now}`,
        name: sessionName?.trim() || `NEXUS 台牌雀局 ${new Date(now).toLocaleDateString('zh-HK')}`,
        createdAt: now,
        config: { ...prev.config },
        players: prev.players.map((p) => ({ ...p, balance: 0 })) as MatchSession['players'],
        roundWind: 1,
        dealerSeat: 0,
        dealerStreak: 0,
        records: [],
      };
    });
  }, []);

  const recordQuickFanWinToMatch = useCallback(
    (params: {
      winnerSeat: PlayerSeat;
      winMethod: WinMethod;
      discarderSeat?: PlayerSeat;
      handFan: number;
      note?: string;
    }) => {
      const cleanFan = Math.max(0, Math.round(params.handFan));
      const syntheticScore: ScoreResult = {
        isValidWin: true,
        structure: { kind: 'standard', label: '快速番數入數', melds: [] },
        items: [
          {
            id: 'quick_fan',
            name: params.note?.trim() || '牌面番數',
            fan: cleanFan,
            reason: '快速計分輸入',
          },
        ],
        handFan: cleanFan,
        dealerFan: 0,
        totalFanWithDealer: cleanFan,
      };

      setMatchSession((prev) => {
        const payout = calculateWinPayout({
          config: prev.config,
          score: syntheticScore,
          winMethod: params.winMethod,
          winnerSeat: params.winnerSeat,
          discarderSeat: params.discarderSeat,
          dealerSeat: prev.dealerSeat,
          dealerStreak: prev.dealerStreak,
        });

        const nextPlayers = prev.players.map((p, i) => ({
          ...p,
          balance: p.balance + payout.deltas[i],
        })) as MatchSession['players'];

        const winnerName = prev.players[params.winnerSeat].name;
        const discarderName =
          params.discarderSeat !== undefined ? prev.players[params.discarderSeat].name : '';
        const maxFanApplied = Math.max(...payout.transfers.map((t) => t.fanApplied), cleanFan);

        const rec: MatchRoundRecord = {
          id: `qrec_${Date.now()}`,
          timestamp: Date.now(),
          roundWind: prev.roundWind,
          dealerSeat: prev.dealerSeat,
          dealerStreak: prev.dealerStreak,
          kind: 'win',
          title:
            params.winMethod === 'zimo'
              ? `${winnerName} 自摸（最高 ${maxFanApplied} 番）`
              : `${winnerName} 食 ${discarderName}（${maxFanApplied} 番）`,
          subtitle: params.note?.trim()
            ? `快速入數：${params.note.trim()}（牌面 ${cleanFan} 番）`
            : `快速入數：牌面 ${cleanFan} 番`,
          deltas: payout.deltas,
        };

        let nextDealer = prev.dealerSeat;
        let nextStreak = prev.dealerStreak;
        let nextRoundWind = prev.roundWind;
        if (params.winnerSeat === prev.dealerSeat) {
          nextStreak = prev.dealerStreak + 1;
        } else {
          nextStreak = 0;
          nextDealer = (((prev.dealerSeat + 1) % 4) as PlayerSeat);
          if (nextDealer === 0) {
            nextRoundWind = ((prev.roundWind % 4) + 1) as WindIndex;
          }
        }

        return {
          ...prev,
          players: nextPlayers,
          dealerSeat: nextDealer,
          dealerStreak: nextStreak,
          roundWind: nextRoundWind,
          records: [rec, ...prev.records],
        };
      });
    },
    []
  );

  const value = useMemo<AppContextValue>(
    () => ({
      handInput,
      setHandInput,
      resetHandInput,
      loadExampleIntoCalculator,
      scoreResult,
      payoutConfig: matchSession.config,
      updatePayoutConfig,
      matchSession,
      archivedSessions,
      updatePlayerName,
      recordWinningHandToMatch,
      recordQuickFanWinToMatch,
      recordInstantEventToMatch,
      recordDrawRoundToMatch,
      undoLastMatchRecord,
      startNewMatchSession,
    }),
    [
      handInput,
      resetHandInput,
      loadExampleIntoCalculator,
      scoreResult,
      matchSession,
      archivedSessions,
      updatePayoutConfig,
      updatePlayerName,
      recordWinningHandToMatch,
      recordQuickFanWinToMatch,
      recordInstantEventToMatch,
      recordDrawRoundToMatch,
      undoLastMatchRecord,
      startNewMatchSession,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppStore must be used inside AppProvider');
  }
  return ctx;
}
