import { type Sticker, StickerCode } from '@core/api-client/listoAPI.schemas';
import { dayLabel, localDay } from '@core/menu/week';

export type StickerLook = {
  shape: 'round' | 'pill';
  tone: 'mark' | 'accent';
  aisle?: 'r-fl' | 'r-frais' | 'r-epi' | 'r-surg' | 'r-hyg' | 'r-boul' | 'r-bois' | 'r-entr';
};

export const STICKER_LOOKS: Record<StickerCode, StickerLook> = {
  'first-list': { shape: 'round', tone: 'mark', aisle: 'r-fl' },
  together: { shape: 'pill', tone: 'mark' },
  'nothing-forgotten': { shape: 'round', tone: 'mark', aisle: 'r-frais' },
  'ten-cooked': { shape: 'pill', tone: 'mark', aisle: 'r-epi' },
  'menu-kept': { shape: 'round', tone: 'accent' },
  'second-store': { shape: 'pill', tone: 'mark', aisle: 'r-hyg' },
  'first-import': { shape: 'round', tone: 'mark', aisle: 'r-surg' },
  'five-weeks': { shape: 'pill', tone: 'mark' },
  'early-bird': { shape: 'round', tone: 'mark', aisle: 'r-boul' },
  'twenty-recipes': { shape: 'pill', tone: 'mark', aisle: 'r-fl' },
  'well-ordered': { shape: 'round', tone: 'mark', aisle: 'r-epi' },
  'clever-cupboard': { shape: 'pill', tone: 'mark', aisle: 'r-bois' },
  'something-new': { shape: 'round', tone: 'mark', aisle: 'r-fl' },
  'golden-menu': { shape: 'pill', tone: 'accent' },
  express: { shape: 'round', tone: 'mark', aisle: 'r-frais' },
  'ten-weeks': { shape: 'pill', tone: 'mark' },
  'bigger-household': { shape: 'round', tone: 'mark', aisle: 'r-hyg' },
  'three-stores': { shape: 'pill', tone: 'mark', aisle: 'r-surg' },
  'fifty-recipes': { shape: 'round', tone: 'mark', aisle: 'r-epi' },
  'fifty-lists': { shape: 'pill', tone: 'mark', aisle: 'r-boul' },
  favourites: { shape: 'round', tone: 'accent' },
  'morning-person': { shape: 'pill', tone: 'mark', aisle: 'r-boul' },
  'full-menu': { shape: 'round', tone: 'mark', aisle: 'r-bois' },
  'as-a-team': { shape: 'pill', tone: 'mark', aisle: 'r-entr' },
};

const SHORT_MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

export const knownStickers = (stickers: readonly Sticker[]): Sticker[] =>
  stickers.filter(({ code }) => Object.hasOwn(STICKER_LOOKS, code));

export const freshAt = (stickers: readonly Sticker[], moment: string | undefined): Sticker[] =>
  moment
    ? knownStickers(stickers).filter(({ earnedAt }) => !!earnedAt && Date.parse(earnedAt) === Date.parse(moment))
    : [];

const yearOf = (day: string, today: string): string =>
  day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${day.slice(0, 4)}`;

export const earnedDay = (earnedAt: string, today: string): string => {
  const day = localDay(new Date(earnedAt));
  return `${dayLabel(day)}${yearOf(day, today)}`;
};

export const earnedShortDay = (earnedAt: string, today: string): string => {
  const day = localDay(new Date(earnedAt));
  const [date] = dayLabel(day).split(' ');
  return `${date} ${SHORT_MONTHS[Number(day.slice(5, 7)) - 1]}${yearOf(day, today)}`;
};
