import type { FlowLevel, Severity, SymptomCode } from "./check-in";

/** Words shown to participants. Also reused as definitions in the published CodeSystem. */

export const FLOW_LABELS: Record<FlowLevel, string> = {
  none: "None",
  spotting: "Spotting",
  light: "Light",
  medium: "Medium",
  heavy: "Heavy",
};

export const SYMPTOM_LABELS: Record<SymptomCode, string> = {
  cramps: "Period cramps",
  pelvic_pain: "Pelvic pain",
  lower_back_pain: "Lower back pain",
  headache: "Headache",
  bloating: "Bloating",
  breast_pain: "Breast pain",
  fatigue: "Fatigue",
  nausea: "Nausea",
};

export const SEVERITY_LABELS: Record<Severity, string> = {
  mild: "Mild",
  moderate: "Moderate",
  severe: "Severe",
};

export interface ScaleQuestion {
  key: "energy" | "sleepQuality" | "mood";
  label: string;
  low: string;
  high: string;
}

export const SCALE_QUESTIONS: ScaleQuestion[] = [
  { key: "energy", label: "Energy", low: "Very low", high: "Very high" },
  { key: "sleepQuality", label: "Sleep quality", low: "Very poor", high: "Very good" },
  { key: "mood", label: "Mood", low: "Very low", high: "Very good" },
];
