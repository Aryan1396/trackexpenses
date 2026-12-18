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
  heroBg: string;
  heroText: string;
  heroProgress: string;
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
  heroBg: '#5C3A21',
  heroText: '#FFFFFF',
  heroProgress: '#FFFFFF',
  heroSub: 'rgba(255, 255, 255, 0.90)',
  heroChip: 'rgba(255, 255, 255, 0.18)',
  heroDivider: 'rgba(255, 255, 255, 0.22)',
  navBg: 'rgba(255, 255, 255, 0.72)',
  expense: '#DC2626',
  income: '#059669',
};

export const DARK_THEME: ThemePalette = {
  mode: 'dark',
  bgCanvas: '#121316',
  bgCard: '#1B1C20',
  bgSubtle: '#24262B',
  border: '#36383D',
  textPrimary: '#F4F1EC',
  textSecondary: '#B8B8B9',
  mainComp: '#E7C7A3',
  mainCompText: '#241A14',
  heroBg: '#302B2A',
  heroText: '#FFF5E9',
  heroProgress: '#E7C7A3',
  heroSub: '#DDCFC0',
  heroChip: 'rgba(237, 206, 170, 0.09)',
  heroDivider: 'rgba(224, 190, 153, 0.17)',
  navBg: 'rgba(30, 31, 35, 0.95)',
  expense: '#FFA6A8',
  income: '#8EE2B7',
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
