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
  heroOutline: string;
  heroSub: string;
  heroChip: string;
  heroDivider: string;
  navBg: string;
  expense: string;
  income: string;
}

export const LIGHT_THEME: ThemePalette = {
  mode: 'light',
  bgCanvas: '#F4F1EC',
  bgCard: '#FFFFFF',
  bgSubtle: '#F5F3EF',
  border: '#E2DDD4',
  textPrimary: '#181411',
  textSecondary: '#635B53',
  mainComp: '#5C3A21',
  mainCompText: '#FFFFFF',
  heroBg: '#5C3A21',
  heroText: '#FFF8EF',
  heroProgress: '#EDD0AB',
  heroOutline: 'rgba(255, 223, 187, 0.25)',
  heroSub: '#F4E4D1',
  heroChip: 'rgba(255, 238, 218, 0.105)',
  heroDivider: 'rgba(255, 238, 218, 0.15)',
  navBg: 'rgba(255, 255, 255, 0.80)',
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
  heroBg: '#2E2928',
  heroText: '#FFF5E9',
  heroProgress: '#E7C7A3',
  heroOutline: '#66584E',
  heroSub: '#E5D5C4',
  heroChip: 'rgba(237, 206, 170, 0.085)',
  heroDivider: 'rgba(224, 190, 153, 0.14)',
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
