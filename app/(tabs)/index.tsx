import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { StatusBanner } from '@/components/ui/StatusBanner';
import {
  BotAiIcon,
  ChevronRightIcon,
  HistorySgfIcon,
  LocalPassPlayIcon,
  P2pQrIcon,
  PlayOnlineIcon,
} from '@/components/ui/GoMotifIcons';
import { useAuthStore } from '@/stores/authStore';
import { useSocketStore } from '@/stores/socketStore';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { useOgsOverview } from '@/services/api/ogsHooks';
import { listStoredGames, type StoredLocalGame } from '@/services/storage/sqlite';

interface ModeActionTileProps {
  testID: string;
  title: string;
  subtitle: string;
  tag: string;
  accentColor: string;
  tintBg: string;
  icon: React.ReactNode;
  onPress: () => void;
}

function ModeActionTile({
  testID,
  title,
  subtitle,
  tag,
  accentColor,
  tintBg,
  icon,
  onPress,
}: ModeActionTileProps) {
  const { theme } = useUnistyles();

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionTile,
        pressed && styles.actionTilePressed,
      ]}
    >
      <View
        style={[
          styles.iconBox,
          { backgroundColor: tintBg, borderColor: accentColor },
        ]}
      >
        {icon}
      </View>

      <View style={styles.tileBody}>
        <View style={styles.tileTitleRow}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {title}
          </Text>
          <View style={[styles.tagPill, { backgroundColor: tintBg }]}>
            <Text style={[styles.tagPillText, { color: accentColor }]}>
              {tag}
            </Text>
          </View>
        </View>
        <Text style={styles.cardSub} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>

      <ChevronRightIcon size={18} color={theme.colors.textMuted} />
    </Pressable>
  );
}

export default function PlayHomeScreen() {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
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

      {/* Primary CTA & Play Modes — clear visual hierarchy & unmistakable affordance (Nielsen #4 & #6) */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('play.quickActions')}</Text>

        {/* Hero Primary Play Button (OGS Online) */}
        <Pressable
          testID="action-ogs-online"
          accessibilityRole="button"
          onPress={() =>
            authStatus === 'authenticated'
              ? router.push('/game/ogs-challenge')
              : router.push('/(tabs)/profile')
          }
          style={({ pressed }) => [
            styles.heroAction,
            pressed && styles.heroActionPressed,
          ]}
        >
          <View style={styles.heroIconBox}>
            <PlayOnlineIcon size={24} color={theme.colors.onAccent} />
          </View>
          <View style={styles.tileBody}>
            <View style={styles.tileTitleRow}>
              <Text style={styles.heroTitle}>{t('play.ogsOnlineTitle')}</Text>
              <View style={styles.heroTag}>
                <Text style={styles.heroTagText}>{t('play.tagOnline')}</Text>
              </View>
            </View>
            <Text style={styles.heroSub} numberOfLines={2}>
              {t('play.heroSubtitle')}
            </Text>
          </View>
          <ChevronRightIcon size={20} color={theme.colors.onAccent} />
        </Pressable>

        {/* Secondary Interactive Mode Cards */}
        <View style={styles.list}>
          <ModeActionTile
            testID="action-ogs-bots"
            title={t('play.ogsBotsTitle')}
            subtitle={t('play.ogsBotsSubtitle')}
            tag={t('play.tagAi')}
            accentColor={theme.colors.success}
            tintBg={theme.colors.successMuted}
            icon={<BotAiIcon size={22} color={theme.colors.success} />}
            onPress={() =>
              router.push({
                pathname: '/(tabs)/community',
                params: { section: 'bots' },
              })
            }
          />

          <ModeActionTile
            testID="action-local-game"
            title={t('play.localTitle')}
            subtitle={t('play.localSubtitle')}
            tag={t('play.tagOffline')}
            accentColor={theme.colors.warning}
            tintBg={theme.colors.warningMuted}
            icon={<LocalPassPlayIcon size={22} color={theme.colors.warning} />}
            onPress={() => router.push('/game/local-setup')}
          />

          <ModeActionTile
            testID="action-p2p-game"
            title={t('play.p2pTitle')}
            subtitle={t('play.p2pSubtitle')}
            tag={t('play.tagP2p')}
            accentColor={theme.colors.accent}
            tintBg={theme.colors.accentMuted}
            icon={<P2pQrIcon size={22} color={theme.colors.accent} />}
            onPress={() => router.push('/game/p2p-setup')}
          />
        </View>
      </View>

      {/* Active Games Section */}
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
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>
                      {session.config.blackName} vs {session.config.whiteName}
                    </Text>
                    <Text style={styles.cardSub}>
                      {t('play.moveNumber', { count: session.snapshot.moveNumber })}{' '}
                      · {session.config.width}×{session.config.height} ·{' '}
                      {t(`rules.${session.config.rules}`)}
                    </Text>
                  </View>
                  <ChevronRightIcon size={18} color={theme.colors.textMuted} />
                </View>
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
                    <View style={{ flex: 1 }}>
                      <View style={styles.tileTitleRow}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {game.players.black.username} vs{' '}
                          {game.players.white.username}
                        </Text>
                        {isMyTurn ? (
                          <View style={styles.turnPill}>
                            <Text style={styles.turnPillText}>
                              {t('play.yourTurn')}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.cardSub}>
                        OGS · {game.width}×{game.height} ·{' '}
                        {t(`rules.${game.rules}`)}
                        {game.rengo ? ' · Rengo' : ''}
                      </Text>
                    </View>
                    <ChevronRightIcon size={18} color={theme.colors.textMuted} />
                  </View>
                </SurfaceCard>
              );
            })}
          </View>
        )}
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
                  <View style={styles.historyLeft}>
                    <HistorySgfIcon size={18} color={theme.colors.textSecondary} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {g.blackName} vs {g.whiteName}
                      </Text>
                      <Text style={styles.cardSub}>
                        {g.width}×{g.height} · {g.outcome ?? g.phase}
                      </Text>
                    </View>
                  </View>
                  <ChevronRightIcon size={18} color={theme.colors.textMuted} />
                </View>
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
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    color: theme.colors.textMuted,
  },
  list: {
    gap: theme.spacing.sm,
  },
  heroAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.accent,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.accent,
  },
  heroActionPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.988 }],
  },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: theme.radius.md,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: theme.typography.size.md,
    fontWeight: '700',
    color: theme.colors.onAccent,
  },
  heroSub: {
    marginTop: 3,
    fontSize: theme.typography.size.sm,
    color: 'rgba(255, 255, 255, 0.86)',
    lineHeight: 19,
  },
  heroTag: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  heroTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.onAccent,
  },
  actionTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.borderStrong,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: theme.spacing.sm,
  },
  actionTilePressed: {
    backgroundColor: theme.colors.surfaceSecondary,
    transform: [{ scale: 0.99 }],
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBody: {
    flex: 1,
  },
  tileTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    flexWrap: 'wrap',
  },
  tagPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  tagPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  historyLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  cardTitle: {
    fontSize: theme.typography.size.md,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    flexShrink: 1,
  },
  cardSub: {
    marginTop: 2,
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
  },
  emptyText: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
    lineHeight: theme.typography.lineHeight.sm,
  },
  turnPill: {
    backgroundColor: theme.colors.accentMuted,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  turnPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.accent,
  },
}));
