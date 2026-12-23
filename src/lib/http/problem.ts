import { BASE_URL } from "@/lib/fhir/terminology";

/**
 * Error responses in the RFC 9457 "problem details" shape, so every failure
 * has the same envelope and a client can branch on `type`.
 */

const NO_STORE = { "cache-control": "no-store" };

export function problem(
  status: number,
  slug: string,
  title: string,
  extra: Record<string, unknown> = {},
): Response {
  return Response.json(
    { type: `${BASE_URL}/problems/${slug}`, title, status, ...extra },
    { status, headers: { "content-type": "application/problem+json", ...NO_STORE } },
  );
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

export function fhirJson(resource: unknown, status = 200, cache: Record<string, string> = NO_STORE): Response {
  return Response.json(resource, {
    status,
    headers: { "content-type": "application/fhir+json; charset=utf-8", ...cache },
  });
}

/** The store is the only thing here that can fail for reasons outside the request. */
export async function guard(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    console.error("[cycle-checkin] request failed", error);
    return problem(503, "storage-unavailable", "Check-ins cannot be read or saved right now", {
      detail: "Nothing was changed. Try again shortly.",
    });
  }
}
