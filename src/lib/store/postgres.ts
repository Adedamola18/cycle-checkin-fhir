import {
  SCHEMA_VERSION,
  answersSchema,
  isoDateSchema,
  participantIdSchema,
  pickAnswers,
  type CheckIn,
  type CheckInInput,
} from "@/lib/schema/check-in";
import { z } from "zod";

/**
 * Postgres storage for check-ins.
 *
 * Written against the smallest thing both drivers share, `query(text, params)`
 * returning `{ rows }`, so the same SQL runs on PGlite (local, tests) and on
 * node-postgres (production).
 */

export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

/** The stored check-in for that day was edited after the one that just arrived. */
export class StaleCheckInError extends Error {}

export interface CheckInStore {
  /**
   * Create the day's check-in, or replace it if one exists.
   *
   * `editedAt` is when the participant made this edit. A request can arrive
   * late, after a newer edit was stored, and is refused with StaleCheckInError.
   * Without it, the edit counts as made now.
   */
  upsert(input: CheckInInput, editedAt?: string): Promise<{ checkIn: CheckIn; created: boolean }>;
  /** Oldest first. `from` and `to` are inclusive. */
  list(participantId: string, range?: { from?: string; to?: string }): Promise<CheckIn[]>;
  /** Delete every check-in of one participant. */
  clear(participantId: string): Promise<void>;
}

export const MIGRATIONS = [
  `create table if not exists check_ins (
     id             uuid primary key default gen_random_uuid(),
     participant_id text not null check (participant_id ~ '^p_[a-z0-9]{4,32}$'),
     date           date not null,
     schema_version text not null,
     answers        jsonb not null,
     recorded_at    timestamptz not null default now(),
     unique (participant_id, date)
   )`,
  `alter table check_ins add column if not exists edited_at timestamptz not null default now()`,
];

// Dates and timestamps come back as text so both drivers return identical
// values and nothing passes through a JavaScript Date and a time zone.
const COLUMNS = `
  id::text                                                              as id,
  participant_id                                                        as "participantId",
  to_char(date, 'YYYY-MM-DD')                                           as date,
  schema_version                                                        as "schemaVersion",
  answers,
  to_char(recorded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "recordedAt"`;

/**
 * Rows are parsed on the way out as well as on the way in. A row written by
 * an older schema version fails here, loudly, instead of reaching a client.
 */
const rowSchema = z.object({
  id: z.uuid(),
  participantId: participantIdSchema,
  date: isoDateSchema,
  schemaVersion: z.literal(SCHEMA_VERSION),
  answers: answersSchema,
  recordedAt: z.iso.datetime(),
});

function toCheckIn(row: unknown): CheckIn {
  const { answers, ...rest } = rowSchema.parse(row);
  return { ...rest, ...answers };
}

export class PostgresCheckInStore implements CheckInStore {
  constructor(private readonly db: Queryable) {}

  async migrate(): Promise<void> {
    for (const statement of MIGRATIONS) await this.db.query(statement);
  }

  async upsert(input: CheckInInput, editedAt?: string) {
    // `xmax = 0` is true only for a row this statement inserted, which lets
    // one round trip report whether the day was created or replaced. A device
    // clock that runs ahead is capped at now, so it cannot block later edits.
    const { rows } = await this.db.query(
      `insert into check_ins (participant_id, date, schema_version, answers, edited_at)
       values ($1, $2::date, $3, $4::jsonb, least(coalesce($5::timestamptz, now()), now()))
       on conflict (participant_id, date) do update
         set answers = excluded.answers,
             schema_version = excluded.schema_version,
             recorded_at = now(),
             edited_at = excluded.edited_at
         where check_ins.edited_at <= excluded.edited_at
       returning ${COLUMNS}, (xmax = 0) as created`,
      [input.participantId, input.date, input.schemaVersion, JSON.stringify(pickAnswers(input)), editedAt ?? null],
    );
    if (rows.length === 0) throw new StaleCheckInError(`A newer check-in is stored for ${input.date}`);
    const row = rows[0] as { created: boolean };
    return { checkIn: toCheckIn(row), created: row.created === true };
  }

  async clear(participantId: string) {
    await this.db.query("delete from check_ins where participant_id = $1", [participantId]);
  }

  async list(participantId: string, range: { from?: string; to?: string } = {}) {
    const { rows } = await this.db.query(
      `select ${COLUMNS}
         from check_ins
        where participant_id = $1
          and ($2::date is null or date >= $2::date)
          and ($3::date is null or date <= $3::date)
        order by date asc`,
      [participantId, range.from ?? null, range.to ?? null],
    );
    return rows.map(toCheckIn);
  }
}
