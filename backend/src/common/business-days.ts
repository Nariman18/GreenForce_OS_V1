const HOUR_MS = 60 * 60 * 1000;

const isWeekend = (date: Date) => date.getUTCDay() === 0 || date.getUTCDay() === 6;

/** Adds business days (Mon–Fri, UTC) keeping the time of day; a start on a weekend counts from the next Monday. */
export function addBusinessDays(start: Date, days: number): Date {
  const result = new Date(start);
  let added = 0;
  while (added < days) {
    result.setUTCDate(result.getUTCDate() + 1);
    if (!isWeekend(result)) added += 1;
  }
  return result;
}

/** Whole hours from `now` until `due` (negative when overdue). */
export const hoursUntil = (due: Date, now: Date = new Date()): number =>
  Math.floor((due.getTime() - now.getTime()) / HOUR_MS);
