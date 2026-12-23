import { z } from "zod";
import { checkInInputSchema, type CheckInInput } from "@/lib/schema/check-in";
import type { Send, SendResult } from "./outbox";

const TIMEOUT_MS = 10_000;

const problemSchema = z.object({
  title: z.string().optional(),
  errors: z.array(z.object({ pointer: z.string(), detail: z.string() })).optional(),
});

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: abort.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function createSend(baseUrl: string): Send {
  return async (checkIn, editedAt): Promise<SendResult> => {
    let response: Response;
    try {
      response = await request(`${baseUrl}/api/check-ins`, {
        method: "POST",
        headers: { "content-type": "application/json", "edited-at": editedAt },
        body: JSON.stringify(checkIn),
      });
    } catch {
      return { kind: "unreachable" };
    }
    if (response.ok) return { kind: "sent" };
    if (response.status >= 500 || response.status === 408 || response.status === 429) {
      return { kind: "unreachable" };
    }
    const problem = problemSchema.safeParse(await response.json().catch(() => null));
    const issues = problem.data?.errors ?? [];
    return {
      kind: "rejected",
      issues: issues.length > 0 ? issues : [{ pointer: "", detail: problem.data?.title ?? "The server did not accept this check-in." }],
    };
  };
}

const historySchema = z.object({
  data: z.array(z.object({ id: z.string(), recordedAt: z.string() }).loose()),
});

/** The participant's check-ins on the server. Throws when it cannot be reached. */
export async function fetchHistory(baseUrl: string, participantId: string): Promise<CheckInInput[]> {
  const response = await request(`${baseUrl}/api/check-ins?participantId=${participantId}`);
  if (!response.ok) throw new Error(`History request failed: ${response.status}`);
  const { data } = historySchema.parse(await response.json());
  return data.map(({ id: _id, recordedAt: _recordedAt, ...input }) => checkInInputSchema.parse(input));
}
