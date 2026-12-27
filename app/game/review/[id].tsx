import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import type { JGOFAIReview } from 'goban-engine';
import { SkiaGoban } from '@/components/goban/SkiaGoban';
import { NativeButton } from '@/components/ui/NativeButton';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { StatusBanner } from '@/components/ui/StatusBanner';
import {
  AdaptiveGlassGroup,
  AdaptiveSurface,
  canUseLiquidGlass,
} from '@/components/ui/AdaptiveSurface';
import { ReviewWinrateChart } from '@/components/ui/ReviewWinrateChart';
import {
  AlternativeReasonIcon,
  CANDIDATE_RANK_STYLES,
  getMoveQualityVisual,
  MoveQualityIcon,
} from '@/components/ui/ReviewQualityIcons';
import {
  GoEngineAdapter,
  ogsSgfToCoord,
} from '@/domain/go-engine/GoEngineAdapter';
import type {
  BoardAnnotation,
  BoardSnapshot,
  GameSetupConfig,
  Ruleset,
  SupportedBoardSize,
} from '@/domain/go-engine/types';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import { getStoredGameById } from '@/services/storage/sqlite';
import { ogsApi } from '@/services/api/ogsApi';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { useSettingsStore } from '@/stores/settingsStore';
import {
  buildAnalysisFromOgsAiReview,
  buildLocalGameAnalysis,
  type CandidateAlternative,
  type GameAnalysisReport,
  type MoveQuality,
} from '@/features/review/gameAnalysis';

function parseRawMoves(
  rawMoves: Array<[number, number, ...unknown[]] | string> | undefined,
): Array<{ x: number; y: number }> {
  if (!Array.isArray(rawMoves)) return [];
  return rawMoves.map((entry) => {
    if (
      Array.isArray(entry) &&
      typeof entry[0] === 'number' &&
      typeof entry[1] === 'number'
    ) {
      return { x: entry[0], y: entry[1] };
    }
    if (typeof entry === 'string') {
      return ogsSgfToCoord(entry);
    }
    return { x: -1, y: -1 };
  });
}

function pickBestAiReview(
  embedded?: Record<string, JGOFAIReview>,
  fetched?: JGOFAIReview[],
): JGOFAIReview | null {
  const candidates: JGOFAIReview[] = [
    ...(embedded ? Object.values(embedded) : []),
    ...(fetched ?? []),
  ].filter(
    (r) =>
      Boolean(r) &&
      ((Array.isArray(r.win_rates) && r.win_rates.length > 1) ||
        (r.moves && Object.keys(r.moves).length > 0)),
  );

  if (candidates.length === 0) return null;
  // Prefer full review over fast review, and higher playouts/visits
  candidates.sort((a, b) => {
    if (a.type === 'full' && b.type !== 'full') return -1;
    if (b.type === 'full' && a.type !== 'full') return 1;
    return (b.visits ?? b.playouts ?? 0) - (a.visits ?? a.playouts ?? 0);
  });
  return candidates[0] ?? null;
}

