import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatDay } from "@/lib/dates";
import { FLOW_LEVELS } from "@/lib/schema/check-in";
import { FLOW_LABELS } from "@/lib/schema/labels";
import { calendarDays, latestStart } from "../history";
import { S } from "../strings";
import type { LocalCheckIn } from "../sync/outbox";
import { color, font } from "../theme";
import { Button, Drop, HEADING_MAX, PAD, T, TITLE_MAX } from "../ui/parts";
import { statusOf } from "../useCheckIns";
import { AnswerList, StatusLine } from "./SavedScreen";

/** Seven columns leave no room for more. The day sheet repeats the date at full size. */
const CELL_MAX = 1.5;

export function HistoryScreen({ rows, today, reachable, onEdit }: { rows: LocalCheckIn[]; today: string; reachable: boolean; onEdit: (date: string) => void }) {
  const insets = useSafeAreaInsets();
  const [openDay, setOpenDay] = useState<string | null>(null);
  const byDate = new Map(rows.map((row) => [row.checkIn.date, row]));
  const days = calendarDays(today);
  const past = days.filter((day) => day <= today);
  const start = latestStart(rows.map((row) => row.checkIn), today);
  const missing = start?.unknown[0];
  const name = (day: string) => (day === today ? S.today : formatDay(day));

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScrollView contentContainerStyle={{ paddingTop: 14, paddingBottom: 28, paddingHorizontal: PAD }}>
        <T accessibilityRole="header" maxFontSizeMultiplier={TITLE_MAX} style={styles.title}>
          {S.historyTitle}
        </T>
        <T style={styles.sub}>{S.coverage(past.filter((day) => byDate.has(day)).length, past.length)}</T>

        <View style={styles.calendar}>
          {days.slice(0, 7).map((day) => (
            <T key={day} maxFontSizeMultiplier={CELL_MAX} accessibilityElementsHidden importantForAccessibility="no" style={[styles.cell, styles.weekday]}>
              {formatDay(day).slice(0, 3)}
            </T>
          ))}
          {days.map((day) => {
            const number = Number(day.slice(8));
            if (day > today) {
              return (
                <View key={day} style={[styles.cell, styles.day]}>
                  <T maxFontSizeMultiplier={CELL_MAX} style={[styles.number, { color: color.soft }]}>
                    {number}
                  </T>
                </View>
              );
            }
            const flow = byDate.get(day)?.checkIn.flow ?? null;
            return (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityLabel={S.dayBleeding(name(day), flow && FLOW_LABELS[flow].toLowerCase())}
                onPress={() => setOpenDay(day)}
                style={[styles.cell, styles.day, day === today && { backgroundColor: color.tint }]}
              >
                <T maxFontSizeMultiplier={CELL_MAX} style={styles.number}>
                  {number}
                </T>
                <Drop flow={flow} size={42} />
              </Pressable>
            );
          })}
        </View>

        <View style={styles.legend}>
          <View style={styles.key}>
            {FLOW_LEVELS.slice(1).map((level) => (
              <Drop key={level} flow={level} size={26} />
            ))}
            <T style={styles.keyText}>{S.legendFlow}</T>
          </View>
          <View style={styles.key}>
            <Drop flow="none" size={26} />
            <T style={styles.keyText}>{S.legendNone}</T>
          </View>
          <View style={styles.key}>
            <Drop flow={null} size={26} />
            <T style={styles.keyText}>{S.notAnswered}</T>
          </View>
        </View>

        <View style={styles.start}>
          <T accessibilityRole="header" maxFontSizeMultiplier={HEADING_MAX} style={styles.startTitle}>
            {!start ? S.noStart : missing ? S.startedOrEarlier(formatDay(start.date)) : S.started(formatDay(start.date))}
          </T>
          {start ? <T style={styles.sub}>{missing ? S.startUncertain(formatDay(missing)) : S.startCertain}</T> : null}
          {missing ? (
            <View style={{ marginTop: 14 }}>
              <Button plain label={S.fillIn(formatDay(missing))} onPress={() => onEdit(missing)} />
            </View>
          ) : null}
        </View>
      </ScrollView>

      <Modal visible={openDay !== null} animationType="slide" transparent onRequestClose={() => setOpenDay(null)}>
        {openDay ? <DaySheet day={openDay} title={name(openDay)} row={byDate.get(openDay)} reachable={reachable} onClose={() => setOpenDay(null)} onEdit={onEdit} /> : null}
      </Modal>
    </View>
  );
}

function DaySheet({ day, title, row, reachable, onClose, onEdit }: { day: string; title: string; row: LocalCheckIn | undefined; reachable: boolean; onClose: () => void; onEdit: (date: string) => void }) {
  const insets = useSafeAreaInsets();
  const edit = () => {
    onClose();
    onEdit(day);
  };
  return (
    <View style={{ flex: 1, backgroundColor: color.scrim }}>
      <Pressable accessibilityRole="button" accessibilityLabel={S.close} onPress={onClose} style={{ flex: 1, minHeight: insets.top + 24 }} />
      <View accessibilityViewIsModal style={styles.sheet}>
        <ScrollView contentContainerStyle={{ padding: PAD, paddingBottom: insets.bottom + 16 }}>
          <View style={styles.sheetHead}>
            <Drop flow={row?.checkIn.flow ?? null} size={52} />
            <T accessibilityRole="header" maxFontSizeMultiplier={TITLE_MAX} style={styles.sheetTitle}>
              {title}
            </T>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.close}>
              <T maxFontSizeMultiplier={HEADING_MAX} style={styles.closeText}>
                {S.close}
              </T>
            </Pressable>
          </View>
          {row ? (
            <>
              <StatusLine status={statusOf(row, reachable)} issues={row.issues} />
              <AnswerList checkIn={row.checkIn} />
              <Button label={S.edit} onPress={edit} />
            </>
          ) : (
            <>
              <T style={[styles.sub, { marginBottom: 18 }]}>{S.noCheckIn}</T>
              <Button label={S.fillInThisDay} onPress={edit} />
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.title, fontSize: 31, letterSpacing: -0.4 },
  sub: { fontSize: 16, color: color.soft, marginTop: 6 },
  calendar: { flexDirection: "row", flexWrap: "wrap", marginTop: 18, marginHorizontal: -8, rowGap: 3 },
  cell: { width: `${100 / 7}%` },
  weekday: { fontSize: 14, color: color.soft, textAlign: "center", paddingBottom: 4 },
  day: { minHeight: 72, alignItems: "center", paddingTop: 7, paddingBottom: 3, borderRadius: 14 },
  number: { fontSize: 15 },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 6, marginTop: 14 },
  key: { flexDirection: "row", alignItems: "center", flexShrink: 1 },
  keyText: { fontSize: 15, color: color.soft, marginLeft: 6, flexShrink: 1 },
  start: { marginTop: 20, paddingTop: 20, borderTopWidth: 1, borderTopColor: color.line },
  startTitle: { fontFamily: font.title, fontSize: 23, lineHeight: 28 },
  sheet: { flexShrink: 1, backgroundColor: color.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 14 },
  sheetTitle: { fontFamily: font.title, fontSize: 25, flex: 1 },
  close: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "flex-end" },
  closeText: { color: color.action, textDecorationLine: "underline", fontSize: 16 },
});
