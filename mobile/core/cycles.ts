import { addDays, diffDays, eachDay } from "@/lib/dates";
import type { FlowLevel } from "@/lib/schema/check-in";

/**
 * Period starts and cycles from daily flow answers.
 *
 * The rule this file exists to enforce: a day with no answer is unknown. It is
 * never counted as a day without bleeding. Where an unknown day could change
 * the result, the result is marked "uncertain" instead of being guessed.
 */

export type DayStatus = "bleeding" | "not_bleeding" | "unknown";
export type Confidence = "observed" | "uncertain";

export interface DayFlow {
  date: string;
  flow: FlowLevel | null;
}

export interface PeriodStart {
  date: string;
  /** "uncertain" when a day just before has no answer, so the period may have begun earlier. */
  confidence: Confidence;
}

export interface Cycle {
  start: string;
  /** Last day of the cycle. null while the cycle is still open. */
  end: string | null;
  lengthDays: number | null;
  /** "observed" only when both the start and the next start are. */
  confidence: Confidence;
  daysRecorded: number;
  daysMissing: number;
}

export interface CycleSummary {
  periodStarts: PeriodStart[];
  cycles: Cycle[];
}

/** Spotting does not count as a bleeding day, so it cannot start a period. */
export function dayStatus(flow: FlowLevel | null | undefined): DayStatus {
  if (flow === null || flow === undefined) return "unknown";
  return flow === "none" || flow === "spotting" ? "not_bleeding" : "bleeding";
}

/**
 * @param days    Flow answers, any order. Days that are absent are unknown.
 * @param through Last day to consider, usually today. Defaults to the latest answer.
 */
export function deriveCycles(days: DayFlow[], through?: string): CycleSummary {
  const status = new Map<string, DayStatus>();
  for (const day of days) status.set(day.date, dayStatus(day.flow));

  const known = [...status.entries()].filter(([, s]) => s !== "unknown").map(([date]) => date).sort();
  if (known.length === 0) return { periodStarts: [], cycles: [] };

  const first = known[0];
  const last = through && through > known[known.length - 1] ? through : known[known.length - 1];
  const at = (date: string): DayStatus => status.get(date) ?? "unknown";

  const periodStarts: PeriodStart[] = [];
  for (const date of eachDay(first, last)) {
    if (at(date) !== "bleeding") continue;
    const before = [at(addDays(date, -1)), at(addDays(date, -2))];
    if (before.includes("bleeding")) continue; // same period, still going
    periodStarts.push({
      date,
      confidence: before.every((s) => s === "not_bleeding") ? "observed" : "uncertain",
    });
  }

  const cycles = periodStarts.map((start, index): Cycle => {
    const next = periodStarts[index + 1];
    const end = next ? addDays(next.date, -1) : null;
    const span = eachDay(start.date, end ?? last);
    const daysRecorded = span.filter((date) => at(date) !== "unknown").length;
    return {
      start: start.date,
      end,
      lengthDays: next ? diffDays(start.date, next.date) : null,
      confidence:
        start.confidence === "observed" && (!next || next.confidence === "observed")
          ? "observed"
          : "uncertain",
      daysRecorded,
      daysMissing: span.length - daysRecorded,
    };
  });

  return { periodStarts, cycles };
}
