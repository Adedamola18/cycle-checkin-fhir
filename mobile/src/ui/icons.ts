import type { ImageSourcePropType } from "react-native";
import type { Answers, FlowLevel, SymptomCode } from "@/lib/schema/check-in";

/** Exported from the design mockup at 216 px. All are decorative: a text label always sits next to them. */
export const flowIcon: Record<FlowLevel, ImageSourcePropType> = {
  none: require("../../assets/icons/flow-none.png"),
  spotting: require("../../assets/icons/flow-spotting.png"),
  light: require("../../assets/icons/flow-light.png"),
  medium: require("../../assets/icons/flow-medium.png"),
  heavy: require("../../assets/icons/flow-heavy.png"),
};

export const symptomIcon: Record<SymptomCode, ImageSourcePropType> = {
  cramps: require("../../assets/icons/cramps.png"),
  pelvic_pain: require("../../assets/icons/pelvic_pain.png"),
  lower_back_pain: require("../../assets/icons/lower_back_pain.png"),
  headache: require("../../assets/icons/headache.png"),
  bloating: require("../../assets/icons/bloating.png"),
  breast_pain: require("../../assets/icons/breast_pain.png"),
  fatigue: require("../../assets/icons/fatigue.png"),
  nausea: require("../../assets/icons/nausea.png"),
};

export const questionIcon: Record<keyof Answers, ImageSourcePropType> = {
  flow: flowIcon.heavy,
  symptoms: require("../../assets/icons/symptoms.png"),
  pain: require("../../assets/icons/pain.png"),
  energy: require("../../assets/icons/energy.png"),
  sleepQuality: require("../../assets/icons/sleepQuality.png"),
  mood: require("../../assets/icons/mood.png"),
  sleepHours: require("../../assets/icons/sleepHours.png"),
};
