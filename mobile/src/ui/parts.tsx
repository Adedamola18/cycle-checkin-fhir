import { type ReactNode } from "react";
import { Image, Pressable, StyleSheet, Switch, Text, View, useWindowDimensions, type TextProps } from "react-native";
import type { FlowLevel } from "@/lib/schema/check-in";
import { S } from "../strings";
import { color, font } from "../theme";
import { flowIcon } from "./icons";

export const PAD = 20;
const GAP = 7;

/** Tiles side by side clip their labels as the system text size grows, so layouts step down to fewer columns. */
export function useTextSize() {
  const { fontScale } = useWindowDimensions();
  return { fontScale, large: fontScale >= 1.3, huge: fontScale >= 2 };
}

/** Big text grows less than body text, as iOS does with its own titles, so single words still fit on a line. */
export const TITLE_MAX = 1.6;
export const HEADING_MAX = 2;

export function T({ style, ...props }: TextProps) {
  return <Text {...props} style={[styles.text, style]} />;
}

/** Bleeding for one day. No answer is a dashed ring: missing is drawn, never left blank. */
export function Drop({ flow, size }: { flow: FlowLevel | null; size: number }) {
  if (flow) return <Image source={flowIcon[flow]} style={{ width: size, height: size }} />;
  const ring = size * 0.66;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: ring, height: ring, borderRadius: ring / 2, borderWidth: 1.5, borderStyle: "dashed", borderColor: color.edge }} />
    </View>
  );
}

/** One row where each cell is as wide as its label needs, so a long word never touches the edge of its box. */
export function FitRow({ children }: { children: ReactNode[] }) {
  return (
    <View style={{ flexDirection: "row", gap: GAP }}>
      {children.map((child, index) => (
        <View key={index} style={{ flexGrow: 1, flexShrink: 1 }}>
          {child}
        </View>
      ))}
    </View>
  );
}

/** Equal columns that wrap. */
export function Grid({ columns, children }: { columns: number; children: ReactNode[] }) {
  const { width } = useWindowDimensions();
  const cell = Math.floor((width - PAD * 2 - GAP * (columns - 1)) / columns);
  return (
    <View style={styles.grid}>
      {children.map((child, index) => (
        <View key={index} style={{ width: cell }}>
          {child}
        </View>
      ))}
    </View>
  );
}

export function Choice({
  label,
  spoken,
  selected,
  onPress,
  role = "radio",
  picture,
  row = false,
}: {
  label: string;
  /** What a screen reader says when the visible label is not enough, e.g. "1, very low". */
  spoken?: string;
  selected: boolean;
  onPress: () => void;
  role?: "radio" | "checkbox";
  picture?: ReactNode;
  row?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={spoken ?? label}
      onPress={onPress}
      style={[
        styles.choice,
        picture ? styles.picture : null,
        row && styles.pictureRow,
        selected && (picture ? styles.pictureOn : styles.choiceOn),
      ]}
    >
      {picture}
      <T style={[styles.choiceText, row && { textAlign: "left", flexGrow: 1 }, selected && { fontFamily: font.medium }, selected && !picture && { color: color.surface }]}>{label}</T>
      {picture && selected ? (
        <View style={styles.badge}>
          <View style={styles.tick} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** The disclaimer, and the switch that stands in for airplane mode, which the simulator does not have. */
export function DemoFooter({ offline, onOffline }: { offline: boolean; onOffline: (on: boolean) => void }) {
  return (
    <View style={{ marginTop: 32, gap: 14 }}>
      <T style={styles.small}>{S.concept}</T>
      <View style={styles.demo}>
        <T style={[styles.small, { flex: 1 }]}>{S.simulateOffline}</T>
        <Switch accessibilityLabel={S.simulateOffline} value={offline} onValueChange={onOffline} trackColor={{ true: color.action }} />
      </View>
    </View>
  );
}

export function NotAnswered() {
  return (
    <View style={styles.pill}>
      <T maxFontSizeMultiplier={HEADING_MAX} style={styles.pillText}>{S.notAnswered}</T>
    </View>
  );
}

export function Button({ label, onPress, disabled = false, plain = false }: { label: string; onPress: () => void; disabled?: boolean; plain?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, plain && styles.plain, disabled && { backgroundColor: color.off }]}
    >
      <T maxFontSizeMultiplier={HEADING_MAX} style={{ fontFamily: font.medium, textAlign: "center", color: disabled ? color.offText : plain ? color.action : color.surface }}>{label}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: font.body, fontSize: 17, color: color.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  choice: {
    flexGrow: 1,
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: color.edge,
    borderRadius: 16,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 2,
  },
  choiceOn: { backgroundColor: color.action, borderColor: color.action },
  choiceText: { fontSize: 15, textAlign: "center", flexShrink: 1 },
  picture: { backgroundColor: color.tile, borderWidth: 3, borderColor: color.tile, justifyContent: "flex-start", gap: 5, paddingHorizontal: 4 },
  pictureRow: { flexDirection: "row", gap: 14, paddingHorizontal: 12, paddingVertical: 4 },
  pictureOn: { borderColor: color.action },
  badge: { position: "absolute", top: -8, right: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: color.action, alignItems: "center", justifyContent: "center" },
  tick: { width: 6, height: 11, marginTop: -3, borderRightWidth: 2, borderBottomWidth: 2, borderColor: color.surface, transform: [{ rotate: "45deg" }] },
  small: { fontSize: 15, color: color.soft },
  demo: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  pill: { borderWidth: 1.5, borderStyle: "dashed", borderColor: color.edge, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 4 },
  pillText: { fontSize: 14.5, color: color.soft },
  button: { minHeight: 52, borderRadius: 16, backgroundColor: color.action, justifyContent: "center", paddingHorizontal: 14, paddingVertical: 8 },
  plain: { backgroundColor: "transparent", borderWidth: 1.5, borderColor: color.action },
});
