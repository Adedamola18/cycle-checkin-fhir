import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { S } from "../strings";
import { color, font } from "../theme";
import { T } from "./parts";

export type Tab = keyof typeof S.tabs;

export function TabBar({ current, onChange }: { current: Tab; onChange: (tab: Tab) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: insets.bottom }]}>
      {(Object.keys(S.tabs) as Tab[]).map((tab) => {
        const selected = tab === current;
        return (
          <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onChange(tab)} style={styles.tab}>
            <View style={[styles.mark, selected && { backgroundColor: color.action }]} />
            <T maxFontSizeMultiplier={1.5} style={selected ? styles.on : styles.off}>
              {S.tabs[tab]}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: color.surface, borderTopWidth: 1, borderTopColor: color.line },
  tab: { flex: 1, minHeight: 52, alignItems: "center", paddingTop: 5, gap: 5 },
  mark: { width: 28, height: 4, borderRadius: 2 },
  on: { fontFamily: font.medium, color: color.action },
  off: { color: color.soft },
});
