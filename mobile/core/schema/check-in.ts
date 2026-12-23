import { z } from "zod";
import { addDays, utcToday } from "@/lib/dates";

/**
 * The check-in contract.
 *
 * This file is the single definition of what a daily check-in is. The form
 * validates against it in the browser, the API validates against it again on
 * the way in, the store re-validates rows on the way out, and the JSON Schema
 * served at /api/schema is generated from it.
 *
 * Three rules carry the design:
 *  1. Every key is required, so a client cannot silently omit a question.
 *  2. `null` means "the question was shown and the participant did not
 *     answer". It never stands in for none, zero or a missing value.
 *  3. Unknown keys are rejected, so a misspelt field fails loudly.
 */

export const SCHEMA_VERSION = "1.0.0" as const;

export const FLOW_LEVELS = ["none", "spotting", "light", "medium", "heavy"] as const;
export type FlowLevel = (typeof FLOW_LEVELS)[number];

export const SYMPTOM_CODES = [
  "cramps",
  "pelvic_pain",
  "lower_back_pain",
  "headache",
  "bloating",
  "breast_pain",
  "fatigue",
  "nausea",
] as const;
export type SymptomCode = (typeof SYMPTOM_CODES)[number];

export const SEVERITIES = ["mild", "moderate", "severe"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const PARTICIPANT_ID_PATTERN = /^p_[a-z0-9]{4,32}$/;

/** How far back a check-in may be dated, and how far ahead of UTC. */
export const MAX_DAYS_BACK = 400;
export const MAX_DAYS_AHEAD = 1;

export const participantIdSchema = z
  .string({ error: "Participant ID is required." })
  .regex(PARTICIPANT_ID_PATTERN, {
    error: "Participant ID is p_ followed by 4 to 32 lowercase letters or digits.",
  })
  .meta({ description: "Pseudonymous participant ID. Never a name, email or record number." });

export const isoDateSchema = z.iso
  .date({ error: "Date is a calendar day written as YYYY-MM-DD." })
  .meta({ description: "The participant's local calendar day." });

const symptomSchema = z.strictObject({
  code: z.enum(SYMPTOM_CODES, { error: "Choose a symptom from the list." }),
  severity: z.enum(SEVERITIES, { error: "Choose how strong it was." }),
});
export type Symptom = z.infer<typeof symptomSchema>;

const scale1to5 = (name: string) =>
  z
    .int({ error: `${name} is a whole number from 1 to 5.` })
    .min(1, { error: `${name} is a whole number from 1 to 5.` })
    .max(5, { error: `${name} is a whole number from 1 to 5.` })
    .nullable();

/** The answers themselves, without the envelope. This is what the store keeps as jsonb. */
export const answersSchema = z.strictObject({
  flow: z
    .enum(FLOW_LEVELS, { error: "Choose a bleeding level from the list." })
    .nullable()
    .meta({ description: "Bleeding today. null = shown, not answered." }),
  symptoms: z
    .array(symptomSchema, { error: "Symptoms is a list." })
    .max(SYMPTOM_CODES.length, { error: "Each symptom can be listed once." })
    .nullable()
    .meta({ description: "[] = no symptoms today. null = shown, not answered." }),
  pain: z
    .int({ error: "Pain is a whole number from 0 to 10." })
    .min(0, { error: "Pain is a whole number from 0 to 10." })
    .max(10, { error: "Pain is a whole number from 0 to 10." })
    .nullable()
    .meta({ description: "0 = no pain, 10 = worst imaginable. null = shown, not answered." }),
  energy: scale1to5("Energy").meta({ description: "1 = very low, 5 = very high." }),
  sleepQuality: scale1to5("Sleep quality").meta({ description: "1 = very poor, 5 = very good." }),
  mood: scale1to5("Mood").meta({ description: "1 = very low, 5 = very good." }),
  sleepHours: z
    .number({ error: "Hours slept is a number from 0 to 24." })
    .min(0, { error: "Hours slept is a number from 0 to 24." })
    .max(24, { error: "Hours slept is a number from 0 to 24." })
    .multipleOf(0.5, { error: "Enter hours slept to the nearest half hour." })
    .nullable()
    .meta({ description: "Hours slept last night, in half-hour steps." }),
});
export type Answers = z.infer<typeof answersSchema>;

export const ANSWER_KEYS = Object.keys(answersSchema.shape) as (keyof Answers)[];

/** What a client sends. */
export const checkInInputSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION, {
      error: `This server accepts schema version ${SCHEMA_VERSION}.`,
    }),
    participantId: participantIdSchema,
    date: isoDateSchema,
    ...answersSchema.shape,
  })
  .check((ctx) => {
    const value = ctx.value;

    const seen = new Set<string>();
    value.symptoms?.forEach((symptom, index) => {
      if (seen.has(symptom.code)) {
        ctx.issues.push({
          code: "custom",
          message: "Each symptom can be listed once.",
          path: ["symptoms", index, "code"],
          input: symptom.code,
        });
      }
      seen.add(symptom.code);
    });

    const answered = ANSWER_KEYS.filter((key) => value[key] !== null).length;
    if (answered === 0) {
      ctx.issues.push({
        code: "custom",
        message: "Answer at least one question to save a check-in.",
        path: [],
        input: value,
      });
    }
  })
  .meta({
    title: "Daily cycle check-in",
    description:
      "One participant, one calendar day. Every key is required; null means the question was shown and not answered.",
  });
