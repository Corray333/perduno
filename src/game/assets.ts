import type { AvatarId, CupColor } from '../shared/protocol';

export const TABLE_FELT_IMG = '/src/assets/images/perudo_table_felt_1798618962280.jpg';
export const HERO_CUP_IMG = '/src/assets/images/perudo_cup_hero_1798618964622.jpg';

export interface AvatarInfo {
  id: AvatarId;
  label: string;
  subtitle: string;
  image: string;
  fallbackBg: string;
}

export const AVATAR_INFO: Record<AvatarId, AvatarInfo> = {
  merchant: {
    id: 'merchant',
    label: 'Купец Матео',
    subtitle: 'Торговец из Куско',
    image: '/src/assets/images/avatar_merchant_1798618961537.jpg',
    fallbackBg: 'from-[#5a221d] to-[#231410]',
  },
  priestess: {
    id: 'priestess',
    label: 'Жрица Инти',
    subtitle: 'Хранительница солнца',
    image: '/src/assets/images/avatar_priestess_1798618963499.jpg',
    fallbackBg: 'from-[#164a46] to-[#0e201f]',
  },
  captain: {
    id: 'captain',
    label: 'Капитан Кортес',
    subtitle: 'Авантюрист морей',
    image: '/src/assets/images/avatar_captain_1798618964975.jpg',
    fallbackBg: 'from-[#28384a] to-[#121922]',
  },
  golem: {
    id: 'golem',
    label: 'Каменный Идол',
    subtitle: 'Древний автомат',
    image: '/src/assets/images/avatar_golem_bot_1798618967130.jpg',
    fallbackBg: 'from-[#4f3c21] to-[#1e170e]',
  },
};

export interface CupColorStyle {
  id: CupColor;
  label: string;
  bodyHex: string;
  rimHex: string;
  glowClass: string;
  borderHex: string;
  accentHex: string;
}

export const CUP_COLOR_STYLES: Record<CupColor, CupColorStyle> = {
  crimson: {
    id: 'crimson',
    label: 'Бордовый',
    bodyHex: '#7c2429',
    rimHex: '#b83e42',
    glowClass: 'shadow-[#d9463e]/25',
    borderHex: '#d9463e',
    accentHex: '#e86860',
  },
  emerald: {
    id: 'emerald',
    label: 'Изумрудный',
    bodyHex: '#185c49',
    rimHex: '#288f74',
    glowClass: 'shadow-[#2bb596]/25',
    borderHex: '#2bb596',
    accentHex: '#4fd1b5',
  },
  gold: {
    id: 'gold',
    label: 'Золотой',
    bodyHex: '#8a5d19',
    rimHex: '#cf9532',
    glowClass: 'shadow-[#e0a43b]/25',
    borderHex: '#e0a43b',
    accentHex: '#f2c15a',
  },
  cobalt: {
    id: 'cobalt',
    label: 'Лазурный',
    bodyHex: '#214573',
    rimHex: '#3c71b5',
    glowClass: 'shadow-[#4f86d6]/25',
    borderHex: '#4f86d6',
    accentHex: '#76a5e8',
  },
};

export const BOT_NAMES = ['Бот Пако', 'Бот Чоко', 'Бот Инти', 'Бот Лама'];
