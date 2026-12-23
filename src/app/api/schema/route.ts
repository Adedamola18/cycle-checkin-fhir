import { RULES_BEYOND_JSON_SCHEMA, checkInJsonSchema } from "@/lib/schema/check-in";

/**
 * The check-in contract as JSON Schema, generated from the same definition
 * the form and the API validate with. For consumers that are not TypeScript.
 */
export async function GET() {
  return Response.json(
    { ...checkInJsonSchema(), "x-rules-beyond-json-schema": RULES_BEYOND_JSON_SCHEMA },
    { headers: { "content-type": "application/schema+json", "cache-control": "public, max-age=3600" } },
  );
}
