import { z } from "zod";
import { isoDateSchema, participantIdSchema } from "@/lib/schema/check-in";

const rangeQuerySchema = z
  .object({
    participantId: participantIdSchema,
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .check((ctx) => {
    const { from, to } = ctx.value;
    if (from && to && from > to) {
      ctx.issues.push({
        code: "custom",
        message: "from is on or before to.",
        path: ["from"],
        input: from,
      });
    }
  });

export type RangeQuery = z.infer<typeof rangeQuerySchema>;

export interface ParameterIssue {
  parameter: string;
  detail: string;
}

export function parseRangeQuery(
  params: URLSearchParams,
): { ok: true; value: RangeQuery } | { ok: false; issues: ParameterIssue[] } {
  const result = rangeQuerySchema.safeParse({
    participantId: params.get("participantId") ?? undefined,
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
  });
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((issue) => ({
      parameter: String(issue.path[0] ?? ""),
      detail: issue.message,
    })),
  };
}
