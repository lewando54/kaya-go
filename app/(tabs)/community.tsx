import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { StatusBanner } from '@/components/ui/StatusBanner';
import { AdaptiveGlassGroup } from '@/components/ui/AdaptiveSurface';
import { TabScreenHeader } from '@/components/ui/TabScreenHeader';
import { useAuthStore } from '@/stores/authStore';
import { useSocketStore } from '@/stores/socketStore';
import {
  useAcceptOgsChallengeMutation,
  useChallengePlayerMutation,
  useOgsBots,
  useOgsGroups,
  useOgsLadders,
  useOgsOpenChallenges,
  useOgsTournaments,
} from '@/services/api/ogsHooks';
import { formatOgsRank, ogsApi } from '@/services/api/ogsApi';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import { ogsSocketClient } from '@/services/ogs-socket/OgsSocketClient';
import {
  groupBotsByTier,
  type BotSkillTierId,
} from '@/features/ogs/botGrouping';

type CommunitySection =
  | 'challenges'
  | 'bots'
  | 'ladders'
  | 'tournaments'
  | 'groups'
  | 'chat'
  | 'rengo';

const VALID_SECTIONS: ReadonlySet<string> = new Set([
  'challenges',
  'bots',
  'ladders',
  'tournaments',
  'groups',
  'chat',
  'rengo',
]);

interface GlobalChatMsg {
  id: string;
  username: string;
  body: string;
}

const TIER_DOT_COLOR: Record<BotSkillTierId, string> = {
  beginner: '#2E6F4E',
  intermediate: '#3B6E8C',
  advanced: '#A65E0B',
  dan: '#B83B2A',
};

const TIER_TITLE_KEY: Record<
  BotSkillTierId,
  | 'community.botTierBeginner'
  | 'community.botTierIntermediate'
  | 'community.botTierAdvanced'
  | 'community.botTierDan'
> = {
  beginner: 'community.botTierBeginner',
  intermediate: 'community.botTierIntermediate',
  advanced: 'community.botTierAdvanced',
  dan: 'community.botTierDan',
};

