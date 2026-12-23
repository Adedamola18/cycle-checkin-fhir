import { localCodeSystem } from "@/lib/fhir/terminology";
import { fhirJson } from "@/lib/http/problem";

/** The demo's local codes as a FHIR CodeSystem, so they are defined and not just strings. */
export async function GET() {
  return fhirJson(localCodeSystem(), 200, { "cache-control": "public, max-age=3600" });
}
