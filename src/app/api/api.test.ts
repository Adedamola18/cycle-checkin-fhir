import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, utcToday } from "@/lib/dates";
import { SCHEMA_VERSION } from "@/lib/schema/check-in";
import { DEMO_PARTICIPANT_ID } from "@/lib/store";
import { GET as listCheckIns, POST as saveCheckIn } from "./check-ins/route";
import { GET as getCycles } from "./cycles/route";
import { GET as getCodeSystem } from "./export/code-system/route";
import { GET as exportFhir } from "./export/fhir/route";
import { GET as resetDemo } from "./reset/route";
import { GET as getSchema } from "./schema/route";

const participantId = `p_a${Date.now().toString(36)}`;
/** For tests that add days, so the ones that count days are not affected. */
const otherParticipant = `${participantId}x`;
const today = utcToday();

const checkIn = (patch: Record<string, unknown> = {}) => ({
  schemaVersion: SCHEMA_VERSION,
  participantId,
  date: today,
  flow: "medium",
  symptoms: [{ code: "cramps", severity: "moderate" }],
  pain: 5,
  energy: 2,
  sleepQuality: null,
  mood: 3,
  sleepHours: 6.5,
  ...patch,
});

const get = (path: string) => new NextRequest(`http://demo.test${path}`);
const post = (body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new NextRequest("http://demo.test/api/check-ins", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("POST /api/check-ins", () => {
  it("creates the day with 201, then replaces it with 200", async () => {
    const first = await saveCheckIn(post(checkIn()));
    expect(first.status).toBe(201);
    const created = (await first.json()).data;
    expect(created).toMatchObject(checkIn());
    expect(created.id).toBeTruthy();

    const second = await saveCheckIn(post(checkIn({ flow: "heavy" })));
    expect(second.status).toBe(200);
    expect((await second.json()).data).toMatchObject({ id: created.id, flow: "heavy" });
  });

  it("refuses an older edit that arrives late, and accepts the same edit twice", async () => {
    const date = addDays(today, -3);
    const send = (pain: number, editedAt: string) =>
      saveCheckIn(post(checkIn({ participantId: otherParticipant, date, pain }), { "content-type": "application/json", "edited-at": editedAt }));

    expect((await send(2, "2026-01-01T10:05:00.000Z")).status).toBe(201);
    const late = await send(7, "2026-01-01T10:00:00.000Z");
    expect(late.status).toBe(409);
    expect(await late.json()).toMatchObject({ title: "A newer answer for this day is already saved" });
    expect((await send(2, "2026-01-01T10:05:00.000Z")).status).toBe(200);

    const stored = await (await listCheckIns(get(`/api/check-ins?participantId=${otherParticipant}&from=${date}&to=${date}`))).json();
    expect(stored.data[0].pain).toBe(2);
  });

  it("does not let a device clock that runs ahead block later edits", async () => {
    const date = addDays(today, -4);
    const ahead = await saveCheckIn(post(checkIn({ participantId: otherParticipant, date }), { "content-type": "application/json", "edited-at": "2999-01-01T00:00:00.000Z" }));
    expect(ahead.status).toBe(201);
    expect((await saveCheckIn(post(checkIn({ participantId: otherParticipant, date, pain: 1 })))).status).toBe(200);
  });

  it("answers 400 for an Edited-At that is not a time", async () => {
    const response = await saveCheckIn(post(checkIn(), { "content-type": "application/json", "edited-at": "yesterday" }));
    expect(response.status).toBe(400);
  });

  it("answers 422 with a JSON Pointer for each field that failed", async () => {
    const response = await saveCheckIn(post(checkIn({ pain: 11, symptoms: [{ code: "headache" }] })));
    expect(response.status).toBe(422);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    const body = await response.json();
    expect(body).toMatchObject({ title: "Check-in failed validation", status: 422 });
    expect(body.errors).toEqual([
      { pointer: "/symptoms/0/severity", detail: "Choose how strong it was." },
      { pointer: "/pain", detail: "Pain is a whole number from 0 to 10." },
    ]);
  });

  it("rejects a future day", async () => {
    const response = await saveCheckIn(post(checkIn({ date: addDays(today, 5) })));
    expect((await response.json()).errors).toEqual([{ pointer: "/date", detail: "Pick today or an earlier day." }]);
  });

  it("answers 400 for a body that is not JSON", async () => {
    expect((await saveCheckIn(post("{not json"))).status).toBe(400);
  });

  it("answers 415 when the body is not sent as JSON", async () => {
    expect((await saveCheckIn(post(checkIn(), { "content-type": "text/plain" }))).status).toBe(415);
  });

  it("answers 413 for a body far larger than a check-in", async () => {
    expect((await saveCheckIn(post(checkIn({ padding: "x".repeat(10_000) })))).status).toBe(413);
  });
});

describe("GET /api/check-ins", () => {
  it("lists what was saved", async () => {
    const response = await listCheckIns(get(`/api/check-ins?participantId=${participantId}`));
    const body = await response.json();
    expect(body.meta).toEqual({ participantId, count: 1 });
    expect(body.data[0]).toMatchObject({ date: today, flow: "heavy" });
  });

  it("answers 400 when the participant is missing or the range is backwards", async () => {
    expect((await listCheckIns(get("/api/check-ins"))).status).toBe(400);
    const backwards = await listCheckIns(
      get(`/api/check-ins?participantId=${participantId}&from=2026-12-10&to=2026-12-01`),
    );
    expect((await backwards.json()).errors).toEqual([{ parameter: "from", detail: "from is on or before to." }]);
  });

  it("serves the seeded demo participant", async () => {
    const response = await listCheckIns(get(`/api/check-ins?participantId=${DEMO_PARTICIPANT_ID}`));
    expect((await response.json()).meta.count).toBeGreaterThan(30);
  });
});

describe("GET /api/export/fhir", () => {
  it("returns a FHIR Bundle with the unanswered question kept", async () => {
    const response = await exportFhir(get(`/api/export/fhir?participantId=${participantId}`));
    expect(response.headers.get("content-type")).toContain("application/fhir+json");
    const bundle = await response.json();
    expect(bundle).toMatchObject({ resourceType: "Bundle", type: "collection" });
    expect(bundle.entry).toHaveLength(8); // 7 questions + 1 symptom
    const absent = bundle.entry.filter((e: { resource: { dataAbsentReason?: unknown } }) => e.resource.dataAbsentReason);
    expect(absent).toHaveLength(1);
  });

  it("reports a bad request as an OperationOutcome", async () => {
    const response = await exportFhir(get("/api/export/fhir?participantId=nope"));
    expect(response.status).toBe(400);
    expect((await response.json()).resourceType).toBe("OperationOutcome");
  });
});

describe("GET /api/cycles", () => {
  it("derives the demo participant's cycles and flags the uncertain start", async () => {
    const response = await getCycles(get(`/api/cycles?participantId=${DEMO_PARTICIPANT_ID}`));
    const { data } = await response.json();
    expect(data.periodStarts).toEqual([
      { date: addDays(today, -40), confidence: "observed" },
      { date: addDays(today, -11), confidence: "uncertain" },
    ]);
    expect(data.cycles[0]).toMatchObject({ lengthDays: 29, confidence: "uncertain" });
  });
});

describe("static contract endpoints", () => {
  it("serves the JSON Schema with the rules it cannot express", async () => {
    const schema = await (await getSchema()).json();
    expect(schema.required).toContain("flow");
    expect(schema["x-rules-beyond-json-schema"]).toHaveLength(4);
  });

  it("serves the local CodeSystem", async () => {
    const codeSystem = await (await getCodeSystem()).json();
    expect(codeSystem).toMatchObject({ resourceType: "CodeSystem", content: "complete" });
  });
});

describe("GET /api/reset", () => {
  afterEach(() => vi.unstubAllEnvs());
  const reset = (authorization?: string) =>
    resetDemo(new NextRequest("http://demo.test/api/reset", { headers: authorization ? { authorization } : {} }));
  const demoDays = async () =>
    (await (await listCheckIns(get(`/api/check-ins?participantId=${DEMO_PARTICIPANT_ID}`))).json()).data as { date: string }[];

  it("refuses a request without the secret, and every request when no secret is set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await reset("Bearer ")).status).toBe(401);
    expect((await reset("Bearer undefined")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await reset()).status).toBe(401);
    expect((await reset("Bearer wrong")).status).toBe(401);
  });

  it("removes what visitors added to the demo participant and leaves others alone", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    await saveCheckIn(post(checkIn({ participantId: DEMO_PARTICIPANT_ID })));
    await saveCheckIn(post(checkIn({ participantId: otherParticipant })));
    expect((await demoDays()).some((day) => day.date === today)).toBe(true);

    expect((await reset("Bearer s3cret")).status).toBe(200);
    const days = await demoDays();
    expect(days).toHaveLength(37);
    expect(days.some((day) => day.date === today)).toBe(false);
    const other = await (await listCheckIns(get(`/api/check-ins?participantId=${otherParticipant}&from=${today}`))).json();
    expect(other.data).toHaveLength(1);
  });
});
