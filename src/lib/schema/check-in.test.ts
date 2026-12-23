import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { SCHEMA_VERSION, checkInJsonSchema, parseCheckIn, type CheckInInput } from "./check-in";

const NOW = new Date("2026-12-16T15:00:00Z");

const valid: CheckInInput = {
  schemaVersion: SCHEMA_VERSION,
  participantId: "p_test01",
  date: "2026-12-16",
  flow: "light",
  symptoms: [{ code: "cramps", severity: "moderate" }],
  pain: 4,
  energy: 2,
  sleepQuality: null,
  mood: 3,
  sleepHours: 6.5,
};

const issuesFor = (data: unknown) => {
  const result = parseCheckIn(data, NOW);
  return result.ok ? [] : result.issues;
};

describe("parseCheckIn", () => {
  it("accepts a complete check-in", () => {
    expect(parseCheckIn(valid, NOW)).toEqual({ ok: true, value: valid });
  });

  it("accepts null as 'shown, not answered'", () => {
    expect(parseCheckIn({ ...valid, flow: null, symptoms: null }, NOW).ok).toBe(true);
  });

  it("treats an empty symptom list as an answer", () => {
    const allSkippedButSymptoms = {
      ...valid, flow: null, symptoms: [], pain: null, energy: null, sleepQuality: null, mood: null, sleepHours: null,
    };
    expect(parseCheckIn(allSkippedButSymptoms, NOW).ok).toBe(true);
  });

  it("rejects an omitted key, so a client cannot silently drop a question", () => {
    const withoutMood: Record<string, unknown> = { ...valid };
    delete withoutMood.mood;
    expect(issuesFor(withoutMood).map((i) => i.pointer)).toEqual(["/mood"]);
  });

  it("rejects a check-in where nothing was answered", () => {
    const empty = { ...valid, flow: null, symptoms: null, pain: null, energy: null, mood: null, sleepHours: null };
    expect(issuesFor(empty)).toEqual([
      { path: "", pointer: "", message: "Answer at least one question to save a check-in." },
    ]);
  });

  it("rejects unknown keys", () => {
    expect(issuesFor({ ...valid, notes: "free text is not part of the contract" })).toHaveLength(1);
  });

  it("points at the symptom that is missing a severity", () => {
    expect(issuesFor({ ...valid, symptoms: [{ code: "headache" }] })).toEqual([
      { path: "symptoms.0.severity", pointer: "/symptoms/0/severity", message: "Choose how strong it was." },
    ]);
  });

  it("rejects the same symptom twice", () => {
    const twice = [{ code: "cramps", severity: "mild" }, { code: "cramps", severity: "severe" }];
    expect(issuesFor({ ...valid, symptoms: twice }).map((i) => i.pointer)).toEqual(["/symptoms/1/code"]);
  });

  it.each([
    ["pain", 11],
    ["pain", 3.5],
    ["pain", -1],
    ["energy", 0],
    ["mood", 6],
    ["sleepHours", 7.25],
    ["sleepHours", 25],
    ["flow", "very heavy"],
  ])("rejects %s = %j", (field, value) => {
    expect(issuesFor({ ...valid, [field]: value }).map((i) => i.path)).toEqual([field]);
  });

  it.each([["0 is a real answer", { pain: 0 }], ["half hours", { sleepHours: 7.5 }], ["no bleeding", { flow: "none" }]])(
    "accepts %s",
    (_label, patch) => {
      expect(parseCheckIn({ ...valid, ...patch }, NOW).ok).toBe(true);
    },
  );

  it("rejects a day that does not exist", () => {
    expect(issuesFor({ ...valid, date: "2026-02-30" }).map((i) => i.path)).toEqual(["date"]);
  });

  it("allows tomorrow in UTC, because the participant may be ahead of the server", () => {
    expect(parseCheckIn({ ...valid, date: "2026-12-17" }, NOW).ok).toBe(true);
    expect(issuesFor({ ...valid, date: "2026-12-18" })[0].message).toBe("Pick today or an earlier day.");
  });

  it("limits how far back a check-in can be dated", () => {
    expect(parseCheckIn({ ...valid, date: addDays("2026-12-16", -400) }, NOW).ok).toBe(true);
    expect(issuesFor({ ...valid, date: addDays("2026-12-16", -401) }).map((i) => i.path)).toEqual(["date"]);
  });

  it("rejects a participant ID that could be a name or an email", () => {
    for (const participantId of ["Ada Lovelace", "ada@example.org", "p_", "P_TEST01"]) {
      expect(issuesFor({ ...valid, participantId }).map((i) => i.path)).toEqual(["participantId"]);
    }
  });
});

describe("checkInJsonSchema", () => {
  const schema = checkInJsonSchema() as {
    required: string[];
    additionalProperties: boolean;
    properties: Record<string, unknown>;
  };

  it("requires every key and forbids extras", () => {
    expect(schema.required.sort()).toEqual(Object.keys(valid).sort());
    expect(schema.additionalProperties).toBe(false);
  });

  it("describes flow as an enum or null", () => {
    expect(JSON.stringify(schema.properties.flow)).toContain("spotting");
    expect(JSON.stringify(schema.properties.flow)).toContain("null");
  });
});
