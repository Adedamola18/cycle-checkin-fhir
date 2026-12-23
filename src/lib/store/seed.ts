import { addDays, localToday } from "@/lib/dates";
import { DEMO_PARTICIPANT_ID } from "@/lib/demo";
import {
  SCHEMA_VERSION,
  type CheckInInput,
  type FlowLevel,
  type Symptom,
} from "@/lib/schema/check-in";
import type { CheckInStore } from "./postgres";

/**
 * Synthetic history for the demo participant.
 *
 * Generated, never copied from a person. The gaps are deliberate: days with
 * no check-in and questions left unanswered are what the demo is about.
 */

export { DEMO_PARTICIPANT_ID };

/** Days before today on which each of two periods starts. */
const PERIOD_STARTS = [40, 11];
const PERIOD_FLOW: FlowLevel[] = ["medium", "heavy", "medium", "light", "spotting"];

/** Days before today with no check-in at all. Day 12 makes the latest period start uncertain. */
const MISSED_DAYS = new Set([31, 30, 22, 12, 4]);

/** Small deterministic generator so the seed is the same on every run. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function demoHistory(now: Date = new Date()): CheckInInput[] {
  // The day where this process runs. With UTC, an evening west of Greenwich finds "today" already filled in.
  // shortcut: a hosted server usually runs in UTC, so set TZ there to the viewer's time zone.
  const today = localToday(now);
  const random = mulberry32(20261216);
  const pick = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const history: CheckInInput[] = [];

  for (let daysAgo = 42; daysAgo >= 1; daysAgo--) {
    // Draw every day so skipping one does not shift the values of the rest.
    const draws = { energy: pick(2, 5), sleepQuality: pick(2, 5), mood: pick(2, 5), sleep: pick(11, 17) / 2, skip: random() };
    if (MISSED_DAYS.has(daysAgo)) continue;

    const periodDay = PERIOD_STARTS.map((start) => start - daysAgo).find((d) => d >= 0 && d < PERIOD_FLOW.length);
    const daysToNextPeriod = Math.min(...PERIOD_STARTS.map((start) => daysAgo - start).filter((d) => d > 0), 99);

    const flow: FlowLevel = periodDay === undefined ? "none" : PERIOD_FLOW[periodDay];
    const symptoms: Symptom[] = [];
    let pain = 0;

    if (periodDay === 0 || periodDay === 1) {
      symptoms.push({ code: "cramps", severity: periodDay === 1 ? "severe" : "moderate" });
      symptoms.push({ code: "lower_back_pain", severity: "mild" });
      pain = periodDay === 1 ? 7 : 5;
    } else if (periodDay === 2) {
      symptoms.push({ code: "cramps", severity: "mild" }, { code: "fatigue", severity: "moderate" });
      pain = 3;
    } else if (daysToNextPeriod <= 3) {
      symptoms.push({ code: "bloating", severity: "mild" }, { code: "breast_pain", severity: daysToNextPeriod === 1 ? "moderate" : "mild" });
      pain = 1;
    } else if (daysAgo === 18) {
      symptoms.push({ code: "headache", severity: "moderate" });
      pain = 4;
    }

    const low = periodDay !== undefined && periodDay <= 1;
    history.push({
      schemaVersion: SCHEMA_VERSION,
      participantId: DEMO_PARTICIPANT_ID,
      date: addDays(today, -daysAgo),
      flow,
      symptoms,
      pain,
      energy: low ? Math.min(draws.energy, 2) : draws.energy,
      // Roughly one day in six, a question is left unanswered.
      sleepQuality: draws.skip < 0.17 ? null : draws.sleepQuality,
      mood: low ? Math.min(draws.mood, 3) : draws.mood,
      sleepHours: draws.skip > 0.9 ? null : draws.sleep,
    });
  }

  return history;
}

/** Seeds once: only when the demo participant has no check-ins yet. */
export async function seedDemoParticipant(store: CheckInStore, now: Date = new Date()): Promise<number> {
  const existing = await store.list(DEMO_PARTICIPANT_ID);
  if (existing.length > 0) return 0;
  const history = demoHistory(now);
  // Dated to the day itself, so an edit made on a phone before this server started still counts as newer.
  for (const checkIn of history) await store.upsert(checkIn, `${checkIn.date}T00:00:00Z`);
  return history.length;
}

/** Puts the demo participant back to freshly generated history that ends yesterday. */
export async function resetDemoParticipant(store: CheckInStore, now: Date = new Date()): Promise<number> {
  await store.clear(DEMO_PARTICIPANT_ID);
  return seedDemoParticipant(store, now);
}
