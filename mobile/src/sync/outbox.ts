import { checkInInputSchema, type CheckInInput } from "@/lib/schema/check-in";

/**
 * Check-ins on this phone, and the queue that sends them.
 *
 * One table is both: a row is the phone's record of a day, and its state says
 * whether the server has that version. So there is at most one thing to send
 * per day, and an older edit can never be sent after a newer one.
 */

/** The part of expo-sqlite this file needs. Tests pass node:sqlite instead. */
export interface Db {
  run(sql: string, params?: (string | number | null)[]): Promise<unknown>;
  all<T>(sql: string, params?: (string | number | null)[]): Promise<T[]>;
}

export type RowState = "waiting" | "sent" | "rejected";

export interface ServerIssue {
  /** JSON Pointer to the field, e.g. `/pain`. Empty when it is about the whole check-in. */
  pointer: string;
  detail: string;
}

export interface LocalCheckIn {
  checkIn: CheckInInput;
  state: RowState;
  issues: ServerIssue[];
}

export type SendResult =
  | { kind: "sent" }
  /** No connection, a timeout or a server fault. Worth trying again. */
  | { kind: "unreachable" }
  /** The server understood and refused. The same body would be refused again. */
  | { kind: "rejected"; issues: ServerIssue[] };

/** `editedAt` lets the server refuse a request that arrives after a newer edit. */
export type Send = (checkIn: CheckInInput, editedAt: string) => Promise<SendResult>;

interface Row {
  date: string;
  body: string;
  /** When this version was saved, in milliseconds. Always higher than the version before it. */
  revision: number;
  state: RowState;
  issues: string;
}

export class Outbox {
  private running: Promise<boolean> | null = null;
  private again = false;

  constructor(
    private readonly db: Db,
    private readonly send: Send,
    private readonly onChange: () => void = () => {},
  ) {}

  async migrate(): Promise<void> {
    await this.db.run(`create table if not exists check_ins (
      date     text primary key,
      body     text not null,
      revision integer not null,
      state    text not null check (state in ('waiting', 'sent', 'rejected')),
      issues   text not null default '[]'
    )`);
  }

  /** Oldest first. */
  async list(): Promise<LocalCheckIn[]> {
    const rows = await this.db.all<Row>("select * from check_ins order by date");
    return rows.map((row) => ({
      checkIn: checkInInputSchema.parse(JSON.parse(row.body)),
      state: row.state,
      issues: JSON.parse(row.issues) as ServerIssue[],
    }));
  }

  /** Resolves once the check-in is on the phone. Sending is a separate step: call `flush`. */
  async save(checkIn: CheckInInput): Promise<void> {
    await this.db.run(
      `insert into check_ins (date, body, revision, state) values (?, ?, ?, 'waiting')
       on conflict (date) do update
         set body = excluded.body, revision = max(excluded.revision, revision + 1), state = 'waiting', issues = '[]'`,
      [checkIn.date, JSON.stringify(checkIn), Date.now()],
    );
    this.onChange();
  }

  /** Add days the phone does not have. A day already on the phone always wins. */
  async importHistory(checkIns: CheckInInput[]): Promise<void> {
    for (const checkIn of checkIns) {
      await this.db.run(
        "insert or ignore into check_ins (date, body, revision, state) values (?, ?, 1, 'sent')",
        [checkIn.date, JSON.stringify(checkIn)],
      );
    }
    this.onChange();
  }

  /**
   * Send everything that is waiting, one request at a time.
   * Resolves to false if the server could not be reached.
   * Calling it while it runs does not start a second sender.
   */
  flush(): Promise<boolean> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.drain().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async drain(): Promise<boolean> {
    let reached = true;
    do {
      this.again = false;
      reached = await this.sendWaiting();
    } while (this.again);
    return reached;
  }

  private async sendWaiting(): Promise<boolean> {
    for (;;) {
      const [row] = await this.db.all<Row>(
        "select * from check_ins where state = 'waiting' order by date limit 1",
      );
      if (!row) return true;

      const result = await this.send(JSON.parse(row.body) as CheckInInput, new Date(row.revision).toISOString());
      if (result.kind === "unreachable") return false;

      // Only the version that was sent changes state. If the participant edited
      // the day meanwhile, the revision differs, the row stays waiting and the
      // loop sends the newer version next.
      await this.db.run("update check_ins set state = ?, issues = ? where date = ? and revision = ?", [
        result.kind,
        JSON.stringify(result.kind === "rejected" ? result.issues : []),
        row.date,
        row.revision,
      ]);
      this.onChange();
    }
  }
}
