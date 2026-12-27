import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

export interface IconProps {
  size?: number;
  color: string;
}

export function ChevronRightIcon({ size = 18, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9 6l6 6-6 6"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function PlayOnlineIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.9} />
      <Path
        d="M3.5 12h17M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z"
        stroke={color}
        strokeWidth={1.6}
      />
    </Svg>
  );
}

export function LocalPassPlayIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={3} width={18} height={18} rx={3} stroke={color} strokeWidth={1.8} />
      <Line x1={12} y1={3} x2={12} y2={21} stroke={color} strokeWidth={1.3} opacity={0.5} />
      <Line x1={3} y1={12} x2={21} y2={12} stroke={color} strokeWidth={1.3} opacity={0.5} />
      <Circle cx={8.5} cy={8.5} r={2.6} fill={color} />
      <Circle cx={15.5} cy={15.5} r={2.6} stroke={color} strokeWidth={1.8} />
    </Svg>
  );
}

export function P2pQrIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={3} width={7} height={7} rx={1.2} stroke={color} strokeWidth={1.9} />
      <Rect x={14} y={3} width={7} height={7} rx={1.2} stroke={color} strokeWidth={1.9} />
      <Rect x={3} y={14} width={7} height={7} rx={1.2} stroke={color} strokeWidth={1.9} />
      <Rect x={14} y={14} width={3} height={3} fill={color} />
      <Rect x={18} y={18} width={3} height={3} fill={color} />
      <Rect x={18} y={14} width={2.5} height={2.5} fill={color} opacity={0.65} />
      <Rect x={14} y={18} width={2.5} height={2.5} fill={color} opacity={0.65} />
    </Svg>
  );
}

export function BotAiIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={4} y={7} width={16} height={12} rx={3} stroke={color} strokeWidth={1.9} />
      <Line x1={12} y1={3} x2={12} y2={7} stroke={color} strokeWidth={1.9} strokeLinecap="round" />
      <Circle cx={12} cy={3} r={1.3} fill={color} />
      <Circle cx={9.5} cy={13} r={1.6} fill={color} />
      <Circle cx={14.5} cy={13} r={1.6} stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

