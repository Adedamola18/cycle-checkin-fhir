import type { Observation } from "fhir/r4";
import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION, type CheckIn } from "@/lib/schema/check-in";
import { SYSTEM, localCodeSystem } from "./terminology";
import { summarize, toFhirBundle, toObservations } from "./to-fhir";

const full: CheckIn = {
  id: "3b94d401-0b8b-4059-92f2-4d73fab872e0",
  recordedAt: "2026-12-16T06:33:28.741Z",
  schemaVersion: SCHEMA_VERSION,
  participantId: "p_test01",
  date: "2026-12-16",
  flow: "none",
  symptoms: [
    { code: "cramps", severity: "moderate" },
    { code: "lower_back_pain", severity: "mild" },
  ],
  pain: 0,
  energy: 2,
  sleepQuality: 4,
  mood: 3,
  sleepHours: 6.5,
};

const skipped: CheckIn = {
  ...full,
  id: "9d0e7c8e-5d3a-4c53-9a54-0a8a1d0a7b11",
  flow: null,
  symptoms: null,
  pain: null,
  energy: null,
  sleepQuality: null,
  mood: null,
  sleepHours: 8,
};

const byKey = (observations: Observation[], key: string) =>
  observations.find((o) => o.identifier?.[0].value?.endsWith(`/${key}`))!;

const hasValue = (o: Observation) => Object.keys(o).some((k) => k.startsWith("value"));

describe("toObservations", () => {
  const observations = toObservations(full);

  it("emits one Observation per question plus one per reported symptom", () => {
    // flow, symptom review, pain, energy, sleep quality, mood, hours slept = 7
    expect(observations).toHaveLength(7 + full.symptoms!.length);
  });

  it("gives every Observation the same envelope", () => {
    for (const o of observations) {
      expect(o.status).toBe("final");
      expect(o.category?.[0].coding?.[0].code).toBe("survey");
      expect(o.effectiveDateTime).toBe("2026-12-16");
      expect(o.issued).toBe(full.recordedAt);
      expect(o.subject).toEqual({
        type: "Patient",
        identifier: { system: SYSTEM.participant, value: "p_test01" },
      });
      expect(o.performer).toEqual([o.subject]);
    }
  });

  it("uses ids FHIR accepts, each one unique", () => {
    const ids = observations.map((o) => o.id!);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9\-.]{1,64}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("exports 'no bleeding' as a value, not as a missing one", () => {
    const flow = byKey(observations, "flow");
    expect(flow.valueCodeableConcept?.coding?.[0].code).toBe("flow-none");
    expect(flow.dataAbsentReason).toBeUndefined();
  });

  it("exports pain 0 as a value, not as a missing one", () => {
    expect(byKey(observations, "pain").valueQuantity).toEqual({
      value: 0, unit: "score", system: SYSTEM.ucum, code: "{score}",
    });
  });

  it("codes pain and sleep with LOINC and symptoms with SNOMED CT", () => {
    expect(byKey(observations, "pain").code.coding?.[0]).toMatchObject({ system: SYSTEM.loinc, code: "72514-3" });
    expect(byKey(observations, "sleep-hours").code.coding?.[0]).toMatchObject({ system: SYSTEM.loinc, code: "93832-4" });
    expect(byKey(observations, "sleep-hours").valueQuantity).toMatchObject({ value: 6.5, code: "h" });
    const cramps = byKey(observations, "symptom-cramps");
    expect(cramps.code.coding?.[0]).toMatchObject({ system: SYSTEM.snomed, code: "431416001" });
    expect(cramps.valueCodeableConcept?.coding?.[0]).toMatchObject({ system: SYSTEM.snomed, code: "6736007" });
  });

  it("links the symptom question to each symptom it found", () => {
    const review = byKey(observations, "symptom-review");
    expect(review.valueBoolean).toBe(true);
    const ids = new Set(observations.map((o) => `Observation/${o.id}`));
    expect(review.hasMember).toHaveLength(2);
    for (const member of review.hasMember!) expect(ids.has(member.reference!)).toBe(true);
  });

  it("exports 'no symptoms' as false with no members", () => {
    const review = byKey(toObservations({ ...full, symptoms: [] }), "symptom-review");
    expect(review.valueBoolean).toBe(false);
    expect(review.hasMember).toBeUndefined();
  });
});

describe("unanswered questions", () => {
  const observations = toObservations(skipped);

  it("keeps every unanswered question as an Observation with a reason", () => {
    for (const key of ["flow", "symptom-review", "pain", "energy", "sleep-quality", "mood"]) {
      const o = byKey(observations, key);
      expect(o.dataAbsentReason?.coding?.[0]).toMatchObject({
        system: SYSTEM.dataAbsentReason,
        code: "asked-declined",
      });
    }
    expect(summarize(observations)).toMatchObject({ total: 7, absent: 6 });
  });

  it("never sets a value and a reason for its absence on the same Observation (FHIR obs-6)", () => {
    for (const o of [...observations, ...toObservations(full)]) {
      expect(hasValue(o) && o.dataAbsentReason !== undefined).toBe(false);
      expect(hasValue(o) || o.dataAbsentReason !== undefined).toBe(true);
    }
  });
});

describe("toFhirBundle", () => {
  const bundle = toFhirBundle([full, skipped], "2026-12-16T07:00:00.000Z");

  it("is a collection of Observations and nothing else", () => {
    expect(bundle.type).toBe("collection");
    expect(bundle.entry!.every((e) => e.resource?.resourceType === "Observation")).toBe(true);
  });

  it("gives every entry a unique fullUrl ending in its id", () => {
    const urls = bundle.entry!.map((e) => e.fullUrl!);
    expect(new Set(urls).size).toBe(urls.length);
    for (const e of bundle.entry!) expect(e.fullUrl!.endsWith(`/Observation/${e.resource!.id}`)).toBe(true);
  });

  it("omits issued for a draft that has not been saved", () => {
    const draft = { ...full, id: "draft", recordedAt: undefined };
    expect(toObservations(draft).every((o) => o.issued === undefined)).toBe(true);
  });
});

describe("localCodeSystem", () => {
  it("defines every local code the export can produce", () => {
    const defined = new Set(localCodeSystem().concept!.map((c) => c.code));
    const everyFlow = (["none", "spotting", "light", "medium", "heavy"] as const).map((flow) => ({ ...full, flow }));
    const used = new Set<string>();
    for (const o of [...everyFlow, skipped].flatMap(toObservations)) {
      for (const coding of [...(o.code.coding ?? []), ...(o.valueCodeableConcept?.coding ?? [])]) {
        if (coding.system === SYSTEM.local) used.add(coding.code!);
      }
    }
    expect([...used].filter((code) => !defined.has(code))).toEqual([]);
    expect(localCodeSystem().count).toBe(defined.size);
  });
});
