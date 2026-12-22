const DELAYS = [1_000, 2_000, 5_000, 10_000, 30_000];

export const delayOf = (attempt: number): number => DELAYS[Math.min(attempt, DELAYS.length) - 1]!;
