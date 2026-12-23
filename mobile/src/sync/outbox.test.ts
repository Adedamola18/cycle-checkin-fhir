import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCHEMA_VERSION, type CheckInInput } from "@/lib/schema/check-in";
import { createSend, fetchHistory } from "./api";
import { Outbox, type Db, type SendResult } from "./outbox";

const memoryDb = (): Db => {
  const db = new DatabaseSync(":memory:");
  return {
    run: async (sql, params = []) => db.prepare(sql).run(...params),
    all: async <T>(sql: string, params: (string | number | null)[] = []) => db.prepare(sql).all(...params) as T[],
  };
};

const day = (date: string, pain: number | null = 0): CheckInInput => ({
  schemaVersion: SCHEMA_VERSION,
  participantId: "p_test01",
  date,
  flow: "none",
  symptoms: null,
  pain,
  energy: null,
  sleepQuality: null,
  mood: null,
  sleepHours: null,
});

/** A server that keeps the last body per day, like the real endpoint, and answers when told to. */
function fakeServer() {
  const stored = new Map<string, CheckInInput>();
  const calls: CheckInInput[] = [];
  let next: () => Promise<SendResult> = async () => ({ kind: "sent" });
  return {
    stored,
    calls,
    answer: (fn: () => Promise<SendResult>) => (next = fn),
    send: async (checkIn: CheckInInput) => {
      calls.push(checkIn);
      const result = await next();
      if (result.kind === "sent") stored.set(checkIn.date, checkIn);
      return result;
    },
  };
}

let db: Db;
let server: ReturnType<typeof fakeServer>;
let outbox: Outbox;
const states = async () => Object.fromEntries((await outbox.list()).map((row) => [row.checkIn.date, row.state]));

beforeEach(async () => {
  db = memoryDb();
  server = fakeServer();
  outbox = new Outbox(db, server.send);
  await outbox.migrate();
});

