import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import type { FlowLevel } from "@/lib/schema/check-in";
import { deriveCycles, type DayFlow } from "./cycles";

const START = "2026-11-01";

/** Build days from a compact list. `undefined` is a day with no check-in at all. */
function days(flows: (FlowLevel | null | undefined)[]): DayFlow[] {
  return flows.flatMap((flow, index) =>
    flow === undefined ? [] : [{ date: addDays(START, index), flow }],
  );
}

describe("deriveCycles", () => {
  it("returns nothing when there are no answers", () => {
    expect(deriveCycles([])).toEqual({ periodStarts: [], cycles: [] });
    expect(deriveCycles(days([null, null]))).toEqual({ periodStarts: [], cycles: [] });
  });

  it("marks a start as observed when the two days before are known to be clear", () => {
    const { periodStarts } = deriveCycles(days(["none", "none", "medium", "heavy", "light"]));
    expect(periodStarts).toEqual([{ date: addDays(START, 2), confidence: "observed" }]);
  });

  it("marks a start as uncertain when the day before has no check-in", () => {
    const { periodStarts } = deriveCycles(days(["none", undefined, "medium"]));
    expect(periodStarts).toEqual([{ date: addDays(START, 2), confidence: "uncertain" }]);
  });

  it("treats a skipped flow question as unknown, not as no bleeding", () => {
    const { periodStarts } = deriveCycles(days(["none", null, "medium"]));
    expect(periodStarts[0].confidence).toBe("uncertain");
  });

  it("marks the first start in the record as uncertain, since nothing is known before it", () => {
    const { periodStarts } = deriveCycles(days(["heavy", "medium"]));
    expect(periodStarts).toEqual([{ date: START, confidence: "uncertain" }]);
  });

  it("does not let spotting start a period", () => {
    const { periodStarts } = deriveCycles(days(["none", "none", "spotting", "spotting", "none"]));
    expect(periodStarts).toEqual([]);
  });

  it("does not split one period at a missed day", () => {
    const { periodStarts } = deriveCycles(days(["none", "none", "medium", undefined, "light", "none"]));
    expect(periodStarts).toHaveLength(1);
  });

  it("measures a cycle from one start to the next and counts missing days", () => {
    const flows: (FlowLevel | undefined)[] = Array.from({ length: 34 }, () => "none");
    flows[2] = "medium";
    flows[3] = "heavy";
    flows[10] = undefined; // a missed day inside the cycle
    flows[30] = "medium";
    flows[31] = "light";

    const { cycles } = deriveCycles(days(flows));
    expect(cycles[0]).toEqual({
      start: addDays(START, 2),
      end: addDays(START, 29),
      lengthDays: 28,
      confidence: "observed",
      daysRecorded: 27,
      daysMissing: 1,
    });
    expect(cycles[1]).toMatchObject({ start: addDays(START, 30), end: null, lengthDays: null });
  });

  it("marks a cycle length as uncertain when either end is", () => {
    const flows: (FlowLevel | undefined)[] = Array.from({ length: 34 }, () => "none");
    flows[2] = "medium";
    flows[29] = undefined; // the day before the second start
    flows[30] = "medium";

    const { cycles } = deriveCycles(days(flows));
    expect(cycles[0]).toMatchObject({ lengthDays: 28, confidence: "uncertain" });
  });

  it("extends the open cycle to the given day", () => {
    const { cycles } = deriveCycles(days(["none", "none", "medium"]), addDays(START, 9));
    expect(cycles[0]).toMatchObject({ daysRecorded: 1, daysMissing: 7 });
  });
});
