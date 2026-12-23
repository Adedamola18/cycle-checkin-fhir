import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatDay } from "@/lib/dates";
import { ANSWER_KEYS, type Answers, type CheckInInput } from "@/lib/schema/check-in";
import { FLOW_LABELS, SEVERITY_LABELS, SYMPTOM_LABELS } from "@/lib/schema/labels";
import { S } from "../strings";
import type { ServerIssue } from "../sync/outbox";
import { color, font } from "../theme";
import { Button, DemoFooter, Drop, NotAnswered, PAD, T, TITLE_MAX, useTextSize } from "../ui/parts";
import type { Status } from "../useCheckIns";

function words(key: keyof Answers, checkIn: CheckInInput): string | null {
  if (checkIn[key] === null) return null;
  switch (key) {
    case "flow":
      return FLOW_LABELS[checkIn.flow!];
    case "symptoms":
      return checkIn.symptoms!.map((s) => `${SYMPTOM_LABELS[s.code]}, ${SEVERITY_LABELS[s.severity].toLowerCase()}`).join("\n") || S.none;
    case "sleepHours":
      return S.hours(checkIn.sleepHours!);
    default:
      return S.outOf(checkIn[key], key === "pain" ? 10 : 5);
  }
}

export function StatusLine({ status, issues }: { status: Status; issues: ServerIssue[] }) {
  return (
    <>
      <View accessible accessibilityLiveRegion="polite" style={[styles.status, status !== "sent" && status !== "saved" && { backgroundColor: color.wait }]}>
        <View style={[styles.dot, status === "sent" && styles.dotSent]} />
        <T style={styles.statusText}>{S.status[status]}</T>
      </View>
      {issues.map((issue) => (
        <T key={issue.pointer + issue.detail} style={styles.error}>
          {issue.detail}
        </T>
      ))}
    </>
  );
}

/** All seven questions, always. What was left out is listed too. */
export function AnswerList({ checkIn }: { checkIn: CheckInInput }) {
  const { huge } = useTextSize();
  return (
    <View style={{ marginTop: 12, marginBottom: 18 }}>
      {ANSWER_KEYS.map((key) => {
        const answer = words(key, checkIn);
        return (
          <View key={key} accessible accessibilityLabel={`${S.questions[key]}: ${answer ?? S.notAnswered}`} style={styles.row}>
            <T>{S.questions[key]}</T>
            {answer ? <T style={[styles.answer, huge && { textAlign: "left" }]}>{answer}</T> : <NotAnswered />}
          </View>
        );
      })}
    </View>
  );
}

export function SavedScreen({
  checkIn,
  status,
  issues,
  today,
  onEdit,
  onHistory,
  offline,
  onOffline,
}: {
  checkIn: CheckInInput;
  status: Status;
  issues: ServerIssue[];
  today: string;
  onEdit: () => void;
  onHistory: () => void;
  offline: boolean;
  onOffline: (on: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const unanswered = ANSWER_KEYS.filter((key) => checkIn[key] === null).length;
  return (
    <ScrollView style={{ marginTop: insets.top }} contentContainerStyle={{ paddingTop: 14, paddingBottom: 24, paddingHorizontal: PAD }}>
      <View style={styles.hero}>
        <Drop flow={checkIn.flow} size={128} />
        <T accessibilityRole="header" maxFontSizeMultiplier={TITLE_MAX} style={styles.title}>
          {checkIn.date === today ? S.today : formatDay(checkIn.date)}
        </T>
        <T style={styles.sub}>{checkIn.flow ? S.bleedingSummary[checkIn.flow] : S.bleedingNotAnswered}</T>
        {unanswered > 0 ? <T style={styles.sub}>{S.leftUnanswered(unanswered)}</T> : null}
      </View>

      <StatusLine status={status} issues={issues} />
      <AnswerList checkIn={checkIn} />
      <Button plain label={S.edit} onPress={onEdit} />
      {checkIn.date === today ? null : (
        <View style={{ marginTop: 10 }}>
          <Button plain label={S.backToHistory} onPress={onHistory} />
        </View>
      )}
      <DemoFooter offline={offline} onOffline={onOffline} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: 3, paddingBottom: 18 },
  title: { fontFamily: font.title, fontSize: 31, letterSpacing: -0.4 },
  sub: { fontSize: 16, color: color.soft, textAlign: "center" },
  status: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, padding: 12, borderRadius: 14, backgroundColor: color.tint },
  statusText: { fontFamily: font.medium, fontSize: 16, flexShrink: 1 },
  dot: { width: 13, height: 13, borderRadius: 7, borderWidth: 2.5, borderColor: color.ink },
  dotSent: { backgroundColor: color.action, borderColor: color.action },
  error: { color: color.alert, fontFamily: font.medium, fontSize: 15, marginTop: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 14, rowGap: 6, minHeight: 48, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line },
  answer: { fontFamily: font.medium, textAlign: "right", flexShrink: 1 },
});
