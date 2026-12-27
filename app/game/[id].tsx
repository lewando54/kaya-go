import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { useQueryClient } from '@tanstack/react-query';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { SkiaGoban } from '@/components/goban/SkiaGoban';
import { ClockBadge } from '@/components/clock/ClockBadge';
import { NativeButton } from '@/components/ui/NativeButton';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { StatusBanner } from '@/components/ui/StatusBanner';
import {
  AdaptiveGlassGroup,
  AdaptiveSurface,
} from '@/components/ui/AdaptiveSurface';
import { toPrettyCoord } from '@/domain/go-engine/GoEngineAdapter';
import { getOgsReportModerationUrl } from '@/domain/anti-cheat/AntiCheatGuard';
import type { Coord, GoMoveErrorCode } from '@/domain/go-engine/types';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { useAuthStore } from '@/stores/authStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useSocketStore } from '@/stores/socketStore';
import { ogsQueryKeys } from '@/services/api/ogsHooks';
import { ogsSocketClient } from '@/services/ogs-socket/OgsSocketClient';
import {
  attachOgsGameBridge,
  ogsGameCommands,
  type OgsInGameChatMessage,
} from '@/features/ogs/ogsGameController';
import {
  disposeP2pSession,
  getP2pSession,
} from '@/services/p2p/p2pSessionRegistry';

function errorCodeToI18nKey(code: GoMoveErrorCode): string {
  switch (code) {
    case 'occupied':
      return 'errors.occupied';
    case 'ko_violation':
    case 'superko_violation':
      return 'errors.koViolation';
    case 'suicide_forbidden':
      return 'errors.suicideForbidden';
    default:
      return 'errors.illegalMove';
  }
}