export type CheckInInput = z.infer<typeof checkInInputSchema>;

/** A stored check-in: the input plus what the server adds. */
export type CheckIn = CheckInInput & {
  id: string;
  /** ISO 8601 instant when the server last saved this day. */
  recordedAt: string;
};

export interface FieldIssue {
  /** Dotted path for humans and form fields, e.g. `symptoms.0.severity`. Empty for the whole form. */
  path: string;
  /** RFC 6901 JSON Pointer for API clients, e.g. `/symptoms/0/severity`. */
  pointer: string;
  message: string;
}

export type ParseResult =
  | { ok: true; value: CheckInInput }
  | { ok: false; issues: FieldIssue[] };

function toIssue(path: PropertyKey[], message: string): FieldIssue {
  const parts = path.map(String);
  return {
    path: parts.join("."),
    pointer: parts.map((part) => `/${part.replace(/~/g, "~0").replace(/\//g, "~1")}`).join(""),
    message,
  };
}

/**
 * Validate an unknown value as a check-in. The one entry point both the form
 * and the API call, so the two can never drift apart.
 *
 * The date window depends on the clock, so it is checked here instead of in
 * the schema, which stays pure and can be turned into JSON Schema.
 */
export function parseCheckIn(data: unknown, now: Date = new Date()): ParseResult {
  const result = checkInInputSchema.safeParse(data);
  if (!result.success) {
    return {
      ok: false,
      issues: result.error.issues.map((issue) => toIssue(issue.path, issue.message)),
    };
  }

  const today = utcToday(now);
  const { date } = result.data;
  if (date > addDays(today, MAX_DAYS_AHEAD)) {
    return { ok: false, issues: [toIssue(["date"], "Pick today or an earlier day.")] };
  }
  if (date < addDays(today, -MAX_DAYS_BACK)) {
    return {
      ok: false,
      issues: [toIssue(["date"], `Check-ins can be dated up to ${MAX_DAYS_BACK} days back.`)],
    };
  }

  return { ok: true, value: result.data };
}

/** Split a check-in into the columns and the jsonb payload the store keeps. */
export function pickAnswers(input: CheckInInput): Answers {
  return {
    flow: input.flow,
    symptoms: input.symptoms,
    pain: input.pain,
    energy: input.energy,
    sleepQuality: input.sleepQuality,
    mood: input.mood,
    sleepHours: input.sleepHours,
  };
}

/** Rules the JSON Schema cannot express, published next to it at /api/schema. */
export const RULES_BEYOND_JSON_SCHEMA = [
  "A symptom code may appear at most once in `symptoms`.",
  "At least one of flow, symptoms, pain, energy, sleepQuality, mood and sleepHours must be non-null.",
  `date must not be more than ${MAX_DAYS_AHEAD} day ahead of the current UTC date.`,
  `date must not be more than ${MAX_DAYS_BACK} days before the current UTC date.`,
] as const;

export function checkInJsonSchema() {
  return z.toJSONSchema(checkInInputSchema, { target: "draft-2020-12" });
}
