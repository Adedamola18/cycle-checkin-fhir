import { DEMO_PARTICIPANT_ID } from "@/lib/demo";
import { SCHEMA_VERSION, pickAnswers, type Answers, type CheckInInput, type Severity, type SymptomCode } from "@/lib/schema/check-in";

/** Answers being edited. A symptom has no severity until the participant picks one. */
export type Draft = Omit<Answers, "symptoms"> & { symptoms: { code: SymptomCode; severity?: Severity }[] | null };

export const EMPTY: Draft = { flow: null, symptoms: null, pain: null, energy: null, sleepQuality: null, mood: null, sleepHours: null };

export const draftFrom = (checkIn: CheckInInput | undefined): Draft => (checkIn ? pickAnswers(checkIn) : EMPTY);

/** What would be saved. Not typed as a check-in, because parseCheckIn() decides whether it is one. */
export const toRecord = (draft: Draft, date: string) => ({
  schemaVersion: SCHEMA_VERSION,
  participantId: DEMO_PARTICIPANT_ID,
  date,
  ...draft,
});

/** Removing the last symptom goes back to "not answered". It never turns into "no symptoms". */
export function toggleSymptom(symptoms: Draft["symptoms"], code: SymptomCode): Draft["symptoms"] {
  const current = symptoms ?? [];
  const next = current.some((s) => s.code === code) ? current.filter((s) => s.code !== code) : [...current, { code }];
  return next.length > 0 ? next : null;
}
