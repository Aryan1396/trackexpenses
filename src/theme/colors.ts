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
  bgCanvas: '#050505',
  bgCard: '#222220',
  bgSubtle: '#2E2E2B',
  border: '#383834',
  textPrimary: '#F5F5DC',
  textSecondary: '#C8C4B4',
  mainComp: '#FAF0CA',
  mainCompText: '#141210',
  heroSub: 'rgba(13, 13, 12, 0.78)',
  heroChip: 'rgba(13, 13, 12, 0.10)',
  heroDivider: 'rgba(13, 13, 12, 0.18)',
  navBg: 'rgba(26, 26, 24, 0.58)',
  expense: '#FCA5A5',
  income: '#6EE7B7',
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
