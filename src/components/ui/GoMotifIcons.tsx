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
 * Handcrafted subtle Go-board watermark motifs representing the core tactical
 * essence of each Go Fundamentals lesson — flat mineral tint, zero AI clutter.
 */
export function LessonMotifWatermark({
  lessonId,
  color,
  size = 76,
}: {
  lessonId: string;
  color: string;
  size?: number;
}) {
  switch (lessonId) {
    case 'lesson-1-liberties':
      // Center stone with 4 orthogonal liberty rings
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
          <Line x1={12} y1={32} x2={52} y2={32} stroke={color} strokeWidth={1.5} opacity={0.45} />
          <Line x1={32} y1={12} x2={32} y2={52} stroke={color} strokeWidth={1.5} opacity={0.45} />
          <Circle cx={32} cy={32} r={8} fill={color} />
          <Circle cx={32} cy={16} r={3.5} stroke={color} strokeWidth={2} />
          <Circle cx={32} cy={48} r={3.5} stroke={color} strokeWidth={2} />
          <Circle cx={16} cy={32} r={3.5} stroke={color} strokeWidth={2} />
          <Circle cx={48} cy={32} r={3.5} stroke={color} strokeWidth={2} />
        </Svg>
      );

    case 'lesson-2-atari':
      // Surrounded stone in Atari with 1 remaining glowing-free liberty ring
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
          <Circle cx={32} cy={32} r={7.5} stroke={color} strokeWidth={2.2} />
          <Circle cx={32} cy={15} r={6.5} fill={color} />
          <Circle cx={32} cy={49} r={6.5} fill={color} />
          <Circle cx={15} cy={32} r={6.5} fill={color} />
          <Circle cx={49} cy={32} r={5.5} stroke={color} strokeWidth={2} strokeDasharray="3 2.5" />
        </Svg>
      );

    case 'lesson-3-ko':
      // Classic symmetrical Ko diamond
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
          <Circle cx={24} cy={16} r={6} fill={color} />
          <Circle cx={12} cy={32} r={6} fill={color} />
          <Circle cx={24} cy={48} r={6} fill={color} />
          <Circle cx={40} cy={16} r={6} stroke={color} strokeWidth={2.2} />
          <Circle cx={52} cy={32} r={6} stroke={color} strokeWidth={2.2} />
          <Circle cx={40} cy={48} r={6} stroke={color} strokeWidth={2.2} />
          <Circle cx={36} cy={32} r={5} fill={color} opacity={0.85} />
          <Path d="M24 32h7" stroke={color} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );

    case 'lesson-4-two-eyes':
      // Living group with two crisp separated eye rings
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
          <Rect x={8} y={14} width={48} height={36} rx={12} stroke={color} strokeWidth={3} />
          <Circle cx={22} cy={32} r={6.5} stroke={color} strokeWidth={2.2} />
          <Circle cx={42} cy={32} r={6.5} stroke={color} strokeWidth={2.2} />
          <Circle cx={32} cy={32} r={4.5} fill={color} />
        </Svg>
      );

    case 'lesson-5-scoring':
      // Territory grid with marked black/white territory squares
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
          <Line x1={12} y1={16} x2={52} y2={16} stroke={color} strokeWidth={1.4} opacity={0.5} />
          <Line x1={12} y1={32} x2={52} y2={32} stroke={color} strokeWidth={1.4} opacity={0.5} />
          <Line x1={12} y1={48} x2={52} y2={48} stroke={color} strokeWidth={1.4} opacity={0.5} />
          <Line x1={32} y1={10} x2={32} y2={54} stroke={color} strokeWidth={2.5} />
          <Rect x={14} y={18} width={10} height={10} rx={2} fill={color} />
          <Rect x={14} y={35} width={10} height={10} rx={2} fill={color} opacity={0.65} />
          <Rect x={40} y={18} width={10} height={10} rx={2} stroke={color} strokeWidth={2} />
          <Rect x={40} y={35} width={10} height={10} rx={2} stroke={color} strokeWidth={2} />
        </Svg>
      );

    case 'lesson-6-tactics':
    default:
      // Diagonal Geta (net) tactical enclosure
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
          <Circle cx={26} cy={36} r={7} stroke={color} strokeWidth={2.2} />
          <Circle cx={14} cy={36} r={6} fill={color} />
          <Circle cx={26} cy={22} r={6} fill={color} />
          <Circle cx={42} cy={28} r={6} fill={color} />
          <Circle cx={38} cy={46} r={6} fill={color} opacity={0.7} />
        </Svg>
      );
  }
}
