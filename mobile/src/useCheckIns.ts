import * as Network from "expo-network";
import { openDatabaseAsync } from "expo-sqlite";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { DEMO_PARTICIPANT_ID } from "@/lib/demo";
import type { CheckInInput } from "@/lib/schema/check-in";
import { createSend, fetchHistory } from "./sync/api";
import { Outbox, type LocalCheckIn } from "./sync/outbox";

/** The iOS simulator reaches the Mac on localhost. A real phone needs the Mac's address or a deployed API. */
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000";
const RETRY_MS = 5_000;

export type Status = "saved" | "waiting" | "sent" | "rejected";

export function statusOf(row: LocalCheckIn, reachable: boolean): Status {
  if (row.state !== "waiting") return row.state;
  return reachable ? "saved" : "waiting";
}

export function useCheckIns() {
  /** null until the phone's own storage has been read. */
  const [rows, setRows] = useState<LocalCheckIn[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reachable, setReachable] = useState(true);
  const [offline, setOffline] = useState(false);
  const outbox = useRef<Outbox | null>(null);
  const simulated = useRef(false);
  const imported = useRef(false);

  const sync = useCallback(async () => {
    const box = outbox.current;
    if (!box) return;
    let ok = await box.flush();
    if (ok && !imported.current) {
      try {
        if (simulated.current) throw new Error("Simulated offline");
        await box.importHistory(await fetchHistory(API_URL, DEMO_PARTICIPANT_ID));
        imported.current = true;
      } catch {
        ok = false;
      }
    }
    setReachable(ok);
  }, []);

  useEffect(() => {
    let active = true;
    const start = async () => {
      const db = await openDatabaseAsync("check-ins.db");
      const real = createSend(API_URL);
      const box = new Outbox(
        { run: (sql, params = []) => db.runAsync(sql, params), all: (sql, params = []) => db.getAllAsync(sql, params) },
        async (checkIn, editedAt) => (simulated.current ? { kind: "unreachable" } : real(checkIn, editedAt)),
        () => void box.list().then((next) => active && setRows(next), () => active && setFailed(true)),
      );
      await box.migrate();
      const stored = await box.list();
      if (!active) return;
      outbox.current = box;
      setRows(stored);
      await sync();
    };
    start().catch((error) => {
      console.error("Check-in storage failed", error);
      if (active) setFailed(true);
    });
    const network = Network.addNetworkStateListener(() => void sync());
    const app = AppState.addEventListener("change", (state) => state === "active" && void sync());
    return () => {
      active = false;
      network.remove();
      app.remove();
    };
  }, [sync]);

  // The network can look fine while the server is down, so keep trying as long as something failed.
  useEffect(() => {
    if (reachable || offline) return;
    const timer = setInterval(() => void sync(), RETRY_MS);
    return () => clearInterval(timer);
  }, [reachable, offline, sync]);

  /** Resolves when the check-in is on the phone. */
  const save = useCallback(
    async (checkIn: CheckInInput) => {
      if (!outbox.current) throw new Error("Storage is not open");
      await outbox.current.save(checkIn);
      void sync();
    },
    [sync],
  );

  const simulateOffline = useCallback(
    (on: boolean) => {
      simulated.current = on;
      setOffline(on);
      void sync();
    },
    [sync],
  );

  return { rows, failed, reachable, save, offline, simulateOffline };
}
