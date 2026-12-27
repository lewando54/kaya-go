import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native-unistyles';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { StatusBanner } from '@/components/ui/StatusBanner';
import { useAuthStore } from '@/stores/authStore';
import { useSocketStore } from '@/stores/socketStore';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { useOgsOverview } from '@/services/api/ogsHooks';
import { listStoredGames, type StoredLocalGame } from '@/services/storage/sqlite';

export default function PlayHomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const authStatus = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const isNetworkReachable = useSocketStore((s) => s.isNetworkReachable);
  const sessions = useActiveGameStore((s) => s.sessions);

  const { data: ogsOverview } = useOgsOverview();
  const [storedHistory, setStoredHistory] = useState<StoredLocalGame[]>([]);

  useEffect(() => {
    void listStoredGames('finished').then(setStoredHistory);
  }, [sessions]);

  const localActive = Object.values(sessions).filter(
    (s) => s.snapshot.phase !== 'finished',
  );
  const ogsActive = ogsOverview?.active_games ?? [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="play-home-screen"
    >
      {!isNetworkReachable ? (
        <StatusBanner message={t('game.offlineBanner')} tone="warning" />
      ) : null}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('play.activeGames')}</Text>

        {localActive.length === 0 && ogsActive.length === 0 ? (
          <SurfaceCard>
            <Text style={styles.emptyText}>{t('play.noActiveGames')}</Text>
          </SurfaceCard>
        ) : (
          <View style={styles.list}>
            {localActive.map((session) => (
              <SurfaceCard
                key={session.id}
                onPress={() => router.push(`/game/${session.id}`)}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {session.config.blackName} vs {session.config.whiteName}
                  </Text>
                  <Text style={styles.metaBadge}>
                    {session.config.width}×{session.config.height} · {session.source.toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.cardSub}>
                  {t('play.moveNumber', { count: session.snapshot.moveNumber })} ·{' '}
                  {t(`rules.${session.config.rules}`)}
                </Text>
              </SurfaceCard>
            ))}

            {ogsActive.map((game) => {
              const isMyTurn =
                user?.id && game.json?.clock?.current_player === user.id;
              return (
                <SurfaceCard
                  key={`ogs-${game.id}`}
                  onPress={() => router.push(`/game/ogs-${game.id}`)}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {game.players.black.username} vs {game.players.white.username}
                    </Text>
                    <Text
                      style={[
                        styles.metaBadge,
                        isMyTurn ? styles.turnBadge : undefined,
                      ]}
                    >
                      {isMyTurn ? t('play.yourTurn') : `${game.width}×${game.height}`}
                    </Text>
                  </View>
                  <Text style={styles.cardSub}>
                    OGS · {game.width}×{game.height} · {t(`rules.${game.rules}`)}
                    {game.rengo ? ' · Rengo' : ''}
                  </Text>
                </SurfaceCard>
              );
            })}
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('play.quickActions')}</Text>
        <View style={styles.list}>
          <SurfaceCard
            testID="action-local-game"
            onPress={() => router.push('/game/local-setup')}
          >
            <Text style={styles.cardTitle}>{t('play.localTitle')}</Text>
            <Text style={styles.cardSub}>{t('play.localSubtitle')}</Text>
          </SurfaceCard>

          <SurfaceCard
            testID="action-p2p-game"
            onPress={() => router.push('/game/p2p-setup')}
          >
            <Text style={styles.cardTitle}>{t('play.p2pTitle')}</Text>
            <Text style={styles.cardSub}>{t('play.p2pSubtitle')}</Text>
          </SurfaceCard>

          <SurfaceCard
            testID="action-ogs-online"
            onPress={() =>
              authStatus === 'authenticated'
                ? router.push('/game/ogs-challenge')
                : router.push('/(tabs)/profile')
            }
          >
            <Text style={styles.cardTitle}>{t('play.ogsOnlineTitle')}</Text>
            <Text style={styles.cardSub}>{t('play.ogsOnlineSubtitle')}</Text>
          </SurfaceCard>

          <SurfaceCard
            testID="action-ogs-bots"
            onPress={() => router.push('/(tabs)/community')}
          >
            <Text style={styles.cardTitle}>{t('play.ogsBotsTitle')}</Text>
            <Text style={styles.cardSub}>{t('play.ogsBotsSubtitle')}</Text>
          </SurfaceCard>
        </View>
      </View>

      {storedHistory.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('play.historyTitle')}</Text>
          <View style={styles.list}>
            {storedHistory.slice(0, 5).map((g) => (
              <SurfaceCard
                key={g.id}
                onPress={() => router.push(`/game/review/${g.id}`)}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>
                    {g.blackName} vs {g.whiteName}
                  </Text>
                  <Text style={styles.metaBadge}>{g.outcome ?? g.phase}</Text>
                </View>
                <Text style={styles.cardSub}>
                  {g.width}×{g.height} · {g.source.toUpperCase()}
                </Text>
              </SurfaceCard>
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: theme.spacing.md,
    gap: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
  },
  section: {
    gap: theme.spacing.sm,
  },
  sectionTitle: {
    fontSize: theme.typography.size.sm,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: theme.colors.textMuted,
  },
  list: {
    gap: theme.spacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  cardTitle: {
    fontSize: theme.typography.size.md,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    flexShrink: 1,
  },
  cardSub: {
    marginTop: 4,
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
  },
  emptyText: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
    lineHeight: theme.typography.lineHeight.sm,
  },
  metaBadge: {
    fontSize: theme.typography.size.xs,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  turnBadge: {
    color: theme.colors.accent,
  },
}));
