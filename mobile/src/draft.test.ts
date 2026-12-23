import { expect, it } from "vitest";
import { localToday } from "@/lib/dates";
import { parseCheckIn } from "@/lib/schema/check-in";
import { EMPTY, toRecord, toggleSymptom } from "./draft";

it("removing the last symptom means not answered, not no symptoms", () => {
  const one = toggleSymptom(null, "cramps");
  expect(one).toEqual([{ code: "cramps" }]);
  expect(toggleSymptom(one, "cramps")).toBeNull();
  expect(toggleSymptom([], "nausea")).toEqual([{ code: "nausea" }]);
});

it("a draft becomes a valid check-in, and a symptom without a severity is caught by field", () => {
  expect(parseCheckIn(toRecord({ ...EMPTY, pain: 0 }, localToday())).ok).toBe(true);
  const result = parseCheckIn(toRecord({ ...EMPTY, symptoms: [{ code: "cramps" }] }, localToday()));
  expect(result.ok ? [] : result.issues.map((issue) => issue.path)).toEqual(["symptoms.0.severity"]);
});
