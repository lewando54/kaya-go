import React from 'react';
import { NativeTabs } from 'expo-router/native-tabs';
import { useTranslation } from 'react-i18next';
import { useUnistyles } from 'react-native-unistyles';
import { useAuthStore } from '@/stores/authStore';
import { useOgsOverview } from '@/services/api/ogsHooks';

/* eslint-disable @typescript-eslint/no-require-imports */
const PLAY_ICON = require('../../assets/icons/tab-play.png');
const LEARN_ICON = require('../../assets/icons/tab-learn.png');
const COMMUNITY_ICON = require('../../assets/icons/tab-community.png');
const PROFILE_ICON = require('../../assets/icons/tab-profile.png');
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * Native cross-platform bottom navigation:
 * - iOS 26+: Authentic Apple Liquid Glass floating tab bar with SF Symbols
 *   and automatic scroll-down minimization.
 * - Android: Authentic Material You / Material 3 NavigationBar with tonal active
 *   pill indicator, native ripple, and monochrome template-tinted icons.
 *
 * Tab order, labels, routes, and live turn badges stay 100% identical across both OSes.
 */
export default function TabsLayout() {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const userId = useAuthStore((s) => s.user?.id);
  const { data: overview } = useOgsOverview();

  const myTurnCount =
    userId && overview
      ? overview.active_games.filter(
          (g) =>
            g.phase !== 'finished' && g.json?.clock?.current_player === userId,
        ).length
      : 0;

  return (
    <NativeTabs
      tintColor={theme.colors.accent}
      minimizeBehavior="onScrollDown"
      backgroundColor={theme.colors.surfaceContainerLow}
      indicatorColor={theme.colors.accentMuted}
      rippleColor={theme.colors.ripple}
      labelVisibilityMode="labeled"
      badgeBackgroundColor={theme.colors.accent}
      badgeTextColor={theme.colors.onAccent}
      iconColor={{
        default: theme.colors.textMuted,
        selected: theme.colors.accent,
      }}
      labelStyle={{
        default: {
          color: theme.colors.textMuted,
          fontSize: 11,
          fontWeight: '500',
        },
        selected: {
          color: theme.colors.accent,
          fontSize: 11,
          fontWeight: '700',
        },
      }}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t('tabs.play')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'circle.grid.3x3', selected: 'circle.grid.3x3.fill' }}
          src={PLAY_ICON}
        />
        <NativeTabs.Trigger.Badge hidden={myTurnCount === 0}>
          {myTurnCount > 0 ? String(myTurnCount) : undefined}
        </NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="learn">
        <NativeTabs.Trigger.Label>{t('tabs.learn')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'book', selected: 'book.fill' }}
          src={LEARN_ICON}
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="community">
        <NativeTabs.Trigger.Label>{t('tabs.community')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="globe" src={COMMUNITY_ICON} />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>{t('tabs.profile')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }}
          src={PROFILE_ICON}
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
