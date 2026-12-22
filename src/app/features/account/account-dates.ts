const DAY_MS = 86_400_000;
const RECENT_DAYS = 30;

const dayNumber = (date: Date): number => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;

export const frenchDay = (iso: string, now = new Date()): string => {
  const date = new Date(iso);
  const year = date.getFullYear() === now.getFullYear() ? undefined : 'numeric';

  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year }).format(date).replace(/^1 /, '1er ');
};

export const frenchSince = (iso: string, now = new Date()): string => {
  const days = Math.max(0, dayNumber(now) - dayNumber(new Date(iso)));

  if (days >= RECENT_DAYS) {
    return `le ${frenchDay(iso, now)}`;
  }
  return new Intl.RelativeTimeFormat('fr', { numeric: 'auto' }).format(-days, 'day');
};
