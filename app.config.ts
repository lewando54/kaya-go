import type { ConfigContext, ExpoConfig } from 'expo/config';

type AppEnv = 'dev' | 'staging' | 'prod';

const rawEnv = process.env.APP_ENV;
const APP_ENV: AppEnv =
  rawEnv === 'staging' || rawEnv === 'prod' ? rawEnv : 'dev';

interface EnvProfile {
  name: string;
  appId: string;
  scheme: string;
  ogsBaseUrl: string;
  ogsWsUrl: string;
}

const ENV_PROFILES: Record<AppEnv, EnvProfile> = {
  dev: {
    name: 'Kaya (Dev)',
    appId: 'com.kaya.go.dev',
    scheme: 'kaya-dev',
    ogsBaseUrl: 'https://beta.online-go.com',
    ogsWsUrl: 'https://beta.online-go.com',
  },
  staging: {
    name: 'Kaya (Staging)',
    appId: 'com.kaya.go.staging',
    scheme: 'kaya-staging',
    ogsBaseUrl: 'https://beta.online-go.com',
    ogsWsUrl: 'https://beta.online-go.com',
  },
  prod: {
    name: 'Kaya',
    appId: 'com.kaya.go',
    scheme: 'kaya',
    ogsBaseUrl: 'https://online-go.com',
    ogsWsUrl: 'https://online-go.com',
  },
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const profile = ENV_PROFILES[APP_ENV];

  return {
    ...config,
    name: profile.name,
    slug: 'kaya-go',
    version: '0.1.0',
    orientation: 'portrait',
    scheme: profile.scheme,
    userInterfaceStyle: 'automatic',
    ios: {
      bundleIdentifier: profile.appId,
      supportsTablet: true,
      infoPlist: {
        NSCameraUsageDescription:
          'Kaya uses the camera only to scan P2P pairing QR codes.',
        UIBackgroundModes: ['fetch'],
      },
    },
    android: {
      package: profile.appId,
      permissions: ['android.permission.CAMERA', 'android.permission.INTERNET'],
    },
    plugins: [
      'expo-router',
      'expo-localization',
      'expo-secure-store',
      'expo-sqlite',
      'expo-sharing',
      [
        'expo-notifications',
        {
          color: '#B83B2A',
          enableRemoteNotifications: false,
        },
      ],
      'expo-background-task',
      [
        'expo-camera',
        {
          cameraPermission:
            'Kaya uses the camera only to scan P2P pairing QR codes.',
        },
      ],
      [
        '@config-plugins/react-native-webrtc',
        {
          cameraPermission: false,
          microphonePermission: false,
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      appEnv: APP_ENV,
      ogsBaseUrl: profile.ogsBaseUrl,
      ogsWsUrl: profile.ogsWsUrl,
      ogsOAuthClientId: process.env.EXPO_PUBLIC_OGS_CLIENT_ID ?? '',
      ogsOAuthRedirectUri: process.env.EXPO_PUBLIC_OGS_REDIRECT_URI ?? '',
      eas: {
        projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? '',
      },
    },
  };
};
