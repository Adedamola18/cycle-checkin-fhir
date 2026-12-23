import type { NextRequest } from "next/server";
import { operationOutcome, toFhirBundle } from "@/lib/fhir/to-fhir";
import { fhirJson, guard } from "@/lib/http/problem";
import { parseRangeQuery } from "@/lib/http/query";
import { getStore } from "@/lib/store";

/** A participant's check-ins as a FHIR R4 Bundle of Observations. */
export async function GET(request: NextRequest) {
  const query = parseRangeQuery(request.nextUrl.searchParams);
  if (!query.ok) {
    // FHIR clients expect errors as an OperationOutcome.
    return fhirJson(operationOutcome(query.issues.map((i) => `${i.parameter}: ${i.detail}`)), 400);
  }
  return guard(async () => {
    const store = await getStore();
    const { participantId, from, to } = query.value;
    const checkIns = await store.list(participantId, { from, to });
    return fhirJson(toFhirBundle(checkIns, new Date().toISOString()));
  });
}
