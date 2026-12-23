import type { CodeSystem, Coding } from "fhir/r4";
import {
  FLOW_LEVELS,
  SCHEMA_VERSION,
  type FlowLevel,
  type Severity,
  type SymptomCode,
} from "@/lib/schema/check-in";
import { FLOW_LABELS, SCALE_QUESTIONS } from "@/lib/schema/labels";

/**
 * Every code the export uses, in one place.
 *
 * The mapper, the /mapping page and the published CodeSystem all read from
 * this file, so the documentation cannot drift from what is exported.
 *
 * Each published code carries the page it was checked against. The SNOMED CT
 * and LOINC codes were also looked up on tx.fhir.org on 23 Dec 2026. That shows
 * they exist and are active, not that each is the best clinical match, so have
 * a terminology specialist review them before using them for anything real.
 */

/** Names this project's codes and identifiers. They are names, not web pages: FHIR does not need them to open. */
export const BASE_URL = "https://github.com/Adedamola18/cycle-checkin-fhir";

export const SYSTEM = {
  loinc: "http://loinc.org",
  snomed: "http://snomed.info/sct",
  ucum: "http://unitsofmeasure.org",
  observationCategory: "http://terminology.hl7.org/CodeSystem/observation-category",
  dataAbsentReason: "http://terminology.hl7.org/CodeSystem/data-absent-reason",
  /** HL7 Personal Health Record guide, patient-generated data codes. Ballot status. */
  phrPghd: "http://hl7.org/fhir/uv/phr/CodeSystem/observation-pghd-codes",
  /** This demo's own codes, published at /api/export/code-system. */
  local: `${BASE_URL}/fhir/CodeSystem/cycle-checkin`,
  participant: `${BASE_URL}/sid/participant`,
  checkIn: `${BASE_URL}/sid/check-in`,
} as const;

export const FHIR_BASE = `${BASE_URL}/fhir`;

/** A FHIR Coding with the three parts this demo always fills in. */
export type Code = Required<Pick<Coding, "system" | "code" | "display">>;

const sct = (code: string, display: string): Code => ({ system: SYSTEM.snomed, code, display });
const loinc = (code: string, display: string): Code => ({ system: SYSTEM.loinc, code, display });
const local = (code: string, display: string): Code => ({ system: SYSTEM.local, code, display });

export const SURVEY_CATEGORY: Code = {
  system: SYSTEM.observationCategory,
  code: "survey",
  display: "Survey",
};

/** Used for every question that was shown and left unanswered. */
export const ASKED_DECLINED: Code = {
  system: SYSTEM.dataAbsentReason,
  code: "asked-declined",
  display: "Asked But Declined",
};

// --- Questions (Observation.code) -------------------------------------------

export const QUESTION = {
  flow: [
    sct("364308001", "Quantity of menstrual blood loss"),
    { system: SYSTEM.phrPghd, code: "menstrualFlow", display: "Menstrual flow" },
  ],
  symptomReview: [local("symptom-review", "Daily symptom review")],
  pain: [loinc("72514-3", "Pain severity - 0-10 verbal numeric rating [Score] - Reported")],
  sleepHours: [loinc("93832-4", "Sleep duration")],
  energy: [local("energy", "Self-rated energy, 1 to 5")],
  sleepQuality: [local("sleep-quality", "Self-rated sleep quality, 1 to 5")],
  mood: [local("mood", "Self-rated mood, 1 to 5")],
} satisfies Record<string, readonly Code[]>;

// --- Answers ----------------------------------------------------------------

export const FLOW_ANSWER: Record<FlowLevel, Code> = {
  none: local("flow-none", "No bleeding"),
  spotting: local("flow-spotting", "Spotting"),
  light: local("flow-light", "Light flow"),
  medium: local("flow-medium", "Medium flow"),
  heavy: local("flow-heavy", "Heavy flow"),
};

export const SYMPTOM_FINDING: Record<SymptomCode, Code> = {
  cramps: sct("431416001", "Menstrual cramp"),
  pelvic_pain: sct("30473006", "Pain in pelvis"),
  lower_back_pain: sct("279039007", "Low back pain"),
  headache: sct("25064002", "Headache"),
  bloating: sct("116289008", "Abdominal bloating"),
  breast_pain: sct("53430007", "Pain of breast"),
  fatigue: sct("84229001", "Fatigue"),
  nausea: sct("422587007", "Nausea"),
};

export const SEVERITY_QUALIFIER: Record<Severity, Code> = {
  mild: sct("255604002", "Mild"),
  moderate: sct("6736007", "Moderate severity"),
  severe: sct("24484000", "Severe"),
};

// --- The mapping table, as data ---------------------------------------------

export type Standing = "standard" | "partial" | "local";

export interface FieldMapping {
  field: string;
  question: string;
  codes: readonly Code[];
  value: string;
  standing: Standing;
  note: string;
  sources: { label: string; url: string }[];
}

const PHR_SYMPTOMS = {
  label: "HL7 Personal Health Record guide, symptom codes",
  url: "https://build.fhir.org/ig/HL7/personal-health-record-format-ig/en/ValueSet-observation-symptom-snomedct-codes.html",
};

