import { ThemeMode } from '../types';

export interface ThemePalette {
  mode: ThemeMode;
  bgCanvas: string;
  bgCard: string;
  bgSubtle: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  mainComp: string;
  mainCompText: string;
  heroSub: string;
  heroChip: string;
  heroDivider: string;
  navBg: string;
  expense: string;
  income: string;
}

export const LIGHT_THEME: ThemePalette = {
  mode: 'light',
  bgCanvas: '#EFECE6',
  bgCard: '#FFFFFF',
  bgSubtle: '#F5F3EF',
  border: '#E2DDD4',
  textPrimary: '#181411',
  textSecondary: '#635B53',
  mainComp: '#5C3A21',
  mainCompText: '#FFFFFF',
  heroSub: 'rgba(255, 255, 255, 0.90)',
  heroChip: 'rgba(255, 255, 255, 0.18)',
  heroDivider: 'rgba(255, 255, 255, 0.22)',
  navBg: 'rgba(255, 255, 255, 0.72)',
  expense: '#DC2626',
  income: '#059669',
};

export const DARK_THEME: ThemePalette = {
  mode: 'dark',
  bgCanvas: '#161618',
  bgCard: '#222225',
  bgSubtle: '#2D2D32',
  border: '#3B3B42',
  textPrimary: '#F4F4F6',
  textSecondary: '#A1A1AA',
  mainComp: '#F0DFC2',
  mainCompText: '#161618',
  heroSub: 'rgba(22, 22, 24, 0.76)',
  heroChip: 'rgba(22, 22, 24, 0.09)',
  heroDivider: 'rgba(22, 22, 24, 0.16)',
  navBg: 'rgba(34, 34, 37, 0.94)',
  expense: '#FB7185',
  income: '#34D399',
};

export const MULTI_COLORS = [
  '#F97316',
  '#0EA5E9',
  '#F43F5E',
  '#F59E0B',
  '#10B981',
  '#14B8A6',
  '#3B82F6',
  '#06B6D4',
  '#D97706',
  '#EC4899',
];

export const EMOJI_CHOICES = [
  '🍔', '🍕', '☕', '🍰', '🥗', '🍺', '🚕', '🚗',
  '🚌', '🚆', '✈️', '⛽', '🛍️', '👕', '👟', '💄',
  '⚡', '💡', '💧', '📶', '🏠', '🔧', '💊', '🏥',
  '🏋️', '🧘', '🛒', '🥦', '🎬', '🎮', '🎵', '🎧',
  '📚', '🎓', '💼', '💻', '📱', '📷', '🐶', '🐱',
  '🌱', '🎁', '💐', '🎉', '💳', '💰', '🧾', '📦',
];