export default function GameReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { theme, rt } = useUnistyles();
  const isDark = rt.themeName === 'dark';
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const settings = useSettingsStore();

  const engineRef = useRef<GoEngineAdapter | null>(null);
  const [snapshot, setSnapshot] = useState<BoardSnapshot | null>(null);
  const [totalMoves, setTotalMoves] = useState(0);
  const [isVariation, setIsVariation] = useState(false);
  const [title, setTitle] = useState(t('game.reviewGame'));
  const [players, setPlayers] = useState<{ black: string; white: string }>({
    black: t('common.black'),
    white: t('common.white'),
  });
  const [analysis, setAnalysis] = useState<GameAnalysisReport | null>(null);
  const [showHints, setShowHints] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
      setLoadError(null);
      const gameId = id ?? '';
      let config: GameSetupConfig | null = null;
      let ogsAiReview: JGOFAIReview | null = null;

      // 1. Check active session in memory (clone moves so review navigation never mutates live game)
      const activeSession = useActiveGameStore.getState().sessions[gameId];
      const activeEngine = useActiveGameStore.getState().getEngine(gameId);
      if (activeSession && activeEngine) {
        config = {
          ...activeSession.config,
          moves: activeEngine.moves.map((m) => ({ x: m.x, y: m.y })),
          phase: 'play',
        };
      }

      // 2. Check offline SQLite stored game
      if (!config) {
        const stored = await getStoredGameById(gameId);
        if (stored) {
          const parsedMoves = JSON.parse(stored.movesJson) as Array<{
            x: number;
            y: number;
          }>;
          config = {
            id: stored.id,
            width: stored.width as SupportedBoardSize,
            height: stored.height as SupportedBoardSize,
            rules: stored.rules as Ruleset,
            handicap: stored.handicap,
            komi: stored.komi,
            timeControl: CLOCK_PRESETS.none,
            blackName: stored.blackName,
            whiteName: stored.whiteName,
            moves: parsedMoves,
            phase: 'play',
          };
        }
      }

      // 3. Fetch full game + OGS KataGo AI review when reviewing an OGS game
      if (gameId.startsWith('ogs-')) {
        const ogsNumericId = Number(gameId.slice(4));
        if (Number.isFinite(ogsNumericId)) {
          try {
            const [detail, reviews] = await Promise.all([
              config ? Promise.resolve(null) : ogsApi.fetchGameDetail(ogsNumericId),
              ogsApi.fetchGameAiReviews(ogsNumericId),
            ]);

            if (!config && detail) {
              const gd = detail.gamedata;
              const width = (gd?.width ?? detail.width ?? 19) as SupportedBoardSize;
              const height = (gd?.height ?? detail.height ?? 19) as SupportedBoardSize;
              config = {
                id: gameId,
                width,
                height,
                rules: (gd?.rules ?? detail.rules ?? 'japanese') as Ruleset,
                handicap: gd?.handicap ?? detail.handicap ?? 0,
                komi: gd?.komi ?? detail.komi,
                timeControl: gd?.time_control ?? CLOCK_PRESETS.none,
                blackName:
                  gd?.players?.black?.username ??
                  detail.players?.black?.username ??
                  'Black',
                whiteName:
                  gd?.players?.white?.username ??
                  detail.players?.white?.username ??
                  'White',
                initialPlayer: gd?.initial_player,
                initialState: gd?.initial_state,
                moves: parseRawMoves(gd?.moves),
                phase: 'play',
              };
            }

            ogsAiReview = pickBestAiReview(detail?.gamedata?.ai_reviews, reviews);
          } catch {
            // If offline or unreachable, fall back gracefully if we already have local config
          }
        }
      }

      if (!active) return;

      if (!config) {
        setLoadError(t('review.loadError'));
        return;
      }

      const adapter = new GoEngineAdapter(config);
      engineRef.current = adapter;
      setTitle(`${config.blackName} vs ${config.whiteName}`);
      setPlayers({ black: config.blackName, white: config.whiteName });
      setTotalMoves(adapter.totalMoves);
      setIsVariation(false);
      setSnapshot(adapter.getSnapshot());

      const report = ogsAiReview
        ? buildAnalysisFromOgsAiReview(config, ogsAiReview)
        : buildLocalGameAnalysis(config);
      setAnalysis(report);
    };

    void load();
    return () => {
      active = false;
    };
  }, [id, t]);

  const syncFromEngine = () => {
    const engine = engineRef.current;
    if (!engine) return;
    setSnapshot(engine.getSnapshot());
    setIsVariation(engine.isOnVariationBranch());
  };

  const jumpToMove = (moveNum: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.jumpToMoveNumber(moveNum);
    syncFromEngine();
  };

  const stepBy = (delta: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (delta === -1) {
      engine.showPrevious();
      syncFromEngine();
      return;
    }
    if (delta === 1) {
      engine.showNext();
      syncFromEngine();
      return;
    }
    const cur = engine.getSnapshot().moveNumber;
    jumpToMove(cur + delta);
  };

  const exploreAlternative = (alt: CandidateAlternative) => {
    const engine = engineRef.current;
    if (!engine || !snapshot) return;
    // Jump back to the position BEFORE the current move and play the candidate line!
    const baseMove = Math.max(0, snapshot.moveNumber - 1);
    engine.jumpToMoveNumber(baseMove);
    for (const pt of alt.sequence.slice(0, 4)) {
      if (pt.x < 0 || pt.y < 0) break;
      const res = engine.playVariationMove(pt.x, pt.y);
      if (!res.ok) break;
    }
    syncFromEngine();
  };

  const currentMoveAnalysis = useMemo(() => {
    if (!analysis || !snapshot || isVariation || snapshot.moveNumber <= 0) {
      return null;
    }
    return analysis.moves[snapshot.moveNumber - 1] ?? null;
  }, [analysis, isVariation, snapshot]);

  const boardAnnotations = useMemo<BoardAnnotation[]>(() => {
    if (!showHints || !currentMoveAnalysis || isVariation) return [];
    const list: BoardAnnotation[] = [];

    // 1. Color-coded quality ring + corner icon around the played stone itself
    if (!currentMoveAnalysis.isPass && currentMoveAnalysis.coord.x >= 0) {
      const qVis = getMoveQualityVisual(currentMoveAnalysis.quality, isDark);
      list.push({
        x: currentMoveAnalysis.coord.x,
        y: currentMoveAnalysis.coord.y,
        kind: 'quality_ring',
        color: qVis.color,
        label: qVis.boardSymbol,
      });
    }

    // 2. Color-coded candidate alternative moves directly on empty intersections (★ emerald, B indigo, C amber)
    currentMoveAnalysis.alternatives.forEach((alt, idx) => {
      const rankSpec = CANDIDATE_RANK_STYLES[idx];
      if (!rankSpec) return;
      list.push({
        x: alt.coord.x,
        y: alt.coord.y,
        kind: 'candidate',
        color: rankSpec.color,
        label: rankSpec.boardSymbol,
      });
    });
    return list;
  }, [currentMoveAnalysis, isDark, isVariation, showHints]);

  const qualityStyle = (quality: MoveQuality) => {
    const vis = getMoveQualityVisual(quality, isDark);
    const labelMap: Record<MoveQuality, string> = {
      excellent: t('review.qualityExcellent'),
      good: t('review.qualityGood'),
      inaccuracy: t('review.qualityInaccuracy'),
      mistake: t('review.qualityMistake'),
      blunder: t('review.qualityBlunder'),
    };
    return {
      label: labelMap[quality],
      bg: vis.tintBg,
      fg: vis.color,
    };
  };

  const formatScoreLead = (lead: number): string => {
    if (Math.abs(lead) < 0.3) return t('review.leadEven');
    if (lead > 0) return t('review.leadBlack', { pts: lead.toFixed(1) });
    return t('review.leadWhite', { pts: Math.abs(lead).toFixed(1) });
  };

  if (loadError) {
    return (
      <>
        <Stack.Screen options={{ title: t('game.reviewGame') }} />
        <View style={styles.center}>
          <StatusBanner message={loadError} tone="danger" />
        </View>
      </>
    );
  }

  if (!snapshot || !engineRef.current) {
    return (
      <>
        <Stack.Screen options={{ title: t('game.reviewGame') }} />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.accent} />
          <Text style={styles.muted}>{t('common.loading')}</Text>
        </View>
      </>
    );
  }

  const engine = engineRef.current;
  const boardMaxWidth = Math.min(windowWidth - 28, 380);
  const curScoreLead =
    analysis?.scoreLeads[Math.min(snapshot.moveNumber, totalMoves)] ?? 0;

  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <NativeButton
              size="sm"
              variant={showHints ? 'primary' : 'secondary'}
              label={showHints ? t('review.hideHints') : t('review.showHints')}
              onPress={() => setShowHints((v) => !v)}
            />
          ),
        }}
      />

      <View style={styles.screen}>
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Variation Branch Indicator */}
          {isVariation ? (
            <View style={styles.variationBanner}>
              <Text style={styles.variationText}>
                {t('review.variationBadge', { move: snapshot.moveNumber })}
              </Text>
              <NativeButton
                size="sm"
                variant="primary"
                label={t('review.returnToGame')}
                onPress={() => {
                  engine.returnToTrunk();
                  syncFromEngine();
                }}
              />
            </View>
          ) : null}

          {/* Interactive Goban with candidate move overlays */}
          <View style={styles.boardWrap}>
            <SkiaGoban
              snapshot={snapshot}
              maxWidth={boardMaxWidth}
              annotations={boardAnnotations}
              showCoordinates={settings.showCoordinates}
              hapticsEnabled={settings.hapticsEnabled}
              onIntersectionPress={(c) => {
                const res = engine.playVariationMove(c.x, c.y);
                if (res.ok) {
                  syncFromEngine();
                }
              }}
            />
          </View>

          {/* Current Move Quality & Alternatives Card */}
          <SurfaceCard style={styles.card}>
            {currentMoveAnalysis ? (
              <>
                <View style={styles.rowBetween}>
                  <View style={styles.moveTitleGroup}>
                    <View
                      style={[
                        styles.stoneDot,
                        currentMoveAnalysis.color === 'black'
                          ? styles.blackDot
                          : styles.whiteDot,
                      ]}
                    />
                    <Text style={styles.cardTitle}>
                      #{currentMoveAnalysis.moveNumber} · {currentMoveAnalysis.pretty}
                    </Text>
                  </View>

                  {(() => {
                    const q = qualityStyle(currentMoveAnalysis.quality);
                    return (
                      <View style={[styles.pill, { backgroundColor: q.bg }]}>
                        <MoveQualityIcon
                          quality={currentMoveAnalysis.quality}
                          color={q.fg}
                          size={13}
                        />
                        <Text style={[styles.pillText, { color: q.fg }]}>
                          {q.label}
                        </Text>
                      </View>
                    );
                  })()}
                </View>

                <Text style={styles.noteText}>
                  {t(
                    currentMoveAnalysis.noteKey,
                    currentMoveAnalysis.noteParams,
                  )}
                </Text>

                <View style={styles.metaLine}>
                  <Text style={styles.scoreLeadText}>
                    {formatScoreLead(currentMoveAnalysis.scoreLead)}
                  </Text>
                  {currentMoveAnalysis.scoreLoss >= 0.8 ||
                  currentMoveAnalysis.winRateLoss >= 4 ? (
                    <Text style={styles.lossText}>
                      {t('review.moveLoss', {
                        pts: currentMoveAnalysis.scoreLoss.toFixed(1),
                        pct: Math.round(currentMoveAnalysis.winRateLoss),
                      })}
                    </Text>
                  ) : null}
                </View>

                {currentMoveAnalysis.alternatives.length > 0 ? (
                  <View style={styles.altSection}>
                    <Text style={styles.subHeader}>
                      {t('review.alternativesTitle')}
                    </Text>
                    <View style={styles.altList}>
                      {currentMoveAnalysis.alternatives.map((alt, idx) => {
                        const rankSpec =
                          CANDIDATE_RANK_STYLES[idx] ?? CANDIDATE_RANK_STYLES[2]!;
                        return (
                          <Pressable
                            key={`${alt.pretty}-${idx}`}
                            accessibilityRole="button"
                            onPress={() => exploreAlternative(alt)}
                            android_ripple={
                              Platform.OS === 'android'
                                ? { color: theme.colors.ripple, borderless: false }
                                : undefined
                            }
                            style={({ pressed }) => [
                              styles.altChip,
                              { borderLeftColor: rankSpec.color },
                              pressed &&
                                Platform.OS !== 'android' &&
                                styles.altChipPressed,
                            ]}
                          >
                            <View
                              style={[
                                styles.altBadge,
                                { backgroundColor: rankSpec.color },
                              ]}
                            >
                              <Text style={styles.altBadgeText}>
                                {rankSpec.boardSymbol}
                              </Text>
                            </View>
                            <View style={{ flex: 1, gap: 2 }}>
                              <View style={styles.altTopLine}>
                                <Text style={styles.altCoord}>{alt.pretty}</Text>
                                <AlternativeReasonIcon
                                  reasonKey={alt.reasonKey}
                                  color={rankSpec.color}
                                  size={14}
                                />
                              </View>
                              <Text style={styles.altReason} numberOfLines={1}>
                                {t(alt.reasonKey)}
                              </Text>
                            </View>
                            {alt.gainPoints && alt.gainPoints >= 0.5 ? (
                              <Text
                                style={[
                                  styles.altGain,
                                  { color: rankSpec.color },
                                ]}
                              >
                                +{alt.gainPoints.toFixed(1)}
                              </Text>
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ) : null}
              </>
            ) : (
              <View style={styles.emptyMoveBox}>
                <Text style={styles.cardTitle}>
                  {isVariation
                    ? t('review.variationBadge', { move: snapshot.moveNumber })
                    : t('review.initialPosition')}
                </Text>
                <Text style={styles.muted}>
                  {formatScoreLead(curScoreLead)} · {t('review.variationHint')}
                </Text>
              </View>
            )}
          </SurfaceCard>

          {/* Interactive Winrate Chart */}
          {analysis && analysis.winRates.length > 1 ? (
            <SurfaceCard style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.subHeader}>
                  {analysis.source === 'ogs_katago'
                    ? t('review.sourceKatago')
                    : t('review.sourceLocal')}
                </Text>
              </View>
              <ReviewWinrateChart
                winRates={analysis.winRates}
                moves={analysis.moves}
                currentMoveNumber={isVariation ? totalMoves : snapshot.moveNumber}
                onSelectMove={jumpToMove}
              />
            </SurfaceCard>
          ) : null}

          {/* Key Turning Points / Mistakes */}
          {analysis ? (
            <SurfaceCard style={styles.card}>
              <Text style={styles.subHeader}>{t('review.keyMomentsTitle')}</Text>
              {analysis.keyMoments.length === 0 ? (
                <Text style={styles.muted}>{t('review.noKeyMoments')}</Text>
              ) : (
                <View style={styles.momentList}>
                  {analysis.keyMoments.map((m) => {
                    const q = qualityStyle(m.quality);
                    const isSelected =
                      !isVariation && snapshot.moveNumber === m.moveNumber;
                    return (
                      <Pressable
                        key={`km-${m.moveNumber}`}
                        accessibilityRole="button"
                        onPress={() => jumpToMove(m.moveNumber)}
                        android_ripple={
                          Platform.OS === 'android'
                            ? { color: theme.colors.ripple, borderless: false }
                            : undefined
                        }
                        style={[
                          styles.momentRow,
                          isSelected && styles.momentRowActive,
                        ]}
                      >
                        <View style={styles.moveTitleGroup}>
                          <View
                            style={[
                              styles.stoneDot,
                              m.color === 'black'
                                ? styles.blackDot
                                : styles.whiteDot,
                            ]}
                          />
                          <Text style={styles.momentMove}>
                            #{m.moveNumber} ({m.pretty})
                          </Text>
                        </View>
                        <View style={styles.momentRight}>
                          <View
                            style={[styles.pill, { backgroundColor: q.bg }]}
                          >
                            <MoveQualityIcon
                              quality={m.quality}
                              color={q.fg}
                              size={12}
                            />
                            <Text style={[styles.pillText, { color: q.fg }]}>
                              {q.label}
                            </Text>
                          </View>
                          <Text style={styles.lossText}>
                            -{m.scoreLoss.toFixed(1)}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </SurfaceCard>
          ) : null}

          {/* Per-Player Visual Accuracy & Quality Breakdown */}
          {analysis && analysis.moves.length > 0 ? (
            <SurfaceCard style={styles.card}>
              <Text style={styles.subHeader}>{t('review.summaryTitle')}</Text>
              <View style={styles.summaryStack}>
                {(['black', 'white'] as const).map((side) => {
                  const s = analysis.summary[side];
                  const name = side === 'black' ? players.black : players.white;
                  const sideTotal =
                    s.excellent +
                    s.good +
                    s.inaccuracy +
                    s.mistake +
                    s.blunder;

                  const buckets: Array<{
                    quality: MoveQuality;
                    label: string;
                    count: number;
                  }> = [
                    {
                      quality: 'excellent',
                      label: t('review.countExcellent'),
                      count: s.excellent,
                    },
                    {
                      quality: 'good',
                      label: t('review.countGood'),
                      count: s.good,
                    },
                    {
                      quality: 'inaccuracy',
                      label: t('review.countInaccuracy'),
                      count: s.inaccuracy,
                    },
                    {
                      quality: 'mistake',
                      label: t('review.countErrors'),
                      count: s.mistake,
                    },
                    {
                      quality: 'blunder',
                      label: t('review.countBlunder'),
                      count: s.blunder,
                    },
                  ];

                  return (
                    <View key={side} style={styles.summaryPlayerBox}>
                      <View style={styles.rowBetween}>
                        <View style={styles.moveTitleGroup}>
                          <View
                            style={[
                              styles.stoneDot,
                              side === 'black' ? styles.blackDot : styles.whiteDot,
                            ]}
                          />
                          <Text style={styles.summaryName} numberOfLines={1}>
                            {name}
                          </Text>
                        </View>
                        <View style={styles.accuracyPill}>
                          <Text style={styles.accuracyVal}>
                            {t('review.accuracyLabel', {
                              pct: s.accuracyPercent,
                            })}
                          </Text>
                        </View>
                      </View>

                      {/* Proportional 5-color move quality bar */}
                      {sideTotal > 0 ? (
                        <View style={styles.qualityBarTrack}>
                          {buckets.map((b) => {
                            if (b.count === 0) return null;
                            const vis = getMoveQualityVisual(b.quality, isDark);
                            return (
                              <View
                                key={b.quality}
                                style={[
                                  styles.qualityBarSegment,
                                  {
                                    flex: b.count,
                                    backgroundColor: vis.color,
                                  },
                                ]}
                              />
                            );
                          })}
                        </View>
                      ) : null}

                      {/* Color-coded icon badges for every move quality tier */}
                      <View style={styles.qualityChipGrid}>
                        {buckets.map((b) => {
                          const vis = getMoveQualityVisual(b.quality, isDark);
                          return (
                            <View
                              key={b.quality}
                              style={[
                                styles.qualityStatChip,
                                {
                                  backgroundColor: vis.tintBg,
                                  opacity: b.count === 0 ? 0.55 : 1,
                                },
                              ]}
                            >
                              <MoveQualityIcon
                                quality={b.quality}
                                color={vis.color}
                                size={13}
                              />
                              <Text
                                style={[
                                  styles.qualityStatLabel,
                                  { color: vis.color },
                                ]}
                              >
                                {b.label}
                              </Text>
                              <Text
                                style={[
                                  styles.qualityStatCount,
                                  { color: vis.color },
                                ]}
                              >
                                {b.count}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
              </View>
            </SurfaceCard>
          ) : null}
        </ScrollView>

        {/* Pinned Liquid Glass / Material You Playback Dock */}
        <View
          style={[
            styles.dockOuter,
            canUseLiquidGlass() && styles.dockOuterFloating,
            { paddingBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          <AdaptiveSurface variant="chrome" style={styles.playbackDock}>
            <Text style={styles.moveCounter} testID="review-move-counter">
              {isVariation
                ? t('review.variationBadge', { move: snapshot.moveNumber })
                : t('review.moveProgress', {
                    current: snapshot.moveNumber,
                    total: totalMoves,
                  })}
            </Text>
            <AdaptiveGlassGroup spacing={6} style={styles.rowGap}>
              <NativeButton
                size="sm"
                variant="secondary"
                disabled={snapshot.moveNumber === 0 && !isVariation}
                label="|◀"
                onPress={() => jumpToMove(0)}
              />
              <NativeButton
                size="sm"
                variant="secondary"
                disabled={snapshot.moveNumber === 0}
                label="−5"
                onPress={() => stepBy(-5)}
              />
              <NativeButton
                size="sm"
                variant="secondary"
                disabled={snapshot.moveNumber === 0}
                label="◀"
                onPress={() => stepBy(-1)}
              />
              <NativeButton
                size="sm"
                variant="secondary"
                disabled={!isVariation && snapshot.moveNumber >= totalMoves}
                label="▶"
                onPress={() => stepBy(1)}
              />
              <NativeButton
                size="sm"
                variant="secondary"
                disabled={!isVariation && snapshot.moveNumber >= totalMoves}
                label="+5"
                onPress={() => stepBy(5)}
              />
              <NativeButton
                size="sm"
                variant="secondary"
                disabled={!isVariation && snapshot.moveNumber >= totalMoves}
                label="▶|"
                onPress={() => {
                  engine.jumpToLatest();
                  syncFromEngine();
                }}
              />
            </AdaptiveGlassGroup>
          </AdaptiveSurface>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scrollArea: {
    flex: 1,
  },
  content: {
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
    paddingBottom: theme.spacing.lg,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  muted: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
  },
  boardWrap: {
    alignItems: 'center',
  },
  variationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.accentMuted,
    borderRadius: theme.radius.md,
    borderCurve: 'continuous',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    gap: theme.spacing.sm,
  },
  variationText: {
    fontSize: theme.typography.size.sm,
    fontWeight: '700',
    color: theme.colors.accent,
  },
  card: {
    gap: theme.spacing.xs,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.xs,
  },
  moveTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    flexShrink: 1,
  },
  stoneDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
  },
  blackDot: {
    backgroundColor: theme.board.blackStone,
    borderColor: theme.board.blackStone,
  },
  whiteDot: {
    backgroundColor: theme.board.whiteStone,
    borderColor: theme.colors.borderStrong,
  },
  cardTitle: {
    fontSize: theme.typography.size.md,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  subHeader: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: theme.colors.textMuted,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  noteText: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textPrimary,
    lineHeight: 20,
  },
  metaLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  scoreLeadText: {
    fontSize: theme.typography.size.xs,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  lossText: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    color: theme.colors.danger,
    fontVariant: ['tabular-nums'],
  },
  altSection: {
    marginTop: 6,
    gap: 6,
  },
  altList: {
    gap: 6,
  },
  altChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    backgroundColor: theme.colors.surfaceContainerLow,
    borderRadius: theme.radius.sm,
    borderCurve: 'continuous',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    borderLeftWidth: 3,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  altChipPressed: {
    backgroundColor: theme.colors.surfaceContainerHigh,
  },
  altBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  altBadgeText: {
    color: theme.colors.onAccent,
    fontSize: 12,
    fontWeight: '800',
  },
  altTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  altCoord: {
    fontSize: theme.typography.size.sm,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  altReason: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textSecondary,
  },
  altGain: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    color: theme.colors.success,
    fontVariant: ['tabular-nums'],
  },
  emptyMoveBox: {
    gap: 4,
  },
  momentList: {
    gap: 6,
  },
  momentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.radius.sm,
    borderCurve: 'continuous',
    backgroundColor: theme.colors.surfaceContainerLow,
    overflow: 'hidden',
  },
  momentRowActive: {
    borderWidth: 1,
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accentMuted,
  },
  momentMove: {
    fontSize: theme.typography.size.sm,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  momentRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  summaryStack: {
    gap: theme.spacing.sm,
  },
  summaryPlayerBox: {
    backgroundColor: theme.colors.surfaceContainerLow,
    borderRadius: theme.radius.md,
    borderCurve: 'continuous',
    padding: theme.spacing.sm,
    gap: theme.spacing.xs,
  },
  summaryName: {
    fontSize: theme.typography.size.sm,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    flexShrink: 1,
  },
  accuracyPill: {
    backgroundColor: theme.colors.accentMuted,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  accuracyVal: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    color: theme.colors.accent,
    fontVariant: ['tabular-nums'],
  },
  qualityBarTrack: {
    height: 9,
    borderRadius: theme.radius.pill,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: theme.colors.surfaceContainerHigh,
    gap: 2,
  },
  qualityBarSegment: {
    height: '100%',
  },
  qualityChipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  qualityStatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  qualityStatLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  qualityStatCount: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  dockOuter: {
    paddingHorizontal: theme.spacing.sm,
    paddingTop: theme.spacing.xs,
    backgroundColor: theme.colors.background,
  },
  dockOuterFloating: {
    backgroundColor: 'transparent',
  },
  playbackDock: {
    padding: theme.spacing.sm,
    gap: theme.spacing.xs,
    alignItems: 'center',
  },
  moveCounter: {
    fontSize: theme.typography.size.sm,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  rowGap: {
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
}));
