import { PostgresCheckInStore, type CheckInStore, type Queryable } from "./postgres";
import { seedDemoParticipant } from "./seed";

export { StaleCheckInError, type CheckInStore } from "./postgres";
export { DEMO_PARTICIPANT_ID, resetDemoParticipant } from "./seed";

/**
 * One store per server process.
 *
 *   DATABASE_URL set      -> that Postgres, through node-postgres
 *   PGLITE_DATA_DIR set   -> PGlite persisted to that folder
 *   neither               -> PGlite in memory (data lasts until the process stops)
 *
 * Kept on globalThis so hot reloads in development reuse the connection.
 */

const globalStore = globalThis as unknown as { __checkInStore?: Promise<CheckInStore> };

async function connect(): Promise<Queryable> {
  // The second name is what Vercel sets when the hosted demo's database is connected with a prefix.
  const url = process.env.DATABASE_URL ?? process.env.CYCLE_CHECKIN_DB_DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    return new Pool({ connectionString: url, max: 3 });
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DATA_DIR;
  return dir ? new PGlite(dir) : new PGlite();
}

async function createStore(): Promise<CheckInStore> {
  const store = new PostgresCheckInStore(await connect());
  await store.migrate();
  if (process.env.SEED_DEMO !== "false") await seedDemoParticipant(store);
  return store;
}

export function getStore(): Promise<CheckInStore> {
  globalStore.__checkInStore ??= createStore().catch((error) => {
    // Do not cache a failed connection; let the next request try again.
    globalStore.__checkInStore = undefined;
    throw error;
  });
  return globalStore.__checkInStore;
}
