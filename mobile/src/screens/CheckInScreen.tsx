import { useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addDays, eachDay, formatDay } from "@/lib/dates";
import { ANSWER_KEYS, FLOW_LEVELS, SEVERITIES, SYMPTOM_CODES, parseCheckIn, type Answers, type CheckInInput, type FieldIssue, type FlowLevel } from "@/lib/schema/check-in";
import { FLOW_LABELS, SCALE_QUESTIONS, SEVERITY_LABELS, SYMPTOM_LABELS } from "@/lib/schema/labels";
import { draftFrom, toRecord, toggleSymptom, type Draft } from "../draft";
import { S } from "../strings";
import { color, font } from "../theme";
import { questionIcon, symptomIcon } from "../ui/icons";
import { Button, Choice, DemoFooter, Drop, FitRow, Grid, HEADING_MAX, NotAnswered, PAD, T, TITLE_MAX, useTextSize } from "../ui/parts";

const HALF_HOURS = Array.from({ length: 49 }, (_, n) => n / 2);

export function CheckInScreen({
  date,
  today,
  existing,
  issues: serverIssues,
  flowByDay,
  onSelectDay,
  onSave,
  unsaved,
  onDraft,
  onDiscard,
  offline,
  onOffline,
}: {
  date: string;
  today: string;
  existing: CheckInInput | undefined;
  issues: FieldIssue[];
  flowByDay: Map<string, FlowLevel | null>;
  onSelectDay: (date: string) => void;
  onSave: (checkIn: CheckInInput) => Promise<void>;
  /** Answers typed earlier and not saved, so that changing tab or day does not lose them. */
  unsaved: Draft | undefined;
  onDraft: (draft: Draft) => void;
  /** Present when there is a saved check-in to go back to. */
  onDiscard?: () => void;
  offline: boolean;
  onOffline: (on: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const { fontScale, large, huge } = useTextSize();
  const hourRow = Math.max(56, Math.ceil(17 * fontScale * 1.6));
  const scroll = useRef<ScrollViewInstance>(null);
  const week = useRef<ScrollViewInstance>(null);
  const sections = useRef<Record<string, number>>({});
  const [draft, setDraft] = useState<Draft>(() => unsaved ?? draftFrom(existing));
  const [dirty, setDirty] = useState(unsaved !== undefined);
  const [issues, setIssues] = useState<FieldIssue[]>(serverIssues);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [hoursOpen, setHoursOpen] = useState(false);

  // Five labels side by side run out of room sooner than the other questions do.
  const flowList = fontScale > 1.12;
  const flowTiles = FLOW_LEVELS.map((level) => (
    <Choice key={level} label={FLOW_LABELS[level]} selected={draft.flow === level} onPress={() => set("flow", level)} picture={<Drop flow={level} size={38} />} row={flowList} />
  ));

  const answered = ANSWER_KEYS.filter((key) => draft[key] !== null).length;
  const symptoms = draft.symptoms ?? [];

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    const next = { ...draft, [key]: value };
    setDraft(next);
    onDraft(next);
    setDirty(true);
    setIssues((current) => current.filter((issue) => issue.path !== key && !issue.path.startsWith(`${key}.`)));
  }

  async function save() {
    const result = parseCheckIn(toRecord(draft, date));
    if (!result.ok) {
      setIssues(result.issues);
      const key = result.issues[0].path.split(".")[0];
      scroll.current?.scrollTo({ y: Math.max(0, (sections.current[key] ?? 0) - 12), animated: false });
      AccessibilityInfo.announceForAccessibility(result.issues.map((issue) => issue.message).join(" "));
      return;
    }
    setSaving(true);
    setSaveFailed(false);
    try {
      await onSave(result.value);
    } catch (error) {
      console.error("Saving on the phone failed", error);
      setSaveFailed(true);
      setSaving(false);
    }
  }

  function question(key: keyof Answers, body: ReactNode) {
    const errors = issues.filter((issue) => issue.path === key || (issue.path.startsWith(`${key}.`) && key !== "symptoms"));
    return (
      <View key={key} style={styles.question} onLayout={(event) => (sections.current[key] = event.nativeEvent.layout.y)}>
        <View style={styles.head}>
          <Image source={questionIcon[key]} style={styles.headIcon} />
          <T accessibilityRole="header" maxFontSizeMultiplier={HEADING_MAX} style={[styles.headText, huge && draft[key] === null && { minWidth: "70%" }]}>
            {S.questions[key]}
          </T>
          {draft[key] === null ? (
            <NotAnswered />
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={S.clearQuestion(S.questions[key])} onPress={() => set(key, null)} style={styles.clear}>
              <T maxFontSizeMultiplier={HEADING_MAX} style={styles.clearText}>{S.clear}</T>
            </Pressable>
          )}
        </View>
        {body}
        {errors.map((issue) => (
          <T key={issue.pointer + issue.message} style={styles.error}>
            {issue.message}
          </T>
        ))}
      </View>
    );
  }

  const ends = (low: string, high: string) => (
    <View style={[styles.ends, huge && { flexDirection: "column", gap: 4 }]}>
      <T style={styles.end}>{low}</T>
      <T style={[styles.end, !huge && { textAlign: "right" }]}>{high}</T>
    </View>
  );

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScrollView ref={scroll} contentContainerStyle={{ paddingTop: 14, paddingBottom: 32, paddingHorizontal: PAD }}>
        <T accessibilityRole="header" maxFontSizeMultiplier={TITLE_MAX} style={styles.title}>
          {date === today ? S.todayTitle : formatDay(date)}
        </T>
        <T style={styles.intro}>{S.intro}</T>

        <ScrollView ref={week} onContentSizeChange={() => week.current?.scrollToEnd({ animated: false })} horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={S.week} style={styles.week} contentContainerStyle={{ flexGrow: 1 }}>
          {eachDay(addDays(today, -6), today).map((day) => {
            const flow = flowByDay.get(day) ?? null;
            return (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityState={{ selected: day === date }}
                accessibilityLabel={S.dayBleeding(day === today ? S.today : formatDay(day), flow && FLOW_LABELS[flow].toLowerCase())}
                onPress={() => onSelectDay(day)}
                style={[styles.day, day === date && { backgroundColor: color.tint }]}
              >
                <T style={styles.dayText}>{formatDay(day).slice(0, 3)}</T>
                <Drop flow={flow} size={34} />
                <T style={styles.dayText}>{Number(day.slice(8))}</T>
              </Pressable>
            );
          })}
        </ScrollView>

        {question(
          "flow",
          flowList ? <Grid columns={1}>{flowTiles}</Grid> : <FitRow>{flowTiles}</FitRow>,
        )}

        {question(
          "symptoms",
          <>
            <Grid columns={huge ? 1 : large ? 2 : 4}>
              {SYMPTOM_CODES.map((code) => (
                <Choice
                  key={code}
                  role="checkbox"
                  label={SYMPTOM_LABELS[code]}
                  selected={symptoms.some((s) => s.code === code)}
                  onPress={() => set("symptoms", toggleSymptom(draft.symptoms, code))}
                  picture={<Image source={symptomIcon[code]} style={{ width: 46, height: 46 }} />}
                  row={huge}
                />
              ))}
            </Grid>
            <View style={{ marginTop: 8 }}>
              <Choice role="checkbox" label={S.noSymptoms} selected={draft.symptoms?.length === 0} onPress={() => set("symptoms", draft.symptoms?.length === 0 ? null : [])} />
            </View>
            {symptoms.map((symptom, index) => (
              <View key={symptom.code} style={{ marginTop: 16 }}>
                <T style={styles.strength}>{S.howStrong(SYMPTOM_LABELS[symptom.code])}</T>
                <Grid columns={large ? 1 : 3}>
                  {SEVERITIES.map((severity) => (
                    <Choice
                      key={severity}
                      label={SEVERITY_LABELS[severity]}
                      spoken={`${SYMPTOM_LABELS[symptom.code]}, ${SEVERITY_LABELS[severity].toLowerCase()}`}
                      selected={symptom.severity === severity}
                      onPress={() => set("symptoms", symptoms.map((s) => (s.code === symptom.code ? { ...s, severity } : s)))}
                    />
                  ))}
                </Grid>
                {issues
                  .filter((issue) => issue.path.startsWith(`symptoms.${index}.`))
                  .map((issue) => (
                    <T key={issue.path} style={styles.error}>
                      {issue.message}
                    </T>
                  ))}
              </View>
            ))}
          </>,
        )}

        {question(
          "pain",
          <>
            <Grid columns={large ? 4 : 6}>
              {Array.from({ length: 11 }, (_, n) => (
                <Choice
                  key={n}
                  label={String(n)}
                  spoken={`${S.questions.pain}, ${n === 0 ? S.painLow : n === 10 ? S.painHigh : S.outOf(n, 10)}`}
                  selected={draft.pain === n}
                  onPress={() => set("pain", n)}
                />
              ))}
            </Grid>
            {ends(S.painLow, S.painHigh)}
          </>,
        )}

        {SCALE_QUESTIONS.map((scale) =>
          question(
            scale.key,
            <>
              <Grid columns={5}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Choice
                    key={n}
                    label={String(n)}
                    spoken={`${scale.label}, ${n === 1 ? `1, ${scale.low}` : n === 5 ? `5, ${scale.high}` : S.outOf(n, 5)}`}
                    selected={draft[scale.key] === n}
                    onPress={() => set(scale.key, n)}
                  />
                ))}
              </Grid>
              {ends(scale.low, scale.high)}
            </>,
          ),
        )}

        {question(
          "sleepHours",
          <Pressable accessibilityRole="button" accessibilityLabel={draft.sleepHours === null ? S.chooseHours : `${S.questions.sleepHours}, ${S.hours(draft.sleepHours)}`} onPress={() => setHoursOpen(true)} style={styles.select}>
            <T>{draft.sleepHours === null ? S.chooseHours : S.hours(draft.sleepHours)}</T>
          </Pressable>,
        )}

        {huge ? <T style={[styles.end, { marginTop: 28 }]}>{S.progress(answered, ANSWER_KEYS.length)}</T> : null}
        {onDiscard ? (
          <View style={{ marginTop: 28 }}>
            <Button plain label={S.discard} onPress={onDiscard} />
          </View>
        ) : null}
        <DemoFooter offline={offline} onOffline={onOffline} />
      </ScrollView>

      <View style={[styles.dock, { paddingBottom: 10 }]}>
        {saveFailed ? <T style={styles.error}>{S.saveFailed}</T> : null}
        {issues
          .filter((issue) => issue.path === "" || issue.path === "date" || !ANSWER_KEYS.some((key) => issue.path.startsWith(key)))
          .map((issue) => (
            <T key={issue.pointer + issue.message} style={styles.error}>
              {issue.message}
            </T>
          ))}
        {huge ? null : <T style={styles.end}>{S.progress(answered, ANSWER_KEYS.length)}</T>}
        <Button label={S.save} onPress={() => void save()} disabled={!dirty || answered === 0 || saving} />
      </View>

      <Modal visible={hoursOpen} animationType="slide" transparent onRequestClose={() => setHoursOpen(false)}>
        <Pressable accessibilityLabel={S.close} accessibilityRole="button" style={styles.scrim} onPress={() => setHoursOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
          <View style={styles.sheetHead}>
            <T accessibilityRole="header" maxFontSizeMultiplier={HEADING_MAX} style={styles.headText}>
              {S.questions.sleepHours}
            </T>
            <Pressable accessibilityRole="button" onPress={() => setHoursOpen(false)} style={styles.clear}>
              <T maxFontSizeMultiplier={HEADING_MAX} style={styles.clearText}>{S.close}</T>
            </Pressable>
          </View>
          <FlatList
            data={HALF_HOURS}
            keyExtractor={String}
            // Only the scroll position. Nothing is selected until the participant taps a row.
            initialScrollIndex={Math.max(0, Math.round((draft.sleepHours ?? 7) * 2) - 2)}
            getItemLayout={(_, index) => ({ length: hourRow, offset: hourRow * index, index })}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: draft.sleepHours === item }}
                onPress={() => {
                  set("sleepHours", item);
                  setHoursOpen(false);
                }}
                style={[styles.hour, { height: hourRow }, draft.sleepHours === item && { backgroundColor: color.tint }]}
              >
                <T numberOfLines={1}>{S.hours(item)}</T>
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.title, fontSize: 31, letterSpacing: -0.4 },
  intro: { fontSize: 16, color: color.soft, marginTop: 6 },
  week: { marginTop: 16, marginHorizontal: -6 },
  day: { flexGrow: 1, minWidth: 48, alignItems: "center", paddingVertical: 7, paddingHorizontal: 4, borderRadius: 14, gap: 1 },
  dayText: { fontSize: 14 },
  question: { marginTop: 28 },
  head: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 9, marginBottom: 11, minHeight: 44 },
  headIcon: { width: 36, height: 36 },
  headText: { fontFamily: font.medium, fontSize: 20, flexGrow: 1, flexShrink: 1 },
  clear: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "flex-end" },
  clearText: { color: color.action, textDecorationLine: "underline", fontSize: 16 },
  strength: { fontFamily: font.medium, fontSize: 16, marginBottom: 7 },
  ends: { flexDirection: "row", justifyContent: "space-between", gap: 12, marginTop: 7 },
  end: { fontSize: 15, color: color.soft, flexShrink: 1 },
  error: { color: color.alert, fontFamily: font.medium, fontSize: 15, marginTop: 7 },
  select: { minHeight: 50, borderWidth: 1.5, borderColor: color.edge, borderRadius: 16, backgroundColor: color.surface, justifyContent: "center", paddingHorizontal: 14 },
  dock: { borderTopWidth: 1, borderTopColor: color.line, backgroundColor: color.paper, paddingHorizontal: PAD, paddingTop: 10, gap: 7 },
  scrim: { flex: 1, backgroundColor: color.scrim },
  sheet: { height: "55%", backgroundColor: color.surface },
  sheetHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: PAD, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line },
  hour: { justifyContent: "center", paddingHorizontal: PAD },
});
