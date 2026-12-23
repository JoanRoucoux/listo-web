import { dayLabel, localDay, weekdayName } from '@core/menu/week';

export const timeLabel = (minutes: number): string => {
  if (minutes < 60) {
    return `${minutes}\u00a0min`;
  }
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)}\u00a0h${rest ? `\u00a0${String(rest).padStart(2, '0')}` : ''}`;
};

export const pastDay = (finishedAt: string, today: string): string => {
  const day = localDay(new Date(finishedAt));
  const name = weekdayName(day);
  const year = day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${day.slice(0, 4)}`;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${dayLabel(day)}${year}`;
};
