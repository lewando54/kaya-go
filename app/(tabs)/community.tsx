import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native-unistyles';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { NativeButton } from '@/components/ui/NativeButton';
import { StatusBanner } from '@/components/ui/StatusBanner';
import { useAuthStore } from '@/stores/authStore';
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

type CommunitySection =
  | 'challenges'
  | 'bots'
  | 'ladders'
  | 'tournaments'
  | 'groups'
  | 'chat'
  | 'rengo';

interface GlobalChatMsg {
  id: string;
  username: string;
  body: string;
}

export default function CommunityScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const authStatus = useAuthStore((s) => s.status);
  const [section, setSection] = useState<CommunitySection>('challenges');
  const [chatChannel, setChatChannel] = useState('global-polish');
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<GlobalChatMsg[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data: challenges } = useOgsOpenChallenges();
  const { data: bots } = useOgsBots();
  const { data: ladders } = useOgsLadders();
  const { data: tournaments } = useOgsTournaments();
  const { data: groups } = useOgsGroups();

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

  if (authStatus !== 'authenticated') {
    return (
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
    );
  }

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
        router.push(`/game/ogs-${res.game}`);
      } else {
        setFeedback(`Challenge sent to ${botName}`);
      }
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : t('errors.unexpected'));
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.pillBar}
        contentContainerStyle={styles.pillBarContent}
      >
        {tabs.map((tab) => (
          <NativeButton
            key={tab.key}
            size="sm"
            variant={section === tab.key ? 'primary' : 'secondary'}
            label={tab.label}
            onPress={() => {
              setFeedback(null);
              setSection(tab.key);
            }}
          />
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.content}>
        {feedback ? <StatusBanner message={feedback} tone="info" /> : null}

        {section === 'challenges' ? (
          <View style={styles.list}>
            <NativeButton
              label={t('setup.createChallenge')}
              onPress={() => router.push('/game/ogs-challenge')}
            />
            {(challenges ?? [])
              .filter((c) => !c.game.rengo)
              .map((ch) => (
                <SurfaceCard key={ch.id}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>
                        {ch.challenger.username} ({formatOgsRank(ch.challenger.ranking)})
                      </Text>
                      <Text style={styles.cardSub}>
                        {ch.game.width}×{ch.game.height} · {t(`rules.${ch.game.rules}`)} ·{' '}
                        {ch.game.ranked ? t('common.ranked') : t('common.unranked')}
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
          <View style={styles.list}>
            {(bots ?? []).map((bot) => (
              <SurfaceCard key={bot.id}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{bot.username}</Text>
                    <Text style={styles.cardSub}>
                      BOT · {formatOgsRank(bot.ranking)}
                    </Text>
                  </View>
                  <NativeButton
                    size="sm"
                    label={t('community.challengeBot')}
                    onPress={() => void handleQuickChallengeBot(bot.id, bot.username)}
                  />
                </View>
              </SurfaceCard>
            ))}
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
                      <Text style={styles.cardTitle}>{ch.game.name || 'Rengo'}</Text>
                      <Text style={styles.cardSub}>
                        {ch.game.width}×{ch.game.height} · {t(`rules.${ch.game.rules}`)}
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
                      {ladder.width}×{ladder.height} · {t(`rules.${ladder.rules}`)}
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
                      {trn.board_size}×{trn.board_size} · {trn.tournament_type} · {trn.state}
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
    backgroundColor: theme.colors.background,
    padding: theme.spacing.md,
    justifyContent: 'center',
  },
  guestCard: {
    gap: theme.spacing.md,
  },
  pillBar: {
    maxHeight: 54,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  pillBarContent: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
    gap: theme.spacing.xs,
    alignItems: 'center',
  },
  content: {
    padding: theme.spacing.md,
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.xxl,
  },
  list: {
    gap: theme.spacing.sm,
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
