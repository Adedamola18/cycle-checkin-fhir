import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DEMO_PARTICIPANT_ID } from "@/lib/demo";
import { S } from "../strings";
import type { LocalCheckIn } from "../sync/outbox";
import { color, font } from "../theme";
import { Button, DemoFooter, HEADING_MAX, PAD, T, TITLE_MAX } from "../ui/parts";
import { statusOf } from "../useCheckIns";
import { AnswerList, StatusLine } from "./SavedScreen";

export function YourDataScreen({
  rows,
  today,
  reachable,
  onStart,
  offline,
  onOffline,
}: {
  rows: LocalCheckIn[];
  today: string;
  reachable: boolean;
  onStart: () => void;
  offline: boolean;
  onOffline: (on: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const row = rows.find((candidate) => candidate.checkIn.date === today);
  const waiting = rows.filter((candidate) => candidate.state === "waiting").length;
  const refused = rows.filter((candidate) => candidate.state === "rejected").length;

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScrollView contentContainerStyle={{ paddingTop: 14, paddingBottom: 24, paddingHorizontal: PAD }}>
        <T accessibilityRole="header" maxFontSizeMultiplier={TITLE_MAX} style={styles.title}>
          {S.dataTitle}
        </T>
        <T style={styles.soft}>{S.dataIntro}</T>

        <Heading>{S.recordedToday}</Heading>
        {row ? (
          <View style={{ marginTop: 12 }}>
            <StatusLine status={statusOf(row, reachable)} issues={row.issues} />
            <AnswerList checkIn={row.checkIn} />
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            <T style={styles.soft}>{S.nothingToday}</T>
            <Button plain label={S.startToday} onPress={onStart} />
          </View>
        )}

        <Heading>{S.leaves}</Heading>
        <T style={styles.soft}>{S.leavesIntro}</T>
        <List items={S.leavesItems} />
        <T style={styles.soft}>{S.code(DEMO_PARTICIPANT_ID)}</T>

        <Heading>{S.neverAsked}</Heading>
        <List items={S.neverItems} />

        <Heading>{S.onPhone}</Heading>
        <T style={styles.line}>{S.stored(rows.length)}</T>
        {rows.length > 0 && waiting + refused === 0 ? <T style={styles.line}>{S.allSent}</T> : null}
        {waiting > 0 ? <T style={styles.line}>{S.notSent(waiting)}</T> : null}
        {refused > 0 ? <T style={styles.line}>{S.refused(refused)}</T> : null}

        <DemoFooter offline={offline} onOffline={onOffline} />
      </ScrollView>
    </View>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <T accessibilityRole="header" maxFontSizeMultiplier={HEADING_MAX} style={styles.heading}>
      {children}
    </T>
  );
}

function List({ items }: { items: readonly string[] }) {
  return (
    <View style={{ marginTop: 4 }}>
      {items.map((item) => (
        <T key={item} style={styles.item}>
          {item}
        </T>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.title, fontSize: 31, letterSpacing: -0.4 },
  heading: { fontFamily: font.title, fontSize: 23, lineHeight: 28, marginTop: 32 },
  soft: { fontSize: 16, color: color.soft, marginTop: 6 },
  item: { paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: color.line },
  line: { marginTop: 8 },
});
