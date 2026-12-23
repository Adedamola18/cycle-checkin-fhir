import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SCHEMA_VERSION, type CheckInInput } from "@/lib/schema/check-in";
import { PostgresCheckInStore, type Queryable } from "./postgres";
import { DEMO_PARTICIPANT_ID, demoHistory, seedDemoParticipant } from "./seed";

/**
 * Runs against PGlite by default. Set TEST_DATABASE_URL to run the same
 * tests against a real Postgres through node-postgres.
 */
const url = process.env.TEST_DATABASE_URL;
const pool = url ? new Pool({ connectionString: url }) : undefined;
const db: Queryable = pool ?? new PGlite();
const store = new PostgresCheckInStore(db);

// A fresh participant per run, so a shared database stays usable.
const participantId = `p_t${Date.now().toString(36)}`;

const day = (date: string, patch: Partial<CheckInInput> = {}): CheckInInput => ({
  schemaVersion: SCHEMA_VERSION,
  participantId,
  date,
  flow: "none",
  symptoms: [],
  pain: 0,
  energy: 3,
  sleepQuality: 3,
  mood: 3,
  sleepHours: 7,
  ...patch,
});

beforeAll(async () => {
  await store.migrate();
  await store.migrate(); // migrations are safe to run twice
});

afterAll(async () => {
  await db.query("delete from check_ins where participant_id in ($1, $2)", [participantId, DEMO_PARTICIPANT_ID]);
  await pool?.end();
});

describe(`PostgresCheckInStore on ${url ? "node-postgres" : "PGlite"}`, () => {
  it("creates a check-in and returns it exactly as it was sent", async () => {
    const input = day("2026-12-01", {
      flow: "heavy",
      symptoms: [{ code: "cramps", severity: "severe" }],
      pain: 7,
      sleepQuality: null,
      sleepHours: 5.5,
    });
    const { checkIn, created } = await store.upsert(input);

    expect(created).toBe(true);
    expect(checkIn).toMatchObject(input);
    expect(checkIn.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Date(checkIn.recordedAt).toISOString()).toBe(checkIn.recordedAt);
  });

  it("replaces the same day instead of adding a second row", async () => {
    const first = await store.upsert(day("2026-12-02", { flow: "light" }));
    const second = await store.upsert(day("2026-12-02", { flow: "medium" }));

    expect(second.created).toBe(false);
    expect(second.checkIn.id).toBe(first.checkIn.id);
    expect(second.checkIn.flow).toBe("medium");

    const stored = await store.list(participantId, { from: "2026-12-02", to: "2026-12-02" });
    expect(stored).toHaveLength(1);
  });

  it("lists oldest first and honours an inclusive date range", async () => {
    await store.upsert(day("2026-12-05"));
    await store.upsert(day("2026-12-03"));
    await store.upsert(day("2026-12-04"));

    const all = await store.list(participantId);
    expect(all.map((c) => c.date)).toEqual([...all.map((c) => c.date)].sort());

    const range = await store.list(participantId, { from: "2026-12-03", to: "2026-12-04" });
    expect(range.map((c) => c.date)).toEqual(["2026-12-03", "2026-12-04"]);
  });

  it("keeps participants apart", async () => {
    expect(await store.list("p_nobody")).toEqual([]);
  });

  it("refuses a malformed participant ID at the database as well", async () => {
    await expect(
      db.query(
        "insert into check_ins (participant_id, date, schema_version, answers) values ($1, $2::date, $3, $4::jsonb)",
        ["Ada Lovelace", "2026-12-01", SCHEMA_VERSION, "{}"],
      ),
    ).rejects.toThrow();
  });

  it("fails loudly when a stored row no longer matches the schema", async () => {
    const legacy = `p_l${Date.now().toString(36)}`;
    await db.query(
      "insert into check_ins (participant_id, date, schema_version, answers) values ($1, $2::date, $3, $4::jsonb)",
      [legacy, "2026-12-01", "0.9.0", JSON.stringify({ bleeding: "yes" })],
    );
    await expect(store.list(legacy)).rejects.toThrow();
    await db.query("delete from check_ins where participant_id = $1", [legacy]);
  });
});

describe("demo seed", () => {
  const now = new Date("2026-12-16T12:00:00Z");

  it("is the same every time it is generated", () => {
    expect(demoHistory(now)).toEqual(demoHistory(now));
  });

  it("leaves gaps on purpose: missed days and unanswered questions", () => {
    const history = demoHistory(now);
    expect(history.length).toBeLessThan(42);
    expect(history.some((c) => c.sleepQuality === null)).toBe(true);
    expect(history.every((c) => c.date < "2026-12-16")).toBe(true);
  });

  it("leaves today empty in a time zone behind UTC", () => {
    vi.stubEnv("TZ", "America/Edmonton");
    const evening = new Date("2026-12-24T02:00:00Z"); // 19:00 on the 23rd
    expect(demoHistory(evening).at(-1)?.date).toBe("2026-12-22");
    vi.unstubAllEnvs();
  });

  it("seeds once and then leaves the participant alone", async () => {
    await db.query("delete from check_ins where participant_id = $1", [DEMO_PARTICIPANT_ID]);
    expect(await seedDemoParticipant(store, now)).toBe(demoHistory(now).length);
    expect(await seedDemoParticipant(store, now)).toBe(0);
  });
});