export default function CommunityScreen() {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string }>();
  const authStatus = useAuthStore((s) => s.status);
  const onlineBotIds = useSocketStore((s) => s.onlineBotIds);
  const onlineBotSet = useMemo(() => new Set(onlineBotIds), [onlineBotIds]);

  const initialSection: CommunitySection =
    params.section && VALID_SECTIONS.has(params.section)
      ? (params.section as CommunitySection)
      : 'challenges';

  const [section, setSection] = useState<CommunitySection>(initialSection);
  const [chatChannel, setChatChannel] = useState('global-polish');
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<GlobalChatMsg[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [challengingBotId, setChallengingBotId] = useState<number | null>(null);

  // Sync tab when navigated via deep-link / Play button (`section=bots`, etc.)
  useEffect(() => {
    if (params.section && VALID_SECTIONS.has(params.section)) {
      setSection(params.section as CommunitySection);
    }
  }, [params.section]);

  const { data: challenges, isLoading: challengesLoading } = useOgsOpenChallenges();
  const {
    data: bots,
    isLoading: botsLoading,
    isError: botsError,
    refetch: refetchBots,
  } = useOgsBots();
  const { data: ladders } = useOgsLadders();
  const { data: tournaments } = useOgsTournaments();
  const { data: groups } = useOgsGroups();

  const groupedBots = useMemo(() => groupBotsByTier(bots ?? []), [bots]);

  const acceptMutation = useAcceptOgsChallengeMutation();
  const challengeBotMutation = useChallengePlayerMutation();

  useEffect(() => {
    if (authStatus !== 'authenticated' || section !== 'chat') return;
    ogsSocketClient.joinGlobalChat(chatChannel);
    const onMsg = (payload: Record<string, unknown>) => {
      if (typeof payload.message === 'string' && typeof payload.username === 'string') {
        setChatMessages((prev) => [
          ...prev.slice(-60),
          {
            id: String(payload.uuid ?? `${Date.now()}-${Math.random()}`),
            username: payload.username as string,
            body: payload.message as string,
          },
        ]);
      }
    };
    ogsSocketClient.on('globalChatMessage', onMsg);
    return () => {
      ogsSocketClient.off('globalChatMessage', onMsg);
      ogsSocketClient.leaveGlobalChat(chatChannel);
    };
  }, [authStatus, chatChannel, section]);

  const tabs: Array<{ key: CommunitySection; label: string }> = [
    { key: 'challenges', label: t('community.challenges') },
    { key: 'bots', label: t('community.bots') },
    { key: 'rengo', label: t('community.rengo') },
    { key: 'ladders', label: t('community.ladders') },
    { key: 'tournaments', label: t('community.tournaments') },
    { key: 'groups', label: t('community.groups') },
    { key: 'chat', label: t('community.globalChat') },
  ];

  const handleAccept = async (challengeId: number) => {
    try {
      const res = await acceptMutation.mutateAsync(challengeId);
      router.push(`/game/ogs-${res.game}`);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : t('errors.unexpected'));
    }
  };

  const handleQuickChallengeBot = async (botId: number, botName: string) => {
    if (authStatus !== 'authenticated') {
      router.push('/(tabs)/profile');
      return;
    }
    setChallengingBotId(botId);
    setFeedback(null);
    try {
      const res = await challengeBotMutation.mutateAsync({
        targetPlayerId: botId,
        payload: {
          name: `vs ${botName}`,
          width: 9,
          height: 9,
          rules: 'japanese',
          ranked: false,
          handicap: 0,
          disableAnalysis: false,
          timeControl: CLOCK_PRESETS.live_byoyomi,
          color: 'automatic',
        },
      });
      if (res.game) {
        ogsSocketClient.startChallengeKeepalive(res.challenge, res.game);
        setTimeout(() => ogsSocketClient.stopChallengeKeepalive(), 10_000);
        router.push(`/game/ogs-${res.game}`);
      } else {
        setFeedback(t('community.botChallengeSent', { bot: botName }));
      }
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : t('errors.unexpected'));
    } finally {
      setChallengingBotId(null);
    }
  };

  // Allow Guests to browse public OGS Bots list directly; gate auth-only tabs cleanly
  const requiresAuthForCurrentTab =
    authStatus !== 'authenticated' && section !== 'bots';

  return (
    <View style={styles.screen} testID="community-screen">
      <View style={styles.headerPad}>
        <TabScreenHeader title={t('community.title')} />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.pillBar}
        contentContainerStyle={styles.pillBarContent}
      >
        <AdaptiveGlassGroup spacing={6} style={styles.pillGroupRow}>
          {tabs.map((tab) => (
            <NativeButton
              key={tab.key}
              testID={`community-tab-${tab.key}`}
              size="sm"
              variant={section === tab.key ? 'primary' : 'secondary'}
              label={tab.label}
              onPress={() => {
                setFeedback(null);
                setSection(tab.key);
              }}
            />
          ))}
        </AdaptiveGlassGroup>
      </ScrollView>

      {requiresAuthForCurrentTab ? (
        <View style={styles.guestWrap} testID="community-guest-gate">
          <SurfaceCard style={styles.guestCard}>
            <Text style={styles.cardTitle}>{t('community.title')}</Text>
            <Text style={styles.cardSub}>{t('community.signInRequired')}</Text>
            <NativeButton
              label={t('common.signInOgs')}
              onPress={() => router.push('/(tabs)/profile')}
            />
          </SurfaceCard>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {feedback ? <StatusBanner message={feedback} tone="info" /> : null}

          {section === 'challenges' ? (
            <View style={styles.list}>
              <NativeButton
                label={t('setup.createChallenge')}
                onPress={() => router.push('/game/ogs-challenge')}
              />
              {challengesLoading ? (
                <ActivityIndicator
                  style={styles.loader}
                  color={theme.colors.accent}
                />
              ) : null}
              {(challenges ?? [])
                .filter((c) => !c.game.rengo)
                .map((ch) => (
                  <SurfaceCard key={ch.id}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>
                          {ch.challenger.username} (
                          {formatOgsRank(ch.challenger.ranking)})
                        </Text>
                        <Text style={styles.cardSub}>
                          {ch.game.width}×{ch.game.height} ·{' '}
                          {t(`rules.${ch.game.rules}`)} ·{' '}
                          {ch.game.ranked
                            ? t('common.ranked')
                            : t('common.unranked')}
                        </Text>
                      </View>
                      <NativeButton
                        size="sm"
                        label={t('community.acceptChallenge')}
                        onPress={() => void handleAccept(ch.id)}
                      />
                    </View>
                  </SurfaceCard>
                ))}
            </View>
          ) : null}

          {section === 'bots' ? (
            <View style={styles.botGroupsWrap} testID="ogs-bots-list">
              {authStatus !== 'authenticated' ? (
                <StatusBanner
                  message={t('community.signInToChallengeBot')}
                  tone="info"
                />
              ) : null}

              <Text style={styles.orderHint}>
                {t('community.botsWeakestFirst')}
              </Text>

              {botsLoading ? (
                <ActivityIndicator
                  style={styles.loader}
                  color={theme.colors.accent}
                />
              ) : botsError ? (
                <SurfaceCard style={styles.guestCard}>
                  <Text style={styles.cardSub}>{t('errors.networkOffline')}</Text>
                  <NativeButton
                    size="sm"
                    variant="secondary"
                    label={t('common.retry')}
                    onPress={() => void refetchBots()}
                  />
                </SurfaceCard>
              ) : groupedBots.length === 0 ? (
                <SurfaceCard>
                  <Text style={styles.cardSub}>{t('community.noBots')}</Text>
                </SurfaceCard>
              ) : (
                groupedBots.map((group) => (
                  <View key={group.tier} style={styles.tierSection}>
                    <View style={styles.tierHeader}>
                      <View style={styles.tierTitleGroup}>
                        <View
                          style={[
                            styles.tierDot,
                            { backgroundColor: TIER_DOT_COLOR[group.tier] },
                          ]}
                        />
                        <Text style={styles.tierTitle}>
                          {t(TIER_TITLE_KEY[group.tier])}
                        </Text>
                        <Text style={styles.tierRange}>{group.rangeLabel}</Text>
                      </View>
                      <Text style={styles.tierCount}>
                        {t('community.botsCount', { count: group.bots.length })}
                      </Text>
                    </View>

                    <View style={styles.list}>
                      {group.bots.map((bot) => (
                        <SurfaceCard key={bot.id}>
                          <View style={styles.rowBetween}>
                            <View style={styles.botRowLeft}>
                              <View
                                style={[
                                  styles.rankPill,
                                  { borderColor: TIER_DOT_COLOR[group.tier] },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.rankPillText,
                                    { color: TIER_DOT_COLOR[group.tier] },
                                  ]}
                                >
                                  {formatOgsRank(bot.ranking)}
                                </Text>
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.cardTitle} numberOfLines={1}>
                                  {bot.username}
                                </Text>
                                <Text style={styles.cardSub}>
                                  {onlineBotSet.has(bot.id)
                                    ? `● ${t('common.online')} · 9×9 Live`
                                    : 'AI · 9×9 Live'}
                                </Text>
                              </View>
                            </View>
                            <NativeButton
                              size="sm"
                              variant={
                                authStatus === 'authenticated'
                                  ? 'primary'
                                  : 'secondary'
                              }
                              loading={challengingBotId === bot.id}
                              label={
                                authStatus === 'authenticated'
                                  ? t('community.challengeBot')
                                  : t('common.signInOgs')
                              }
                              onPress={() =>
                                void handleQuickChallengeBot(bot.id, bot.username)
                              }
                            />
                          </View>
                        </SurfaceCard>
                      ))}
                    </View>
                  </View>
                ))
              )}
            </View>
          ) : null}

          {section === 'rengo' ? (
            <View style={styles.list}>
              <SurfaceCard>
                <Text style={styles.cardTitle}>{t('community.rengo')}</Text>
                <Text style={styles.cardSub}>{t('community.rengoSubtitle')}</Text>
                <View style={{ marginTop: 12 }}>
                  <NativeButton
                    label={t('setup.createChallenge')}
                    onPress={() => router.push('/game/ogs-challenge?rengo=1')}
                  />
                </View>
              </SurfaceCard>
              {(challenges ?? [])
                .filter((c) => Boolean(c.game.rengo))
                .map((ch) => (
                  <SurfaceCard key={ch.id}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>
                          {ch.game.name || 'Rengo'}
                        </Text>
                        <Text style={styles.cardSub}>
                          {ch.game.width}×{ch.game.height} ·{' '}
                          {t(`rules.${ch.game.rules}`)}
                        </Text>
                      </View>
                      <NativeButton
                        size="sm"
                        label={t('community.acceptChallenge')}
                        onPress={() => void handleAccept(ch.id)}
                      />
                    </View>
                  </SurfaceCard>
                ))}
            </View>
          ) : null}

          {section === 'ladders' ? (
            <View style={styles.list}>
              {(ladders ?? []).map((ladder) => (
                <SurfaceCard key={ladder.id}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{ladder.name}</Text>
                      <Text style={styles.cardSub}>
                        {ladder.width}×{ladder.height} ·{' '}
                        {t(`rules.${ladder.rules}`)}
                      </Text>
                    </View>
                    <NativeButton
                      size="sm"
                      variant="secondary"
                      label={t('community.joinLadder')}
                      onPress={() => {
                        void ogsApi
                          .joinLadder(ladder.id)
                          .then(() => setFeedback(`Joined ${ladder.name}`));
                      }}
                    />
                  </View>
                </SurfaceCard>
              ))}
            </View>
          ) : null}

          {section === 'tournaments' ? (
            <View style={styles.list}>
              {(tournaments ?? []).map((trn) => (
                <SurfaceCard key={trn.id}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{trn.name}</Text>
                      <Text style={styles.cardSub}>
                        {trn.board_size}×{trn.board_size} · {trn.tournament_type}{' '}
                        · {trn.state}
                      </Text>
                    </View>
                    <NativeButton
                      size="sm"
                      variant="secondary"
                      label={t('community.registerTournament')}
                      onPress={() => {
                        void ogsApi
                          .registerForTournament(trn.id)
                          .then(() => setFeedback(`Registered: ${trn.name}`));
                      }}
                    />
                  </View>
                </SurfaceCard>
              ))}
            </View>
          ) : null}

          {section === 'groups' ? (
            <View style={styles.list}>
              {(groups ?? []).map((grp) => (
                <SurfaceCard key={grp.id}>
                  <Text style={styles.cardTitle}>{grp.name}</Text>
                  {grp.description ? (
                    <Text style={styles.cardSub} numberOfLines={2}>
                      {grp.description}
                    </Text>
                  ) : null}
                </SurfaceCard>
              ))}
            </View>
          ) : null}

          {section === 'chat' ? (
            <View style={styles.list}>
              <View style={styles.rowGap}>
                {['global-polish', 'global-english'].map((ch) => (
                  <NativeButton
                    key={ch}
                    size="sm"
                    variant={chatChannel === ch ? 'primary' : 'secondary'}
                    label={ch}
                    onPress={() => {
                      setChatMessages([]);
                      setChatChannel(ch);
                    }}
                  />
                ))}
              </View>
              <SurfaceCard>
                {chatMessages.length === 0 ? (
                  <Text style={styles.cardSub}>#{chatChannel}</Text>
                ) : (
                  chatMessages.map((m) => (
                    <Text key={m.id} style={styles.chatLine}>
                      <Text style={styles.chatUser}>{m.username}: </Text>
                      {m.body}
                    </Text>
                  ))
                )}
              </SurfaceCard>
              <View style={styles.rowGap}>
                <TextInput
                  style={styles.input}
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
                    ogsSocketClient.sendGlobalChatMessage(chatChannel, trimmed);
                    setChatInput('');
                  }}
                />
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  guestWrap: {
    flex: 1,
    padding: theme.spacing.md,
    justifyContent: 'center',
  },
  guestCard: {
    gap: theme.spacing.md,
  },
  headerPad: {
    paddingHorizontal: theme.spacing.md,
  },
  pillBar: {
    maxHeight: 54,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  pillBarContent: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    alignItems: 'center',
  },
  pillGroupRow: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    alignItems: 'center',
  },
  content: {
    padding: theme.spacing.md,
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.xxl + 24,
  },
  list: {
    gap: theme.spacing.sm,
  },
  loader: {
    marginVertical: theme.spacing.lg,
  },
  botGroupsWrap: {
    gap: theme.spacing.md,
  },
  orderHint: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textMuted,
  },
  tierSection: {
    gap: theme.spacing.xs,
  },
  tierHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  tierTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  tierDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  tierTitle: {
    fontSize: theme.typography.size.sm,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  tierRange: {
    fontSize: theme.typography.size.xs,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  tierCount: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  botRowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  rankPill: {
    minWidth: 42,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: theme.radius.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    backgroundColor: theme.colors.background,
  },
  rankPillText: {
    fontSize: theme.typography.size.xs,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  rowGap: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: theme.typography.size.md,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  cardSub: {
    marginTop: 2,
    fontSize: theme.typography.size.sm,
    color: theme.colors.textSecondary,
  },
  chatLine: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.textPrimary,
    marginBottom: 6,
  },
  chatUser: {
    fontWeight: '700',
  },
  input: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    color: theme.colors.textPrimary,
    fontSize: theme.typography.size.sm,
  },
}));
