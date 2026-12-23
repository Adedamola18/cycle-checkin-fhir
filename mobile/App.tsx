import { BricolageGrotesque_400Regular } from "@expo-google-fonts/bricolage-grotesque/400Regular";
import { Figtree_400Regular } from "@expo-google-fonts/figtree/400Regular";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, AppState, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { localToday } from "@/lib/dates";
import type { CheckInInput } from "@/lib/schema/check-in";
import type { Draft } from "./src/draft";
import { CheckInScreen } from "./src/screens/CheckInScreen";
import { HistoryScreen } from "./src/screens/HistoryScreen";
import { SavedScreen } from "./src/screens/SavedScreen";
import { YourDataScreen } from "./src/screens/YourDataScreen";
import { S } from "./src/strings";
import type { LocalCheckIn } from "./src/sync/outbox";
import { color } from "./src/theme";
import { PAD, T } from "./src/ui/parts";
import { Brand } from "./src/ui/Brand";
import { TabBar, type Tab } from "./src/ui/TabBar";
import { statusOf, useCheckIns } from "./src/useCheckIns";

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ BricolageGrotesque_400Regular, Figtree_400Regular, Figtree_500Medium });
  if (!fontsLoaded && !fontError) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View style={{ flex: 1, backgroundColor: color.paper }}>
        <Main />
      </View>
    </SafeAreaProvider>
  );
}

/** The device's day, refreshed when the app comes back to the front. */
function useToday() {
  const [today, setToday] = useState(() => localToday());
  useEffect(() => {
    const listener = AppState.addEventListener("change", () => setToday(localToday()));
    return () => listener.remove();
  }, []);
  return today;
}

function Main() {
  const today = useToday();
  const { rows, failed, reachable, save, offline, simulateOffline } = useCheckIns();
  const [tab, setTab] = useState<Tab>("today");
  /** null follows the calendar, so the app moves to the new day after midnight. */
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  /** Unsaved answers per day, kept while the app is open. */
  const drafts = useRef(new Map<string, Draft>());
  const date = selected ?? today;

  if (failed || !rows) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: PAD }}>
        <T style={{ textAlign: "center" }}>{failed ? S.storageFailed : S.loading}</T>
      </View>
    );
  }

  const row = rows.find((candidate) => candidate.checkIn.date === date);
  const open = (day: string, edit: boolean) => {
    setTab("today");
    setSelected(day === today ? null : day);
    setEditing(edit || drafts.current.has(day));
  };
  const changeTab = (next: Tab) => (next === "today" ? open(today, false) : setTab(next));

  async function saveAndShow(checkIn: CheckInInput) {
    await save(checkIn);
    drafts.current.delete(checkIn.date);
    setEditing(false);
    AccessibilityInfo.announceForAccessibility(S.status.saved);
  }

  function screen(rows: LocalCheckIn[]) {
    if (tab === "history") {
      return <HistoryScreen rows={rows} today={today} reachable={reachable} onEdit={(day) => open(day, true)} />;
    }
    if (tab === "data") {
      return <YourDataScreen rows={rows} today={today} reachable={reachable} onStart={() => open(today, false)} offline={offline} onOffline={simulateOffline} />;
    }
    if (row && !editing) {
      return (
        <SavedScreen
          checkIn={row.checkIn}
          status={statusOf(row, reachable)}
          issues={row.issues}
          today={today}
          onEdit={() => setEditing(true)}
          onHistory={() => setTab("history")}
          offline={offline}
          onOffline={simulateOffline}
        />
      );
    }
    return (
      <CheckInScreen
        key={date}
        date={date}
        today={today}
        existing={row?.checkIn}
        issues={(row?.issues ?? []).map(({ pointer, detail }) => ({ pointer, path: pointer.split("/").slice(1).join("."), message: detail }))}
        flowByDay={new Map(rows.map(({ checkIn }) => [checkIn.date, checkIn.flow]))}
        onSelectDay={(day) => open(day, false)}
        onSave={saveAndShow}
        unsaved={drafts.current.get(date)}
        onDraft={(draft) => drafts.current.set(date, draft)}
        onDiscard={
          row &&
          (() => {
            drafts.current.delete(date);
            setEditing(false);
          })
        }
        offline={offline}
        onOffline={simulateOffline}
      />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Brand />
      <View style={{ flex: 1 }}>{screen(rows)}</View>
      <TabBar current={tab} onChange={changeTab} />
    </View>
  );
}
