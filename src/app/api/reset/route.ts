import type { NextRequest } from "next/server";
import { guard, json, problem } from "@/lib/http/problem";
import { getStore, resetDemoParticipant } from "@/lib/store";

/**
 * Reset the demo participant. A hosted demo calls this once a day (see
 * vercel.json), so its history always ends yesterday and visitors' entries do
 * not pile up. Without CRON_SECRET the route refuses every request.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return problem(401, "unauthorized", "This route is for the scheduled reset only");
  }
  return guard(async () => json({ data: { checkIns: await resetDemoParticipant(await getStore()) } }));
}
