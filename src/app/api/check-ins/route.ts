import type { NextRequest } from "next/server";
import { guard, json, problem } from "@/lib/http/problem";
import { parseRangeQuery } from "@/lib/http/query";
import { parseCheckIn } from "@/lib/schema/check-in";
import { StaleCheckInError, getStore } from "@/lib/store";
import { z } from "zod";

/** A check-in is a few hundred bytes. Anything far larger is not a check-in. */
const MAX_BODY_BYTES = 8 * 1024;

const editedAtSchema = z.iso.datetime().optional();

/** List a participant's check-ins, oldest first. */
export async function GET(request: NextRequest) {
  const query = parseRangeQuery(request.nextUrl.searchParams);
  if (!query.ok) {
    return problem(400, "invalid-query", "Query parameters are not valid", { errors: query.issues });
  }
  return guard(async () => {
    const store = await getStore();
    const { participantId, from, to } = query.value;
    const data = await store.list(participantId, { from, to });
    return json({ data, meta: { participantId, count: data.length } });
  });
}

/**
 * Create the check-in for a participant and day, or replace it.
 * Sending the same day twice is safe: 201 the first time, 200 after that.
 *
 * A client that queues edits sends `Edited-At`, the time of the edit. If a newer
 * edit for that day is already stored, the answer is 409 and nothing changes.
 */
export async function POST(request: NextRequest) {
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) {
    return problem(415, "unsupported-media-type", "Send the check-in as application/json");
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return problem(413, "too-large", "Request body is larger than a check-in can be");
  }

  const editedAt = editedAtSchema.safeParse(request.headers.get("edited-at") ?? undefined);
  if (!editedAt.success) {
    return problem(400, "invalid-edited-at", "Edited-At is a UTC time such as 2026-12-23T18:00:00.000Z");
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return problem(413, "too-large", "Request body is larger than a check-in can be");
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return problem(400, "malformed-json", "Request body is not valid JSON");
  }

  const parsed = parseCheckIn(body);
  if (!parsed.ok) {
    return problem(422, "validation", "Check-in failed validation", {
      errors: parsed.issues.map(({ pointer, message }) => ({ pointer, detail: message })),
    });
  }

  return guard(async () => {
    const store = await getStore();
    try {
      const { checkIn, created } = await store.upsert(parsed.value, editedAt.data);
      return json({ data: checkIn }, created ? 201 : 200);
    } catch (error) {
      if (!(error instanceof StaleCheckInError)) throw error;
      return problem(409, "newer-edit-stored", "A newer answer for this day is already saved");
    }
  });
}