describe("Outbox", () => {
  it("keeps the check-in on the phone before anything is sent, nulls included", async () => {
    await outbox.save(day("2026-12-23", null));
    expect(server.calls).toHaveLength(0);
    expect(await outbox.list()).toEqual([{ checkIn: day("2026-12-23", null), state: "waiting", issues: [] }]);
  });

  it("sends waiting days oldest first and marks them sent", async () => {
    await outbox.save(day("2026-12-23"));
    await outbox.save(day("2026-12-11"));
    expect(await outbox.flush()).toBe(true);
    expect(server.calls.map((c) => c.date)).toEqual(["2026-12-11", "2026-12-23"]);
    expect(await states()).toEqual({ "2026-12-11": "sent", "2026-12-23": "sent" });
    await outbox.flush();
    expect(server.calls).toHaveLength(2);
  });

  it("keeps waiting while the server cannot be reached, then sends only the latest edit", async () => {
    server.answer(async () => ({ kind: "unreachable" }));
    await outbox.save(day("2026-12-23", 7));
    expect(await outbox.flush()).toBe(false);
    expect(await states()).toEqual({ "2026-12-23": "waiting" });

    await outbox.save(day("2026-12-23", 2));
    server.answer(async () => ({ kind: "sent" }));
    expect(await outbox.flush()).toBe(true);
    expect(server.calls.map((c) => c.pain)).toEqual([7, 2]);
    expect(server.stored.get("2026-12-23")?.pain).toBe(2);
  });

  it("does not mark an edit made during a request as sent, and sends it next", async () => {
    let release = (_: SendResult) => {};
    server.answer(() => new Promise((resolve) => (release = resolve)));
    await outbox.save(day("2026-12-23", 7));
    const flushing = outbox.flush();
    await vi.waitFor(() => expect(server.calls).toHaveLength(1));

    await outbox.save(day("2026-12-23", 2));
    const second = outbox.flush();
    release({ kind: "sent" });
    await vi.waitFor(() => expect(server.calls).toHaveLength(2));
    expect(await states()).toEqual({ "2026-12-23": "waiting" });

    release({ kind: "sent" });
    await Promise.all([flushing, second]);
    expect(await states()).toEqual({ "2026-12-23": "sent" });
    expect(server.stored.get("2026-12-23")?.pain).toBe(2);
  });

  it("never has two requests in flight", async () => {
    let inFlight = 0;
    let most = 0;
    server.answer(async () => {
      most = Math.max(most, ++inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight--;
      return { kind: "sent" };
    });
    for (const date of ["2026-12-20", "2026-12-21", "2026-12-22"]) await outbox.save(day(date));
    await Promise.all([outbox.flush(), outbox.flush(), outbox.flush()]);
    expect(most).toBe(1);
    expect(server.calls).toHaveLength(3);
  });

  it("does not retry a refused check-in, does not block other days, and tries again after an edit", async () => {
    const issues = [{ pointer: "/pain", detail: "Pain is a whole number from 0 to 10." }];
    server.answer(async () => (server.calls.length === 1 ? { kind: "rejected", issues } : { kind: "sent" }));
    await outbox.save(day("2026-12-11"));
    await outbox.save(day("2026-12-23"));
    await outbox.flush();
    await outbox.flush();
    expect(server.calls).toHaveLength(2);
    expect((await outbox.list())[0]).toMatchObject({ state: "rejected", issues });

    await outbox.save(day("2026-12-11", 3));
    await outbox.flush();
    expect((await outbox.list())[0]).toMatchObject({ state: "sent", issues: [] });
  });

  it("gives each edit a later time than the one before, even if the clock goes back", async () => {
    const times: string[] = [];
    const recording = new Outbox(db, async (_, editedAt) => {
      times.push(editedAt);
      return { kind: "sent" };
    });
    const clock = vi.spyOn(Date, "now").mockReturnValue(2_000);
    await recording.save(day("2026-12-23", 7));
    await recording.flush();
    clock.mockReturnValue(1_000);
    await recording.save(day("2026-12-23", 2));
    await recording.flush();
    clock.mockRestore();
    expect(times).toEqual([new Date(2_000).toISOString(), new Date(2_001).toISOString()]);
  });

  it("survives a restart with the queue intact", async () => {
    await outbox.save(day("2026-12-23"));
    const restarted = new Outbox(db, server.send);
    await restarted.migrate();
    await restarted.flush();
    expect(server.stored.has("2026-12-23")).toBe(true);
  });

  it("imports server history without touching days already on the phone", async () => {
    await outbox.save(day("2026-12-23", 9));
    await outbox.importHistory([day("2026-12-22", 1), day("2026-12-23", 4)]);
    const rows = await outbox.list();
    expect(rows.map((r) => [r.checkIn.date, r.checkIn.pain, r.state])).toEqual([
      ["2026-12-22", 1, "sent"],
      ["2026-12-23", 9, "waiting"],
    ]);
  });
});

describe("createSend", () => {
  afterEach(() => vi.unstubAllGlobals());
  const respond = (status: number, body: unknown = {}) =>
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));
  const send = () => createSend("http://api.test")(day("2026-12-23"), "2026-12-23T18:00:00.000Z");

  it.each([200, 201])("treats %i as sent", async (status) => {
    respond(status);
    expect(await send()).toEqual({ kind: "sent" });
  });

  it.each([408, 429, 500, 503])("treats %i as worth retrying", async (status) => {
    respond(status);
    expect(await send()).toEqual({ kind: "unreachable" });
  });

  it("treats a failed connection as worth retrying", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Network request failed");
    });
    expect(await send()).toEqual({ kind: "unreachable" });
  });

  it("returns the fields a 422 names", async () => {
    const errors = [{ pointer: "/date", detail: "Pick today or an earlier day." }];
    respond(422, { title: "Check-in failed validation", errors });
    expect(await send()).toEqual({ kind: "rejected", issues: errors });
  });

  it("does not retry when a newer answer is already on the server", async () => {
    respond(409, { title: "A newer answer for this day is already saved" });
    expect(await send()).toEqual({ kind: "rejected", issues: [{ pointer: "", detail: "A newer answer for this day is already saved" }] });
  });

  it("does not retry other client errors, even without details", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html>", { status: 413 }));
    expect(await send()).toMatchObject({ kind: "rejected", issues: [{ pointer: "" }] });
  });

  it("strips what the server adds from history", async () => {
    respond(200, { data: [{ ...day("2026-12-22"), id: "x", recordedAt: "2026-12-22T10:00:00.000Z" }] });
    expect(await fetchHistory("http://api.test", "p_test01")).toEqual([day("2026-12-22")]);
  });
});
