function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

function timeZoneOffset(date: Date, timeZone: string) {
  const part = zonedParts(date, timeZone);
  const asUtc = Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
  return asUtc - date.getTime();
}

export function zonedDateToUtc(year: number, month: number, day: number, timeZone: string) {
  const guess = new Date(Date.UTC(year, month - 1, day));
  return new Date(guess.getTime() - timeZoneOffset(guess, timeZone));
}

export function businessRanges(now: Date, timeZone: string) {
  const current = zonedParts(now, timeZone);
  const day = zonedDateToUtc(current.year, current.month, current.day, timeZone);
  const month = zonedDateToUtc(current.year, current.month, 1, timeZone);
  const year = zonedDateToUtc(current.year, 1, 1, timeZone);
  const dayOfWeek = new Date(Date.UTC(current.year, current.month - 1, current.day)).getUTCDay();
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  const weekDate = new Date(Date.UTC(current.year, current.month - 1, current.day - daysSinceMonday));
  const weekParts = { year: weekDate.getUTCFullYear(), month: weekDate.getUTCMonth() + 1, day: weekDate.getUTCDate() };
  const week = zonedDateToUtc(weekParts.year, weekParts.month, weekParts.day, timeZone);
  return { day, week, month, year, current };
}

export function monthKey(date: Date, timeZone: string) {
  const part = zonedParts(date, timeZone);
  return `${part.year}-${String(part.month).padStart(2, "0")}`;
}
