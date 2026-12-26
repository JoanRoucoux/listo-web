import type { Rows } from './removals';

export const neighbourRow = (host: HTMLElement, rows: Rows, key: string): string | undefined => {
  const keys = [...host.querySelectorAll(`[data-${rows}]`)].map((row) => row.getAttribute(`data-${rows}`)!);
  const at = keys.indexOf(key);
  return keys[at + 1] ?? keys[at - 1];
};

export const rowButton = (
  host: HTMLElement,
  rows: Rows,
  key: string | undefined,
  control: string,
): HTMLElement | null =>
  host.querySelector<HTMLElement>(`[data-${rows}="${key}"] button`) ??
  host.querySelector<HTMLElement>(`[data-control="${control}"]`);
