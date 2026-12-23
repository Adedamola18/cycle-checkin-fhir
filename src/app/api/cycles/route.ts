import type { NextRequest } from "next/server";
import { deriveCycles } from "@/lib/cycles";
import { utcToday } from "@/lib/dates";
import { guard, json, problem } from "@/lib/http/problem";
import { parseRangeQuery } from "@/lib/http/query";
import { getStore } from "@/lib/store";

/** Period starts and cycles derived from the stored flow answers. */
export async function GET(request: NextRequest) {
  const query = parseRangeQuery(request.nextUrl.searchParams);
  if (!query.ok) {
    return problem(400, "invalid-query", "Query parameters are not valid", { errors: query.issues });
  }
  return guard(async () => {
    const store = await getStore();
    const checkIns = await store.list(query.value.participantId);
    const through = utcToday();
    return json({
      data: deriveCycles(checkIns, through),
      meta: {
        participantId: query.value.participantId,
        through,
        note: "A day with no flow answer is unknown, never 'no bleeding'. Results that such a day could change are marked uncertain.",
      },
    });
  });
}
