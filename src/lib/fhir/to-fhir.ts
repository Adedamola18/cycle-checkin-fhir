import type { Bundle, CodeableConcept, Coding, Observation, OperationOutcome, Reference } from "fhir/r4";
import type { CheckInInput } from "@/lib/schema/check-in";
import { SCALE_QUESTIONS } from "@/lib/schema/labels";
import {
  ASKED_DECLINED,
  FHIR_BASE,
  FLOW_ANSWER,
  QUESTION,
  SEVERITY_QUALIFIER,
  SURVEY_CATEGORY,
  SYMPTOM_FINDING,
  SYSTEM,
} from "./terminology";

/**
 * Check-in to FHIR R4.
 *
 * Pure functions, no I/O, so the same code runs in the API route and in the
 * browser preview. Output is typed with `fhir/r4`, which catches structural
 * mistakes at compile time. It does not replace running the HL7 validator.
 */

/** A saved check-in, or a draft that has no server id or timestamp yet. */
export type Exportable = CheckInInput & { id: string; recordedAt?: string };

const concept = (codings: readonly Coding[], text?: string): CodeableConcept => ({
  coding: [...codings],
  ...(text ? { text } : {}),
});

/** FHIR ids allow letters, digits, "-" and ".", up to 64 characters. */
function observationId(checkInId: string, key: string): string {
  return `${checkInId}-${key}`.replace(/[^A-Za-z0-9.-]/g, "-").slice(0, 64);
}

function base(checkIn: Exportable, key: string, codings: readonly Coding[], text: string): Observation {
  // A logical reference. The export never creates a Patient resource.
  const participant: Reference = {
    type: "Patient",
    identifier: { system: SYSTEM.participant, value: checkIn.participantId },
  };
  return {
    resourceType: "Observation",
    id: observationId(checkIn.id, key),
    identifier: [{ system: SYSTEM.checkIn, value: `${checkIn.id}/${key}` }],
    status: "final",
    category: [concept([SURVEY_CATEGORY])],
    code: concept(codings, text),
    subject: participant,
    // Self-reported: the participant is also who made the observation.
    performer: [participant],
    effectiveDateTime: checkIn.date,
    ...(checkIn.recordedAt ? { issued: checkIn.recordedAt } : {}),
  };
}

/** A question that was shown and not answered keeps its place in the record. */
function absent(observation: Observation): Observation {
  return { ...observation, dataAbsentReason: concept([ASKED_DECLINED]) };
}

export function toObservations(checkIn: Exportable): Observation[] {
  const out: Observation[] = [];

  // Bleeding. "none" is an answer and gets a value; null is not and does not.
  const flow = base(checkIn, "flow", QUESTION.flow, "Bleeding today");
  out.push(
    checkIn.flow === null
      ? absent(flow)
      : { ...flow, valueCodeableConcept: concept([FLOW_ANSWER[checkIn.flow]]) },
  );

  // Symptoms. One Observation for the question, one per reported symptom.
  const review = base(checkIn, "symptom-review", QUESTION.symptomReview, "Symptoms today");
  if (checkIn.symptoms === null) {
    out.push(absent(review));
  } else {
    const members = checkIn.symptoms.map((symptom) => ({
      ...base(
        checkIn,
        `symptom-${symptom.code}`,
        [SYMPTOM_FINDING[symptom.code]],
        SYMPTOM_FINDING[symptom.code].display,
      ),
      valueCodeableConcept: concept([SEVERITY_QUALIFIER[symptom.severity]]),
    }));
    out.push({
      ...review,
      valueBoolean: members.length > 0,
      ...(members.length > 0
        ? { hasMember: members.map((member) => ({ reference: `Observation/${member.id}` })) }
        : {}),
    });
    out.push(...members);
  }

  // Pain, 0 to 10.
  const pain = base(checkIn, "pain", QUESTION.pain, "Pain, 0 to 10");
  out.push(
    checkIn.pain === null
      ? absent(pain)
      : {
          ...pain,
          valueQuantity: { value: checkIn.pain, unit: "score", system: SYSTEM.ucum, code: "{score}" },
        },
  );

  // Five-point scales. Local codes, integer values.
  for (const scale of SCALE_QUESTIONS) {
    const value = checkIn[scale.key];
    const codings = QUESTION[scale.key];
    const observation = base(checkIn, codings[0].code, codings, `${scale.label}, 1 to 5`);
    out.push(value === null ? absent(observation) : { ...observation, valueInteger: value });
  }

  // Hours slept.
  const sleep = base(checkIn, "sleep-hours", QUESTION.sleepHours, "Hours slept");
  out.push(
    checkIn.sleepHours === null
      ? absent(sleep)
      : {
          ...sleep,
          valueQuantity: { value: checkIn.sleepHours, unit: "h", system: SYSTEM.ucum, code: "h" },
        },
  );

  return out;
}

/** A `collection` Bundle: a set of resources to read, not a transaction to run. */
export function toFhirBundle(checkIns: Exportable[], timestamp?: string): Bundle {
  return {
    resourceType: "Bundle",
    type: "collection",
    ...(timestamp ? { timestamp } : {}),
    entry: checkIns.flatMap(toObservations).map((resource) => ({
      fullUrl: `${FHIR_BASE}/Observation/${resource.id}`,
      resource,
    })),
  };
}

/** How FHIR endpoints report errors. */
export function operationOutcome(diagnostics: string[]): OperationOutcome {
  return {
    resourceType: "OperationOutcome",
    issue: diagnostics.map((text) => ({ severity: "error", code: "invalid", diagnostics: text })),
  };
}

/** Small summary for the interface: how many Observations, how many kept as "not answered". */
export function summarize(observations: Observation[]) {
  return {
    total: observations.length,
    absent: observations.filter((o) => o.dataAbsentReason).length,
    localCoded: observations.filter((o) => o.code.coding?.every((c) => c.system === SYSTEM.local)).length,
  };
}
