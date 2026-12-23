import { deriveCycles } from "@/lib/cycles";
import { addDays, eachDay } from "@/lib/dates";
import type { CheckInInput } from "@/lib/schema/check-in";

/** Four calendar weeks, Monday first, ending with the week that holds `today`. Later days are included. */
export function calendarDays(today: string): string[] {
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const first = addDays(today, -weekday - 21);
  return eachDay(first, addDays(first, 27));
}

/** The latest period start and, when it is uncertain, the unanswered days just before it, latest first. */
export function latestStart(checkIns: CheckInInput[], today: string): { date: string; unknown: string[] } | null {
  const start = deriveCycles(checkIns, today).periodStarts.at(-1);
  if (!start) return null;
  const flow = new Map(checkIns.map((checkIn) => [checkIn.date, checkIn.flow]));
  const before = [addDays(start.date, -1), addDays(start.date, -2)];
  return { date: start.date, unknown: before.filter((day) => (flow.get(day) ?? null) === null) };
}
