import React from 'react';
import Svg, { Circle, Line, Path, Polygon, Rect } from 'react-native-svg';
import type {
  AlternativeReasonKey,
  MoveQuality,
} from '@/features/review/gameAnalysis';

export interface QualityVisualSpec {
  color: string;
  tintBg: string;
  boardSymbol: string;
}

export function getMoveQualityVisual(
  quality: MoveQuality,
  isDark: boolean,
): QualityVisualSpec {
  switch (quality) {
    case 'excellent':
      return {
        color: isDark ? '#4EA378' : '#2E6F4E',
        tintBg: isDark ? '#1B3025' : '#E2F0E8',
        boardSymbol: '★',
      };
    case 'good':
      return {
        color: isDark ? '#63A3C9' : '#2D6284',
        tintBg: isDark ? '#1B2A35' : '#E3EEF5',
        boardSymbol: '✓',
      };
    case 'inaccuracy':
      return {
        color: isDark ? '#E09C3E' : '#A65E0B',
        tintBg: isDark ? '#332614' : '#F7ECD9',
        boardSymbol: '?!',
      };
    case 'mistake':
      return {
        color: isDark ? '#E57A54' : '#C9522B',
        tintBg: isDark ? '#36211A' : '#FAE6DE',
        boardSymbol: '!',
      };
    case 'blunder':
      return {
        color: isDark ? '#E05A4F' : '#B3261E',
        tintBg: isDark ? '#361C1A' : '#F6E2E0',
        boardSymbol: '✕',
      };
  }
}

export const CANDIDATE_RANK_STYLES: ReadonlyArray<{
  color: string;
  boardSymbol: string;
  label: string;
}> = [
  { color: '#2E6F4E', boardSymbol: '★', label: 'A' },
  { color: '#2D6284', boardSymbol: 'B', label: 'B' },
  { color: '#A65E0B', boardSymbol: 'C', label: 'C' },
];

export function MoveQualityIcon({
  quality,
  color,
  size = 14,
}: {
  quality: MoveQuality;
  color: string;
  size?: number;
}) {
  switch (quality) {
    case 'excellent':
      // Crisp 5-point star
      return (
        <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
          <Polygon
            points="8,1.5 10,5.6 14.5,6.2 11.2,9.4 12,13.9 8,11.7 4,13.9 4.8,9.4 1.5,6.2 6,5.6"
            fill={color}
          />
        </Svg>
      );
    case 'good':
      // Crisp checkmark inside subtle circle
      return (
        <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
          <Circle cx={8} cy={8} r={6.5} stroke={color} strokeWidth={1.6} />
          <Path
            d="M5 8.2l2 2.1 4-4.3"
            stroke={color}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'inaccuracy':
      // Question/inaccuracy ring
      return (
        <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
          <Circle cx={8} cy={8} r={6.5} stroke={color} strokeWidth={1.6} />
          <Path
            d="M6.2 6.3a1.9 1.9 0 1 1 2.7 1.7c-.6.3-.9.7-.9 1.3"
            stroke={color}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          <Circle cx={8} cy={11.8} r={1} fill={color} />
        </Svg>
      );
    case 'mistake':
      // Warning triangle with exclamation
      return (
        <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
          <Path
            d="M8 2.2L14.2 13.2H1.8L8 2.2z"
            stroke={color}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <Line
            x1={8}
            y1={6.2}
            x2={8}
            y2={9.4}
            stroke={color}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          <Circle cx={8} cy={11.4} r={0.95} fill={color} />
        </Svg>
      );
    case 'blunder':
      // Filled danger circle with crisp X
      return (
        <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
          <Circle cx={8} cy={8} r={6.8} fill={color} />
          <Line
            x1={5.3}
            y1={5.3}
            x2={10.7}
            y2={10.7}
            stroke="#FFFFFF"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <Line
            x1={10.7}
            y1={5.3}
            x2={5.3}
            y2={10.7}
            stroke="#FFFFFF"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </Svg>
      );
  }
}

export function AlternativeReasonIcon({
  reasonKey,
  color,
  size = 15,
}: {
  reasonKey: AlternativeReasonKey;
  color: string;
  size?: number;
}) {
  switch (reasonKey) {
    case 'review.altCapture':
      // Target crosshair for Atari capture
      return (
        <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
          <Circle cx={8} cy={8} r={5} stroke={color} strokeWidth={1.5} />
          <Circle cx={8} cy={8} r={1.8} fill={color} />
          <Line x1={8} y1={1.5} x2={8} y2={3.5} stroke={color} strokeWidth={1.5} strokeLinecap="round" />
          <Line x1={8} y1={12.5} x2={8} y2={14.5} stroke={color} strokeWidth={1.5} strokeLinecap="round" />
          <Line x1={1.5} y1={8} x2={3.5} y2={8} stroke={color} strokeWidth={1.5} strokeLinecap="round" />
          <Line x1={12.5} y1={8} x2={14.5} y2={8} stroke={color} strokeWidth={1.5} strokeLinecap="round" />
        </Svg>
      );
    case 'review.altSaveAtari':
      // Shield for rescuing group from Atari
      return (
        <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
          <Path
            d="M8 1.8L13 3.8v4.1c0 3.2-2.1 5.4-5 6.4-2.9-1-5-3.2-5-6.4V3.8L8 1.8z"
            stroke={color}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <Path
            d="M5.7 8.1l1.5 1.5 3.1-3.2"
            stroke={color}
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'review.altAtariPressure':
      // Lightning bolt for tactical pressure
      return (
        <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
          <Path
            d="M9.2 1.8L3.8 8.8h4L6.8 14.2l5.4-7h-4l1-5.4z"
            fill={color}
          />
        </Svg>
      );
    case 'review.altTerritory':
      // Grid square for territory expansion
      return (
        <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
          <Rect x={2.2} y={2.2} width={11.6} height={11.6} rx={2} stroke={color} strokeWidth={1.5} />
          <Line x1={8} y1={2.2} x2={8} y2={13.8} stroke={color} strokeWidth={1.2} />
          <Line x1={2.2} y1={8} x2={13.8} y2={8} stroke={color} strokeWidth={1.2} />
          <Rect x={4.1} y={4.1} width={2.4} height={2.4} rx={0.5} fill={color} />
        </Svg>
      );
    case 'review.altAiTop':
    default:
      // Star for KataGo AI top recommendation
      return (
        <Svg width={size} height={size} viewBox="0 0 16 16" fill="none">
          <Polygon
            points="8,1.5 9.8,5.8 14.3,6.3 10.9,9.3 11.9,13.8 8,11.5 4.1,13.8 5.1,9.3 1.7,6.3 6.2,5.8"
            fill={color}
          />
        </Svg>
      );
  }
}