export function HistorySgfIcon({ size = 20, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={8.5} stroke={color} strokeWidth={1.8} />
      <Path
        d="M12 7.5V12l3.2 2"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * Clean, grid-aligned 44x44 mini Go-board diagrams depicting each lesson's exact concept.
 * Symmetrical, never clipped, legible at a glance on both light and dark themes.
 */
export function LessonMiniDiagram({
  lessonId,
  color,
  gridColor,
  size = 44,
}: {
  lessonId: string;
  color: string;
  gridColor: string;
  size?: number;
}) {
  // Base 3x3 intersections at x/y = 10, 22, 34 inside 44x44 viewBox
  const BaseGrid = () => (
    <>
      <Line x1={6} y1={10} x2={38} y2={10} stroke={gridColor} strokeWidth={1} />
      <Line x1={6} y1={22} x2={38} y2={22} stroke={gridColor} strokeWidth={1} />
      <Line x1={6} y1={34} x2={38} y2={34} stroke={gridColor} strokeWidth={1} />
      <Line x1={10} y1={6} x2={10} y2={38} stroke={gridColor} strokeWidth={1} />
      <Line x1={22} y1={6} x2={22} y2={38} stroke={gridColor} strokeWidth={1} />
      <Line x1={34} y1={6} x2={34} y2={38} stroke={gridColor} strokeWidth={1} />
    </>
  );

  switch (lessonId) {
    case 'lesson-1-liberties':
      // One stone in the center with 4 crisp liberty markers on its 4 neighbors
      return (
        <Svg width={size} height={size} viewBox="0 0 44 44" fill="none">
          <BaseGrid />
          <Circle cx={22} cy={22} r={5} fill={color} />
          <Circle cx={22} cy={10} r={2.6} fill="#FFFFFF" stroke={color} strokeWidth={1.6} />
          <Circle cx={22} cy={34} r={2.6} fill="#FFFFFF" stroke={color} strokeWidth={1.6} />
          <Circle cx={10} cy={22} r={2.6} fill="#FFFFFF" stroke={color} strokeWidth={1.6} />
          <Circle cx={34} cy={22} r={2.6} fill="#FFFFFF" stroke={color} strokeWidth={1.6} />
        </Svg>
      );

    case 'lesson-2-atari':
      // Surrounded white stone at (22,22) with 3 black stones + 1 target cross on its last liberty (34,22)
      return (
        <Svg width={size} height={size} viewBox="0 0 44 44" fill="none">
          <BaseGrid />
          <Circle cx={22} cy={22} r={4.6} fill="#FFFFFF" stroke={color} strokeWidth={1.8} />
          <Circle cx={22} cy={10} r={4.6} fill={color} />
          <Circle cx={22} cy={34} r={4.6} fill={color} />
          <Circle cx={10} cy={22} r={4.6} fill={color} />
          <Circle cx={34} cy={22} r={2.8} fill={color} opacity={0.35} />
          <Circle cx={34} cy={22} r={2.8} stroke={color} strokeWidth={1.5} />
        </Svg>
      );

    case 'lesson-3-ko':
      // Textbook symmetric Ko shape aligned cleanly on grid
      return (
        <Svg width={size} height={size} viewBox="0 0 44 44" fill="none">
          <BaseGrid />
          <Circle cx={16} cy={11} r={4.2} fill={color} />
          <Circle cx={16} cy={33} r={4.2} fill={color} />
          <Circle cx={9} cy={22} r={4.2} fill={color} />
          <Circle cx={28} cy={11} r={4.2} fill="#FFFFFF" stroke={color} strokeWidth={1.8} />
          <Circle cx={28} cy={33} r={4.2} fill="#FFFFFF" stroke={color} strokeWidth={1.8} />
          <Circle cx={35} cy={22} r={4.2} fill="#FFFFFF" stroke={color} strokeWidth={1.8} />
          <Circle cx={22} cy={22} r={3.6} fill={color} />
        </Svg>
      );

    case 'lesson-4-two-eyes':
      // Crisp living black wall across 3 rows leaving 2 clear separate eye intersections
      return (
        <Svg width={size} height={size} viewBox="0 0 44 44" fill="none">
          <Line x1={6} y1={14} x2={38} y2={14} stroke={gridColor} strokeWidth={1} />
          <Line x1={6} y1={28} x2={38} y2={28} stroke={gridColor} strokeWidth={1} />
          <Line x1={11} y1={6} x2={11} y2={38} stroke={gridColor} strokeWidth={1} />
          <Line x1={22} y1={6} x2={22} y2={38} stroke={gridColor} strokeWidth={1} />
          <Line x1={33} y1={6} x2={33} y2={38} stroke={gridColor} strokeWidth={1} />
          {/* Stones surrounding two eyes at (11,14) and (33,14) */}
          <Circle cx={22} cy={14} r={4.5} fill={color} />
          <Circle cx={11} cy={28} r={4.5} fill={color} />
          <Circle cx={22} cy={28} r={4.5} fill={color} />
          <Circle cx={33} cy={28} r={4.5} fill={color} />
          {/* Two clean eye rings */}
          <Circle cx={11} cy={14} r={3} stroke={color} strokeWidth={1.6} />
          <Circle cx={33} cy={14} r={3} stroke={color} strokeWidth={1.6} />
        </Svg>
      );

    case 'lesson-5-scoring':
      // Split territory diagram: solid black territory squares on left, white squares on right
      return (
        <Svg width={size} height={size} viewBox="0 0 44 44" fill="none">
          <BaseGrid />
          <Line x1={22} y1={6} x2={22} y2={38} stroke={color} strokeWidth={2.2} />
          <Rect x={7.5} y={7.5} width={5} height={5} rx={1} fill={color} />
          <Rect x={7.5} y={19.5} width={5} height={5} rx={1} fill={color} />
          <Rect x={7.5} y={31.5} width={5} height={5} rx={1} fill={color} />
          <Rect x={31.5} y={7.5} width={5} height={5} rx={1} fill="#FFFFFF" stroke={color} strokeWidth={1.6} />
          <Rect x={31.5} y={19.5} width={5} height={5} rx={1} fill="#FFFFFF" stroke={color} strokeWidth={1.6} />
          <Rect x={31.5} y={31.5} width={5} height={5} rx={1} fill="#FFFFFF" stroke={color} strokeWidth={1.6} />
        </Svg>
      );

    case 'lesson-6-tactics':
    default:
      // Clean Geta (net) capturing the center white stone
      return (
        <Svg width={size} height={size} viewBox="0 0 44 44" fill="none">
          <BaseGrid />
          <Circle cx={22} cy={22} r={4.5} fill="#FFFFFF" stroke={color} strokeWidth={1.8} />
          <Circle cx={10} cy={22} r={4.5} fill={color} />
          <Circle cx={22} cy={10} r={4.5} fill={color} />
          <Circle cx={34} cy={34} r={4.5} fill={color} />
          <Circle cx={34} cy={34} r={2} fill="#FFFFFF" />
        </Svg>
      );
  }
}
