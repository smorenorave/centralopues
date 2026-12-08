import { z } from "zod";
import { appointmentPriceSchema } from "./calendar-services";

export const appointmentStates = { SCHEDULED: "Programada", IN_PROGRESS: "En curso", PAUSED: "Pausada", COMPLETED: "Finalizada", CANCELLED: "Cancelada", NO_SHOW: "No asistió", ARCHIVED: "Archivada" } as const;
export type AppointmentState = keyof typeof appointmentStates;
export const reservedStates = ["SCHEDULED", "IN_PROGRESS", "PAUSED"];
export const transitions: Record<string, string[]> = {
  SCHEDULED: ["IN_PROGRESS", "CANCELLED", "NO_SHOW"], IN_PROGRESS: ["PAUSED", "COMPLETED"],
  PAUSED: ["IN_PROGRESS", "COMPLETED"], COMPLETED: [], CANCELLED: [], NO_SHOW: [],
};
export const appointmentSchema = z.object({
  customerId: z.string().min(1), localStart: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  space: z.number().int().min(1).max(100).nullable().default(null),
  notes: z.string().trim().max(2000).default(""), requestKey: z.string().min(8).max(100),
  items: z.array(z.object({ productId: z.string().min(1), detail:z.string().trim().min(1).max(120).optional(), price: appointmentPriceSchema.optional(), bondLineId: z.string().min(1).nullable().default(null), durationMinutes: z.number().int().min(5).max(720) })).min(1).max(20),
});
export const hoursSchema = z.array(z.object({ day: z.number().int().min(0).max(6), start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).refine(v => v.end > v.start, "La hora final debe ser posterior a la inicial")).max(28);
export function localTime(value: Date | string, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const p = (key: string) => parts.find(x => x.type === key)!.value;
  return `${p("year")}-${p("month")}-${p("day")}T${p("hour")}:${p("minute")}`;
}
// Enumerate possible UTC offsets. Reject nonexistent and ambiguous wall times at DST changes.
export function localToUtc(value: string, timezone: string) {
  const target = new Date(`${value}:00Z`);
  if (!Number.isFinite(target.getTime()) || target.toISOString().slice(0, 16) !== value) throw new Error("Fecha u hora inválida.");
  const offsets = new Set<number>();
  for (const h of [-36, -12, 0, 12, 36]) {
    const instant = new Date(target.getTime() + h * 3600000);
    offsets.add(new Date(`${localTime(instant, timezone)}:00Z`).getTime() - instant.getTime());
  }
  const matches = [...offsets].map(offset => new Date(target.getTime() - offset)).filter(d => localTime(d, timezone) === value);
  if (matches.length !== 1) throw new Error("Esta hora no existe o es ambigua por el cambio de horario. Elige otra hora.");
  return matches[0];
}
export function withinHours(start: Date, end: Date, timezone: string, hours: z.infer<typeof hoursSchema>) {
  const a = localTime(start, timezone), b = localTime(end, timezone);
  const day = new Date(`${a.slice(0, 10)}T12:00:00Z`).getUTCDay();
  return a.slice(0, 10) === b.slice(0, 10) && hours.some(h => h.day === day && a.slice(11) >= h.start && b.slice(11) <= h.end);
}
export function effectiveSeconds(seconds: number, activeSince: Date | string | null, now = new Date()) {
  return seconds + (activeSince ? Math.max(0, Math.floor((now.getTime() - new Date(activeSince).getTime()) / 1000)) : 0);
}