export default function ActiveGameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const router = useRouter();
  const queryClient = useQueryClient();

  const gameId = id ?? '';
  const session = useActiveGameStore((s) => s.sessions[gameId]);
  const store = useActiveGameStore();
  const settings = useSettingsStore();
  const socketState = useSocketStore((s) => s.connectionState);
  const isNetworkReachable = useSocketStore((s) => s.isNetworkReachable);

  const [pendingCoord, setPendingCoord] = useState<Coord | null>(null);
  const [zenMode, setZenMode] = useState(settings.zenModeDefault);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatLog, setChatLog] = useState<OgsInGameChatMessage[]>([]);
  const [integrityAlert, setIntegrityAlert] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [loadTimedOut, setLoadTimedOut] = useState(false);

  // Track currently viewed game so foreground notifications for THIS game are suppressed
  useEffect(() => {
    useActiveGameStore.getState().setCurrentGameId(gameId);
    return () => {
      if (useActiveGameStore.getState().currentGameId === gameId) {
        useActiveGameStore.getState().setCurrentGameId(null);
      }
    };
  }, [gameId]);

  // Connect OGS real-time bridge when opening an OGS game (`ogs-<num>`)
  useEffect(() => {
    if (!gameId.startsWith('ogs-')) return;
    const ogsId = Number(gameId.slice(4));
    if (!Number.isFinite(ogsId)) return;

    setLoadTimedOut(false);
    setServerError(null);

    if (ogsSocketClient.getState() === 'idle') {
      void useAuthStore.getState().hydrateSession();
    }

    const detach = attachOgsGameBridge(ogsId, {
      onChatMessage: (msg) => {
        setChatLog((prev) => [...prev.slice(-100), msg]);
      },
      onServerError: (msg) => {
        setServerError(msg);
      },
    });

    const timeout = setTimeout(() => {
      if (!useActiveGameStore.getState().sessions[gameId]) {
        setLoadTimedOut(true);
      }
    }, 10_000);

    return () => {
      clearTimeout(timeout);
      detach();
    };
  }, [gameId]);

  // Connect P2P protocol + AppState focus monitor for P2P matches
  useEffect(() => {
    if (!gameId.startsWith('p2p-')) return;
    const runtime = getP2pSession(gameId);
    if (!runtime) return;

    const { protocol } = runtime;
    const onSnap = () => {
      useActiveGameStore.getState().tickClock(gameId);
    };
    const onFocus = (summary: { currentlyAway: boolean; leaveCount: number }) => {
      useActiveGameStore
        .getState()
        .setOpponentFocus(gameId, summary.currentlyAway, summary.leaveCount);
    };
    const onViolation = () => {
      setIntegrityAlert(t('p2p.integrityAlertBody'));
    };

    protocol.on('snapshotUpdated', onSnap);
    protocol.on('peerFocusUpdated', onFocus);
    protocol.on('integrityViolation', onViolation);

    const appSub = AppState.addEventListener('change', (next) => {
      if (next === 'active' || next === 'background' || next === 'inactive') {
        protocol.reportLocalAppState(next);
      }
    });

    return () => {
      protocol.off('snapshotUpdated', onSnap);
      protocol.off('peerFocusUpdated', onFocus);
      protocol.off('integrityViolation', onViolation);
      appSub.remove();
    };
  }, [gameId, t]);

  const sessionPhase = session?.snapshot.phase;

  // 250ms monotonic clock tick loop while playing
  useEffect(() => {
    if (sessionPhase !== 'play') return;
    const timer = setInterval(() => {
      useActiveGameStore.getState().tickClock(gameId);
    }, 250);
    return () => clearInterval(timer);
  }, [gameId, sessionPhase]);

  if (!session) {
    return (
      <>
        <Stack.Screen options={{ title: t('common.loading') }} />
        <View style={styles.loadingWrap}>
          {loadTimedOut ? (
            <SurfaceCard style={styles.retryCard}>
              <Text style={styles.scoringTitle}>{t('game.reconnecting')}</Text>
              <Text style={styles.loadingText}>{t('errors.networkOffline')}</Text>
              <NativeButton
                label={t('common.retry')}
                onPress={() => {
                  setLoadTimedOut(false);
                  if (gameId.startsWith('ogs-')) {
                    const ogsId = Number(gameId.slice(4));
                    void useAuthStore.getState().hydrateSession().then(() => {
                      if (Number.isFinite(ogsId)) {
                        ogsSocketClient.subscribeGame(ogsId);
                      }
                    });
                  }
                }}
              />
            </SurfaceCard>
          ) : (
            <>
              <ActivityIndicator size="large" color={theme.colors.accent} />
              <Text style={styles.loadingText}>{t('common.loading')}</Text>
            </>
          )}
        </View>
      </>
    );
  }

  const { snapshot, clock, config, fairPlay } = session;
  const confirmMove =
    config.width >= 19 ? settings.confirmMove19 : settings.confirmMoveSmall;

  const isLocalTurnAllowed =
    session.source === 'local' ||
    !session.localPlayerColor ||
    session.localPlayerColor === snapshot.turn;

  const commitCoord = async (coord: Coord) => {
    setPendingCoord(null);
    if (snapshot.phase === 'stone removal') {
      if (session.source === 'ogs' && session.ogsGameId) {
        const engine = store.getEngine(gameId);
        const before = snapshot.removedMask[coord.y * snapshot.width + coord.x] === 1;
        store.toggleDeadGroup(gameId, coord.x, coord.y);
        if (engine) {
          ogsGameCommands.toggleRemovedStones(
            session.ogsGameId,
            engine.getRemovedStonesString(),
            !before,
          );
        }
      } else if (session.source === 'p2p') {
        getP2pSession(gameId)?.protocol.sendScoringToggle(coord.x, coord.y);
        store.toggleDeadGroup(gameId, coord.x, coord.y);
      } else {
        store.toggleDeadGroup(gameId, coord.x, coord.y);
      }
      return;
    }

    if (!isLocalTurnAllowed || session.pendingOgsMove) return;

    if (session.source === 'ogs' && session.ogsGameId) {
      ogsGameCommands.playMove(
        session.ogsGameId,
        coord.x,
        coord.y,
        snapshot.moveNumber + 1,
      );
      return;
    }

    if (session.source === 'p2p') {
      const runtime = getP2pSession(gameId);
      if (runtime) {
        await runtime.protocol.sendLocalMove(coord.x, coord.y, false);
        store.playMove(gameId, coord.x, coord.y);
      }
      return;
    }

    store.playMove(gameId, coord.x, coord.y);
  };

  const handlePass = async () => {
    setPendingCoord(null);
    if (session.source === 'ogs' && session.ogsGameId) {
      ogsGameCommands.pass(session.ogsGameId, snapshot.moveNumber + 1);
    } else if (session.source === 'p2p') {
      await getP2pSession(gameId)?.protocol.sendLocalMove(-1, -1, true);
      store.passTurn(gameId);
    } else {
      store.passTurn(gameId);
    }
  };

  const canCancelOgs =
    session.source === 'ogs' &&
    Boolean(store.getEngine(gameId)?.canCancelGame());

  const handleResignOrCancel = () => {
    const title = canCancelOgs
      ? t('game.cancelConfirmTitle')
      : t('game.resignConfirmTitle');
    const body = canCancelOgs
      ? t('game.cancelConfirmBody')
      : t('game.resignConfirmBody');
    const confirmLabel = canCancelOgs
      ? t('game.cancelGame')
      : t('game.resign');

    Alert.alert(title, body, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: confirmLabel,
        style: 'destructive',
        onPress: () => {
          if (session.source === 'ogs' && session.ogsGameId) {
            try {
              if (canCancelOgs) {
                ogsGameCommands.cancel(session.ogsGameId);
              } else {
                ogsGameCommands.resign(session.ogsGameId);
              }
              void queryClient.invalidateQueries({
                queryKey: ogsQueryKeys.overview,
              });
              void queryClient.invalidateQueries({
                queryKey: ['ogs', 'history'],
              });
            } catch (e) {
              setServerError(
                e instanceof Error ? e.message : t('errors.networkOffline'),
              );
            }
          } else if (session.source === 'p2p') {
            getP2pSession(gameId)?.protocol.sendResign();
            store.resignGame(gameId, session.localPlayerColor ?? snapshot.turn);
            disposeP2pSession(gameId);
          } else {
            store.resignGame(gameId, snapshot.turn);
          }
        },
      },
    ]);
  };

  const handleExportSgf = async () => {
    const sgf = store.exportSgf(gameId);
    if (!sgf) return;
    const sgfFile = new File(Paths.cache, `${gameId}.sgf`);
    sgfFile.write(sgf);
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(sgfFile.uri, { mimeType: 'application/x-go-sgf' });
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: `${config.width}×${config.height} · ${t(`rules.${config.rules}`)}`,
          headerRight: () => (
            <NativeButton
              size="sm"
              variant="ghost"
              label={t('game.zenMode')}
              onPress={() => setZenMode((z) => !z)}
            />
          ),
        }}
      />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        testID="active-game-screen"
      >
        {session.source === 'ogs' && !isNetworkReachable ? (
          <StatusBanner message={t('game.offlineBanner')} tone="warning" />
        ) : null}
        {session.source === 'ogs' &&
        isNetworkReachable &&
        (socketState === 'reconnecting' || socketState === 'resyncing') ? (
          <StatusBanner message={t('game.reconnecting')} tone="info" />
        ) : null}
        {integrityAlert ? (
          <StatusBanner message={integrityAlert} tone="danger" />
        ) : null}
        {serverError ? (
          <StatusBanner message={serverError} tone="danger" />
        ) : null}
        {session.lastError ? (
          <StatusBanner
            message={t(errorCodeToI18nKey(session.lastError) as never)}
            tone="warning"
          />
        ) : null}
        {session.source === 'p2p' && session.opponentAwayCount > 0 ? (
          <StatusBanner
            message={t('game.opponentLeftApp', { count: session.opponentAwayCount })}
            tone="warning"
          />
        ) : null}
        {config.rengo ? (
          <StatusBanner
            message={t('game.rengoTurn', {
              player: snapshot.turn === 'black' ? config.blackName : config.whiteName,
            })}
            tone="info"
          />
        ) : null}

        {/* Top Player Row (White) */}
        <View
          style={[
            styles.playerBar,
            session.flipTopPlayer && styles.flippedRow,
          ]}
        >
          <View style={styles.playerInfo}>
            <View style={[styles.stoneDot, styles.whiteDot]} />
            <View>
              <Text style={styles.playerName}>
                {zenMode ? t('common.white') : config.whiteName}
              </Text>
              <Text style={styles.captures}>
                {t('play.captures', { count: snapshot.whitePrisoners })} ·{' '}
                {t('play.komiLabel', { value: snapshot.komi })}
              </Text>
            </View>
          </View>
          <ClockBadge
            clock={clock.white}
            system={clock.system}
            isActive={clock.activeColor === 'white' && snapshot.phase === 'play'}
            isPaused={clock.paused}
          />
        </View>

        {/* GPU Skia Goban */}
        <View style={styles.boardSection}>
          <SkiaGoban
            snapshot={snapshot}
            confirmMove={confirmMove}
            pendingCoord={pendingCoord}
            onPendingCoordChange={setPendingCoord}
            onIntersectionPress={(c) => void commitCoord(c)}
            showCoordinates={settings.showCoordinates}
            hapticsEnabled={settings.hapticsEnabled}
            interactive={
              snapshot.phase === 'stone removal' ||
              (snapshot.phase === 'play' && isLocalTurnAllowed && !session.pendingOgsMove)
            }
          />
        </View>

        {/* Bottom Player Row (Black) */}
        <View style={styles.playerBar}>
          <View style={styles.playerInfo}>
            <View style={[styles.stoneDot, styles.blackDot]} />
            <View>
              <Text style={styles.playerName}>
                {zenMode ? t('common.black') : config.blackName}
              </Text>
              <Text style={styles.captures}>
                {t('play.captures', { count: snapshot.blackPrisoners })}
              </Text>
            </View>
          </View>
          <ClockBadge
            clock={clock.black}
            system={clock.system}
            isActive={clock.activeColor === 'black' && snapshot.phase === 'play'}
            isPaused={clock.paused}
          />
        </View>

        {/* Confirm Move Bar (prevents misclicks on 19×19) */}
        {confirmMove && snapshot.phase === 'play' ? (
          <NativeButton
            testID="btn-confirm-move"
            size="lg"
            disabled={!pendingCoord || !isLocalTurnAllowed || session.pendingOgsMove}
            label={
              session.pendingOgsMove
                ? t('game.pendingMove')
                : pendingCoord
                  ? t('game.playMove', {
                      coord: toPrettyCoord(
                        pendingCoord.x,
                        pendingCoord.y,
                        snapshot.height,
                      ),
                    })
                  : t('game.selectMove')
            }
            onPress={() => pendingCoord && void commitCoord(pendingCoord)}
          />
        ) : null}

        {/* Stone Removal / Scoring Controls */}
        {snapshot.phase === 'stone removal' ? (
          <SurfaceCard style={styles.stack}>
            <Text style={styles.scoringTitle}>{t('game.scoringTitle')}</Text>
            <Text style={styles.scoringHint}>{t('game.scoringHint')}</Text>
            {session.scorePreview ? (
              <Text style={styles.scoreLine}>
                {t('common.black')}: {session.scorePreview.black.total} ·{' '}
                {t('common.white')}: {session.scorePreview.white.total} (
                {session.scorePreview.formattedResult})
              </Text>
            ) : null}
            <View style={styles.rowGap}>
              <NativeButton
                style={{ flex: 1 }}
                testID="btn-accept-score"
                label={t('game.acceptScore')}
                onPress={() => {
                  if (session.source === 'ogs' && session.ogsGameId) {
                    const removed = store.getEngine(gameId)?.getRemovedStonesString() ?? '';
                    ogsGameCommands.acceptRemovedStones(session.ogsGameId, removed);
                  } else if (session.source === 'p2p') {
                    getP2pSession(gameId)?.protocol.sendScoringAccept();
                    store.acceptScore(gameId);
                  } else {
                    store.acceptScore(gameId);
                  }
                }}
              />
              {session.source === 'local' ? (
                <NativeButton
                  variant="secondary"
                  label={t('game.resumePlay')}
                  onPress={() => store.resumeFromScoring(gameId)}
                />
              ) : null}
            </View>
          </SurfaceCard>
        ) : null}

        {/* Finished Game Banner + Post-Game SGF Review */}
        {snapshot.phase === 'finished' ? (
          <SurfaceCard style={styles.stack} testID="game-over-card">
            <Text style={styles.scoringTitle}>
              {t('game.gameOver')} — {snapshot.outcome ?? ''}
            </Text>
            <View style={styles.rowGap}>
              <NativeButton
                style={{ flex: 1 }}
                label={t('game.reviewGame')}
                onPress={() => router.push(`/game/review/${gameId}`)}
              />
              <NativeButton
                variant="secondary"
                label={t('game.exportSgf')}
                onPress={() => void handleExportSgf()}
              />
            </View>
          </SurfaceCard>
        ) : null}

        {/* Active Play Controls — Liquid Glass toolbar on iOS 26 / M3 tonal bar on Android */}
        {snapshot.phase === 'play' ? (
          <AdaptiveSurface variant="chrome" style={styles.controlsDock}>
            <AdaptiveGlassGroup spacing={8} style={styles.controlsRow}>
              <NativeButton
                testID="btn-pass"
                size="sm"
                variant="secondary"
                disabled={!isLocalTurnAllowed}
                label={t('game.pass')}
                onPress={() => void handlePass()}
              />
              {session.source === 'local' ? (
                <>
                  <NativeButton
                    size="sm"
                    variant="secondary"
                    label={t('game.undo')}
                    onPress={() => store.undoMove(gameId)}
                  />
                  <NativeButton
                    size="sm"
                    variant="secondary"
                    label={clock.paused ? t('game.resume') : t('game.pause')}
                    onPress={() => store.togglePause(gameId)}
                  />
                </>
              ) : null}
              {session.source === 'ogs' && session.ogsGameId ? (
                <NativeButton
                  size="sm"
                  variant="secondary"
                  label={t('game.undo')}
                  onPress={() =>
                    ogsGameCommands.requestUndo(session.ogsGameId!, snapshot.moveNumber)
                  }
                />
              ) : null}
              {session.source === 'ogs' && !zenMode ? (
                <NativeButton
                  size="sm"
                  variant="secondary"
                  label={t('game.chat')}
                  onPress={() => setChatOpen((o) => !o)}
                />
              ) : null}
              <NativeButton
                testID="btn-resign"
                size="sm"
                variant="danger"
                label={canCancelOgs ? t('game.cancelGame') : t('game.resign')}
                onPress={handleResignOrCancel}
              />
            </AdaptiveGlassGroup>
          </AdaptiveSurface>
        ) : null}

        {/* Anti-cheat Fair-Play Notice & OGS Moderation Link */}
        {fairPlay.lockReasonKey && snapshot.phase !== 'finished' ? (
          <SurfaceCard style={styles.stack}>
            <Text style={styles.fairPlayNote}>{t(fairPlay.lockReasonKey)}</Text>
            {session.source === 'ogs' && session.ogsGameId ? (
              <NativeButton
                size="sm"
                variant="ghost"
                label={t('game.reportCheating')}
                onPress={() =>
                  void Linking.openURL(getOgsReportModerationUrl(session.ogsGameId!))
                }
              />
            ) : null}
          </SurfaceCard>
        ) : null}

        {/* Optional In-Game OGS Chat Panel */}
        {session.source === 'ogs' && session.ogsGameId && chatOpen && !zenMode ? (
          <SurfaceCard style={styles.stack}>
            {chatLog.map((m) => (
              <Text key={m.id} style={styles.chatLine}>
                <Text style={{ fontWeight: '700' }}>{m.username}: </Text>
                {m.body}
              </Text>
            ))}
            <View style={styles.rowGap}>
              <TextInput
                style={styles.chatInput}
                value={chatInput}
                onChangeText={setChatInput}
                placeholder={t('game.chatPlaceholder')}
                placeholderTextColor="#8B867C"
              />
              <NativeButton
                size="sm"
                label="→"
                onPress={() => {
                  const trimmed = chatInput.trim();
                  if (!trimmed) return;
                  ogsGameCommands.sendChat(
                    session.ogsGameId!,
                    trimmed,
                    snapshot.moveNumber,
                  );
                  setChatInput('');
                }}
              />
            </View>
          </SurfaceCard>
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: theme.spacing.sm,
    gap: theme.spacing.sm,
    paddingBottom: theme.spacing.xxl,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  retryCard: {
    width: '100%',
    maxWidth: 340,
    gap: theme.spacing.sm,
    alignItems: 'center',
  },
  loadingText: {
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  playerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.md,
  },
  flippedRow: {
    transform: [{ rotate: '180deg' }],
  },
  playerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  stoneDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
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
  playerName: {
    fontSize: theme.typography.size.md,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  captures: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  boardSection: {
    paddingVertical: theme.spacing.xs,
    alignItems: 'center',
  },
  controlsDock: {
    padding: theme.spacing.xs,
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
    justifyContent: 'center',
  },
  stack: {
    gap: theme.spacing.xs,
  },
  rowGap: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    alignItems: 'center',
  },
  scoringTitle: {
    fontSize: theme.typography.size.md,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  scoringHint: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
  },
  scoreLine: {
    fontSize: theme.typography.size.md,
    fontWeight: '600',
    color: theme.colors.accent,
    fontVariant: ['tabular-nums'],
  },
  fairPlayNote: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textMuted,
  },
  chatLine: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textPrimary,
  },
  chatInput: {
    flex: 1,
    backgroundColor: theme.colors.background,
    borderColor: theme.colors.borderStrong,
    borderWidth: 1,
    borderRadius: theme.radius.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    color: theme.colors.textPrimary,
  },
}));
