import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION, type CheckInInput, type FlowLevel } from "@/lib/schema/check-in";
import { calendarDays, latestStart } from "./history";

const day = (date: string, flow: FlowLevel | null): CheckInInput => ({
  schemaVersion: SCHEMA_VERSION,
  participantId: "p_test01",
  date,
  flow,
  symptoms: null,
  pain: 1,
  energy: null,
  sleepQuality: null,
  mood: null,
  sleepHours: null,
});

describe("calendarDays", () => {
  it.each([
    ["2026-12-23", "2026-11-30", "2026-12-27"], // Wednesday
    ["2026-12-21", "2026-11-30", "2026-12-27"], // Monday
    ["2026-12-27", "2026-11-30", "2026-12-27"], // Sunday
  ])("for %s runs from %s to %s", (today, first, last) => {
    const days = calendarDays(today);
    expect([days.length, days[0], days[27]]).toEqual([28, first, last]);
  });
});

describe("latestStart", () => {
  const period = [day("2026-12-10", "none"), day("2026-12-12", "medium"), day("2026-12-13", "heavy")];

  it("names the missing day that makes the start uncertain, and is certain once it is filled in", () => {
    expect(latestStart(period, "2026-12-23")).toEqual({ date: "2026-12-12", unknown: ["2026-12-11"] });
    expect(latestStart([...period, day("2026-12-11", "none")], "2026-12-23")).toEqual({ date: "2026-12-12", unknown: [] });
  });

  it("a check-in with bleeding left out does not remove the doubt", () => {
    expect(latestStart([...period, day("2026-12-11", null)], "2026-12-23")?.unknown).toEqual(["2026-12-11"]);
  });

  it("moves the start when the filled-in day had bleeding", () => {
    expect(latestStart([...period, day("2026-12-11", "light")], "2026-12-23")).toEqual({ date: "2026-12-11", unknown: ["2026-12-09"] });
  });

  it("has nothing to say without bleeding", () => {
    expect(latestStart([day("2026-12-10", "none")], "2026-12-23")).toBeNull();
  });
});
