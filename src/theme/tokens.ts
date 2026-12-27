import { Platform } from 'react-native';

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: Platform.select({ ios: 16, android: 20, default: 14 }),
  lg: Platform.select({ ios: 22, android: 24, default: 20 }),
  pill: 999,
} as const;

export const typography = {
  fontFamily: {
    regular: Platform.select({ ios: 'System', android: 'Roboto', default: 'System' }),
    mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
  size: {
    xs: 12,
    sm: 14,
    md: 16,
    lg: 20,
    xl: 26,
    xxl: 32,
  },
  lineHeight: {
    xs: 16,
    sm: 20,
    md: 22,
    lg: 26,
    xl: 32,
    xxl: 38,
  },
} as const;

export const boardPalette = {
  kayaBase: '#DDB77A',
  kayaGrainDark: '#CCA362',
  kayaGrainLight: '#E6C68E',
  kayaBorder: '#9A7844',
  gridLine: '#2C2217',
  starPoint: '#2C2217',
  coordinateText: '#5A462B',
  blackStone: '#1B1D20',
  blackStoneHighlight: '#363A40',
  whiteStone: '#F4F1EA',
  whiteStoneEdge: '#D5CFC3',
  stoneShadow: 'rgba(18, 14, 9, 0.28)',
  lastMoveOnBlack: '#F4F1EA',
  lastMoveOnWhite: '#1B1D20',
  territoryBlack: 'rgba(27, 29, 32, 0.52)',
  territoryWhite: 'rgba(244, 241, 234, 0.68)',
  deadMarker: '#B83B2A',
  libertyMarker: '#2E6F4E',
  atariMarker: '#C93424',
  chainBridge: '#2E6F4E',
  eyeMarker: '#2E6F4E',
  targetFill: 'rgba(184, 59, 42, 0.14)',
  forbiddenFill: 'rgba(184, 59, 42, 0.12)',
  ghostBlack: 'rgba(27, 29, 32, 0.42)',
  ghostWhite: 'rgba(244, 241, 234, 0.56)',
} as const;

/**
 * Light theme inspired by Japanese Washi paper, ink (Sumi), and Hanko vermilion seal.
 * Deliberately flat, crisp, high-contrast — zero AI gradients or neon accents.
 */
export const washiLightTheme = {
  colors: {
    background: '#F7F4EE',
    surface: '#FFFFFF',
    surfaceSecondary: '#EFEAE0',
    surfaceContainerLow: '#F2EDE4',
    surfaceContainer: '#FFFFFF',
    surfaceContainerHigh: '#E8E2D5',
    border: '#E2DBCD',
    borderStrong: '#C8BFA9',
    textPrimary: '#1A1917',
    textSecondary: '#5F5B53',
    textMuted: '#8B867C',
    accent: '#B83B2A',
    accentMuted: '#F5E4E1',
    onAccent: '#FFFFFF',
    ripple: 'rgba(184, 59, 42, 0.14)',
    glassTint: 'rgba(255, 252, 247, 0.56)',
    glassChromeTint: 'rgba(247, 244, 238, 0.62)',
    glassAccentTint: 'rgba(184, 59, 42, 0.88)',
    success: '#2E6F4E',
    successMuted: '#E2F0E8',
    warning: '#A65E0B',
    warningMuted: '#F7ECD9',
    danger: '#B3261E',
    dangerMuted: '#F6E2E0',
    blackBadge: '#1B1D20',
    whiteBadge: '#F4F1EA',
  },
  board: boardPalette,
  spacing,
  radius,
  typography,
} as const;

/**
 * Dark theme inspired by Go slate stones and matte charcoal.
 */
export const slateDarkTheme = {
  colors: {
    background: '#141618',
    surface: '#1C1F22',
    surfaceSecondary: '#25292E',
    surfaceContainerLow: '#181B1E',
    surfaceContainer: '#1E2226',
    surfaceContainerHigh: '#282D33',
    border: '#2E3339',
    borderStrong: '#444B54',
    textPrimary: '#F2EFE9',
    textSecondary: '#A8A39A',
    textMuted: '#75716A',
    accent: '#D65745',
    accentMuted: '#341D1A',
    onAccent: '#FFFFFF',
    ripple: 'rgba(214, 87, 69, 0.22)',
    glassTint: 'rgba(28, 31, 34, 0.58)',
    glassChromeTint: 'rgba(22, 25, 29, 0.68)',
    glassAccentTint: 'rgba(214, 87, 69, 0.88)',
    success: '#4EA378',
    successMuted: '#1B3025',
    warning: '#D98E2B',
    warningMuted: '#332614',
    danger: '#E05A4F',
    dangerMuted: '#361C1A',
    blackBadge: '#0E1012',
    whiteBadge: '#E9E5DC',
  },
  board: boardPalette,
  spacing,
  radius,
  typography,
} as const;

export const breakpoints = {
  xs: 0,
  sm: 360,
  md: 600,
  lg: 840,
  xl: 1200,
} as const;