export const FIELD_MAPPINGS: FieldMapping[] = [
  {
    field: "flow",
    question: "Bleeding today",
    codes: QUESTION.flow,
    value: "One of five local codes: flow-none, flow-spotting, flow-light, flow-medium, flow-heavy",
    standing: "partial",
    note: "The question has a SNOMED CT observable, and HL7's draft Personal Health Record guide mints its own code for it. No shared answer list for daily flow was found in the sources checked, so the answers are local codes. The SNOMED CT code was looked up on tx.fhir.org and is active. The HL7 code is in the draft build only, not in a published package.",
    sources: [
      {
        label: "HL7 Personal Health Record guide, reproductive health codes",
        url: "https://build.fhir.org/ig/HL7/personal-health-record-format-ig/en/ValueSet-observation-reproductive-health-codes.html",
      },
    ],
  },
  {
    field: "symptoms",
    question: "Symptoms today (the question itself)",
    codes: QUESTION.symptomReview,
    value: "true or false, with hasMember links to each symptom",
    standing: "local",
    note: "Without this Observation, a day with no symptoms and a day where the question was skipped export identically: as nothing. It exists to keep that difference.",
    sources: [],
  },
  {
    field: "symptoms[n]",
    question: "Each reported symptom",
    codes: Object.values(SYMPTOM_FINDING),
    value: "SNOMED CT severity: 255604002 Mild, 6736007 Moderate severity, 24484000 Severe",
    standing: "standard",
    note: "Findings and severity qualifiers are both SNOMED CT. Severity uses the three codes in FHIR's own condition-severity value set.",
    sources: [
      PHR_SYMPTOMS,
      { label: "NCBI MedGen, dysmenorrhea concept (menstrual cramp)", url: "https://www.ncbi.nlm.nih.gov/medgen/4429" },
      { label: "FHIR R4 condition-severity value set", url: "https://hl7.org/fhir/R4/valueset-condition-severity.html" },
    ],
  },
  {
    field: "pain",
    question: "Pain, 0 to 10",
    codes: QUESTION.pain,
    value: "Quantity with UCUM unit {score}",
    standing: "standard",
    note: "The same question and scale the LOINC term describes: 0 is no pain, 10 is the worst imaginable.",
    sources: [{ label: "LOINC 72514-3", url: "https://loinc.org/72514-3" }],
  },
  {
    field: "sleepHours",
    question: "Hours slept",
    codes: QUESTION.sleepHours,
    value: "Quantity with UCUM unit h",
    standing: "standard",
    note: "Self-reported here. The same LOINC term is used for device-measured sleep, so a consumer cannot tell the two apart from the code alone.",
    sources: [{ label: "LOINC 93832-4", url: "https://loinc.org/93832-4" }],
  },
  ...SCALE_QUESTIONS.map(
    (scale): FieldMapping => ({
      field: scale.key,
      question: `${scale.label}, 1 to 5`,
      codes: QUESTION[scale.key],
      value: `Integer 1 (${scale.low.toLowerCase()}) to 5 (${scale.high.toLowerCase()})`,
      standing: "local",
      note: "Not mapped in this version. Validated instruments have published item codes, but they ask a different question on a different scale, and borrowing their codes would misstate what the participant was asked.",
      sources: [],
    }),
  ),
];

// --- The local CodeSystem, as a FHIR resource --------------------------------

/** Local codes are only useful to someone else if they are defined somewhere. This defines them. */
export function localCodeSystem(): CodeSystem {
  return {
    resourceType: "CodeSystem",
    id: "cycle-checkin",
    url: SYSTEM.local,
    version: SCHEMA_VERSION,
    name: "CycleCheckInCodes",
    title: "Cycle check-in local codes",
    status: "draft",
    experimental: true,
    description:
      "Codes for check-in questions and answers that have no published code in this demo's mapping. Each one marks a gap a shared standard could close.",
    caseSensitive: true,
    content: "complete",
    count: FLOW_LEVELS.length + 1 + SCALE_QUESTIONS.length,
    concept: [
      ...FLOW_LEVELS.map((level) => ({
        code: FLOW_ANSWER[level].code,
        display: FLOW_ANSWER[level].display,
        definition:
          level === "none"
            ? "The participant reported no bleeding on this day. Distinct from an unanswered question."
            : `The participant described the day's bleeding as "${FLOW_LABELS[level].toLowerCase()}". Self-assessed, not measured.`,
      })),
      {
        code: "symptom-review",
        display: "Daily symptom review",
        definition:
          "Whether the participant reported any symptom from the check-in list on this day. true with hasMember links, false for none, or absent with a reason when the question was not answered.",
      },
      ...SCALE_QUESTIONS.map((scale) => ({
        code: QUESTION[scale.key][0].code,
        display: QUESTION[scale.key][0].display,
        definition: `Self-rated on a five-point scale where 1 is "${scale.low.toLowerCase()}" and 5 is "${scale.high.toLowerCase()}".`,
      })),
    ],
  };
}
