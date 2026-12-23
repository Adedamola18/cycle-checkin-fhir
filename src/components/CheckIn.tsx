"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { deriveCycles } from "@/lib/cycles";
import { addDays, formatDay, localToday } from "@/lib/dates";
import { DEMO_PARTICIPANT_ID } from "@/lib/demo";
import { summarize, toFhirBundle, toObservations } from "@/lib/fhir/to-fhir";
import {
  ANSWER_KEYS,
  FLOW_LEVELS,
  SCHEMA_VERSION,
  SEVERITIES,
  SYMPTOM_CODES,
  parseCheckIn,
  type CheckIn as SavedCheckIn,
  type FieldIssue,
  type FlowLevel,
  type Severity,
  type SymptomCode,
} from "@/lib/schema/check-in";
import {
  FLOW_LABELS,
  SCALE_QUESTIONS,
  SEVERITY_LABELS,
  SYMPTOM_LABELS,
  type ScaleQuestion,
} from "@/lib/schema/labels";
import { HistoryStrip, STRIP_DAYS } from "./HistoryStrip";
import { OutputPanel } from "./OutputPanel";
import { Anchors, CheckChip, Question, RadioRow, describedBy, type Choice } from "./questions";

/** History is fetched further back than the strip shows, so cycle starts near its left edge are known. */
const HISTORY_DAYS = 60;

// --- Form state --------------------------------------------------------------

/**
 * What the participant has entered so far. `null` (or "" for the text field)
 * means "not answered", and is sent to the API as null, never as a default.
 */
interface Draft {
  flow: FlowLevel | null;
  /** null = not answered, [] = "none today". Severity may be missing while a symptom is being added. */
  symptoms: { code: SymptomCode; severity?: Severity }[] | null;
  pain: number | null;
  energy: number | null;
  sleepQuality: number | null;
  mood: number | null;
  /** Raw text, so "seven" reaches the schema and is rejected instead of silently becoming empty. */
  sleepHours: string;
}

const EMPTY: Draft = {
  flow: null,
  symptoms: null,
  pain: null,
  energy: null,
  sleepQuality: null,
  mood: null,
  sleepHours: "",
};

function draftFrom(checkIn: SavedCheckIn | undefined): Draft {
  if (!checkIn) return EMPTY;
  return {
    flow: checkIn.flow,
    symptoms: checkIn.symptoms,
    pain: checkIn.pain,
    energy: checkIn.energy,
    sleepQuality: checkIn.sleepQuality,
    mood: checkIn.mood,
    sleepHours: checkIn.sleepHours === null ? "" : String(checkIn.sleepHours),
  };
}

/** The body the form would send. Deliberately untyped: the schema decides whether it is valid. */
function toRecord(draft: Draft, date: string) {
  const hours = draft.sleepHours.trim();
  const parsedHours = Number(hours);
  return {
    schemaVersion: SCHEMA_VERSION,
    participantId: DEMO_PARTICIPANT_ID,
    date,
    flow: draft.flow,
    symptoms: draft.symptoms,
    pain: draft.pain,
    energy: draft.energy,
    sleepQuality: draft.sleepQuality,
    mood: draft.mood,
    sleepHours: hours === "" ? null : Number.isNaN(parsedHours) ? hours : parsedHours,
  };
}

// --- Choices -----------------------------------------------------------------

const FLOW_CHECKED: Record<FlowLevel, string> = {
  none: "peer-checked:border-ink peer-checked:bg-flow-none peer-checked:font-semibold",
  spotting: "peer-checked:border-ink peer-checked:bg-flow-spotting peer-checked:font-semibold",
  light: "peer-checked:border-ink peer-checked:bg-flow-light peer-checked:font-semibold",
  medium: "peer-checked:border-flow-medium peer-checked:bg-flow-medium peer-checked:font-semibold peer-checked:text-white",
  heavy: "peer-checked:border-flow-heavy peer-checked:bg-flow-heavy peer-checked:font-semibold peer-checked:text-white",
};

const FLOW_CHOICES: Choice<FlowLevel>[] = FLOW_LEVELS.map((level) => ({
  value: level,
  label: FLOW_LABELS[level],
  checkedClass: FLOW_CHECKED[level],
}));

const PAIN_CHOICES: Choice<number>[] = Array.from({ length: 11 }, (_, n) => ({
  value: n,
  label: String(n),
  spoken: n === 0 ? "0, no pain" : n === 10 ? "10, worst imaginable" : undefined,
}));

const SEVERITY_CHOICES: Choice<Severity>[] = SEVERITIES.map((severity) => ({
  value: severity,
  label: SEVERITY_LABELS[severity],
}));

// --- Client-only "today" -----------------------------------------------------

const subscribeToNothing = () => () => {};

/** The device's calendar day. null on the server and during hydration, so the two always match. */
function useLocalToday(): string | null {
  return useSyncExternalStore(
    subscribeToNothing,
    () => localToday(),
    () => null,
  );
}

export function CheckIn() {
  const today = useLocalToday();
  if (!today) {
    return (
      <p className="text-ink-soft" aria-live="polite">
        Loading today&rsquo;s check-in.
      </p>
    );
  }
  return <CheckInForm today={today} />;
}

// --- The form ----------------------------------------------------------------

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; date: string; replaced: boolean }
  | { kind: "failed" };

function CheckInForm({ today }: { today: string }) {
  const [date, setDate] = useState(today);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [history, setHistory] = useState<SavedCheckIn[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const errorSummary = useRef<HTMLDivElement>(null);
  // What the history request needs to know when it finally resolves.
  const latest = useRef({ date, dirty });

  useEffect(() => {
    latest.current = { date, dirty };
  }, [date, dirty]);

  // Load recent history once. If the selected day already has a check-in and
  // nothing has been typed yet, open it for editing.
  useEffect(() => {
    let cancelled = false;
    const from = addDays(today, -(HISTORY_DAYS - 1));
    fetch(`/api/check-ins?participantId=${DEMO_PARTICIPANT_ID}&from=${from}`)
      .then((response) => {
        if (!response.ok) throw new Error(`History request failed: ${response.status}`);
        return response.json() as Promise<{ data: SavedCheckIn[] }>;
      })
      .then(({ data }) => {
        if (cancelled) return;
        setHistory(data);
        const { date: selected, dirty: touched } = latest.current;
        if (!touched) setDraft(draftFrom(data.find((checkIn) => checkIn.date === selected)));
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [today]);

  const saved = history?.find((checkIn) => checkIn.date === date);
  const cycles = useMemo(() => deriveCycles(history ?? [], today), [history, today]);

  const record = useMemo(() => toRecord(draft, date), [draft, date]);
  const parsed = useMemo(() => parseCheckIn(record), [record]);
  const observations = useMemo(
    () =>
      parsed.ok
        ? toObservations({
            ...parsed.value,
            id: saved?.id ?? "draft",
            recordedAt: dirty ? undefined : saved?.recordedAt,
          })
        : null,
    [parsed, saved, dirty],
  );
  const bundle = useMemo(
    () =>
      parsed.ok
        ? toFhirBundle([
            { ...parsed.value, id: saved?.id ?? "draft", recordedAt: dirty ? undefined : saved?.recordedAt },
          ])
        : null,
    [parsed, saved, dirty],
  );

  const answeredCount = ANSWER_KEYS.filter((key) => record[key] !== null).length;

  const errorFor = (path: string) => issues.find((issue) => issue.path === path)?.message;
  const formError = errorFor("");

  const update = useCallback((patch: Partial<Draft>, clearPaths: string[]) => {
    setDraft((current) => ({ ...current, ...patch }));
    setDirty(true);
    setStatus({ kind: "idle" });
    setIssues((current) =>
      current.filter(
        (issue) => issue.path !== "" && !clearPaths.some((p) => issue.path === p || issue.path.startsWith(`${p}.`)),
      ),
    );
  }, []);

  function selectDate(next: string) {
    if (!next || next === date) return;
    setDate(next);
    setDraft(draftFrom(history?.find((checkIn) => checkIn.date === next)));
    setDirty(false);
    setIssues([]);
    setStatus({ kind: "idle" });
  }

  function toggleSymptom(code: SymptomCode, checked: boolean) {
    const current = draft.symptoms ?? [];
    const next = checked ? [...current, { code }] : current.filter((symptom) => symptom.code !== code);
    // Unticking the last symptom returns the question to "not answered";
    // it does not quietly turn into "no symptoms".
    update({ symptoms: next.length > 0 ? next : null }, ["symptoms"]);
  }

  function setSeverity(code: SymptomCode, severity: Severity) {
    update(
      {
        symptoms: (draft.symptoms ?? []).map((symptom) =>
          symptom.code === code ? { ...symptom, severity } : symptom,
        ),
      },
      ["symptoms"],
    );
  }

  function setScale(key: ScaleQuestion["key"], value: number | null) {
    update({ [key]: value } as Partial<Draft>, [key]);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const result = parseCheckIn(record);
    if (!result.ok) {
      setIssues(result.issues);
      requestAnimationFrame(() => errorSummary.current?.focus());
      return;
    }

    setStatus({ kind: "saving" });
    try {
      const response = await fetch("/api/check-ins", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(result.value),
      });

      if (response.status === 422) {
        // The server ran the same schema and disagreed, most likely about the date.
        const body = (await response.json()) as { errors: { pointer: string; detail: string }[] };
        setIssues(
          body.errors.map((error) => ({
            pointer: error.pointer,
            path: error.pointer.split("/").slice(1).join("."),
            message: error.detail,
          })),
        );
        setStatus({ kind: "idle" });
        requestAnimationFrame(() => errorSummary.current?.focus());
        return;
      }
      if (!response.ok) throw new Error(`Save failed: ${response.status}`);

      const { data } = (await response.json()) as { data: SavedCheckIn };
      setHistory((current) =>
        [...(current ?? []).filter((checkIn) => checkIn.date !== data.date), data].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      );
      setDraft(draftFrom(data));
      setDirty(false);
      setIssues([]);
      setStatus({ kind: "saved", date: data.date, replaced: response.status === 200 });
    } catch {
      setStatus({ kind: "failed" });
    }
  }

  const isToday = date === today;
  const selectedSymptoms = draft.symptoms ?? [];
  const noSymptoms = draft.symptoms !== null && draft.symptoms.length === 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,33rem)_minmax(0,1fr)]">
      <div className="min-w-0">
        <header>
          <h1 className="text-[2rem] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[2.5rem]">
            {isToday ? "Today’s check-in" : `Check-in for ${formatDay(date)}`}
          </h1>
          <p className="mt-2 text-ink-soft">
            Answer what you can. Anything you leave out is saved as not answered.
          </p>
        </header>

        <div className="mt-6">
          {history ? (
            <HistoryStrip today={today} selected={date} history={history} cycles={cycles} onSelect={selectDate} />
          ) : loadFailed ? (
            <p className="rounded-[10px] border border-line-strong bg-surface p-3 text-[0.9375rem]">
              The last {STRIP_DAYS} days could not be loaded. You can still save today&rsquo;s check-in.
            </p>
          ) : (
            <div className="hatch h-[56px] rounded-[4px] opacity-50" aria-label="Loading the last 28 days" role="img" />
          )}
        </div>

        <form onSubmit={save} noValidate className="mt-8 rounded-2xl border border-line bg-surface p-3.5 sm:p-6">
          {issues.length > 0 ? (
            <div
              ref={errorSummary}
              tabIndex={-1}
              role="alert"
              className="mb-5 rounded-[10px] border border-alert bg-alert-wash p-3 text-[0.9375rem]"
            >
              <p className="font-semibold text-alert">
                {issues.length === 1 ? "One answer needs a look" : `${issues.length} answers need a look`}
              </p>
              <ul className="mt-1 list-disc pl-5">
                {issues.map((issue) => (
                  <li key={`${issue.pointer}-${issue.message}`}>{issue.message}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <section className="pb-5">
            <label htmlFor="date" className="block text-[1.0625rem] font-semibold">
              Day
            </label>
            <input
              id="date"
              type="date"
              value={date}
              max={today}
              onChange={(event) => selectDate(event.target.value)}
              aria-describedby={errorFor("date") ? "date-error" : undefined}
              aria-invalid={errorFor("date") ? true : undefined}
              className="mt-2 min-h-11 rounded-[10px] border border-line-strong bg-surface px-3 text-base"
            />
            {errorFor("date") ? (
              <p id="date-error" className="mt-2 text-sm font-medium text-alert">
                {errorFor("date")}
              </p>
            ) : null}
          </section>

          <Question
            id="flow"
            label="Bleeding"
            error={errorFor("flow")}
            answered={draft.flow !== null}
            onClear={() => update({ flow: null }, ["flow"])}
          >
            <RadioRow
              id="flow"
              name="flow"
              choices={FLOW_CHOICES}
              value={draft.flow}
              onChange={(flow) => update({ flow }, ["flow"])}
              describedById={describedBy("flow", undefined, errorFor("flow"))}
              invalid={Boolean(errorFor("flow"))}
              columnsClass="grid-cols-[repeat(5,auto)]"
              textClass="px-1.5 text-[0.875rem] sm:text-[0.9375rem]"
            />
          </Question>

          <Question
            id="symptoms"
            label="Symptoms"
            hint="Pick any that apply, then how strong each one was."
            error={errorFor("symptoms")}
            answered={draft.symptoms !== null}
            onClear={() => update({ symptoms: null }, ["symptoms"])}
          >
            <div
              role="group"
              aria-labelledby="symptoms-label"
              aria-describedby={describedBy("symptoms", "hint", errorFor("symptoms"))}
              className="flex flex-wrap gap-1.5"
            >
              {SYMPTOM_CODES.map((code) => (
                <CheckChip
                  key={code}
                  label={SYMPTOM_LABELS[code]}
                  checked={selectedSymptoms.some((symptom) => symptom.code === code)}
                  onChange={(checked) => toggleSymptom(code, checked)}
                />
              ))}
              <CheckChip
                label="None today"
                checked={noSymptoms}
                onChange={(checked) => update({ symptoms: checked ? [] : null }, ["symptoms"])}
              />
            </div>

            {selectedSymptoms.length > 0 ? (
              <ul className="mt-4 space-y-3">
                {selectedSymptoms.map((symptom, index) => {
                  const id = `severity-${symptom.code}`;
                  const error = errorFor(`symptoms.${index}.severity`);
                  return (
                    <li key={symptom.code}>
                      <p id={`${id}-label`} className="mb-1.5 text-[0.9375rem] font-medium">
                        {SYMPTOM_LABELS[symptom.code]}
                      </p>
                      <RadioRow
                        id={id}
                        name={id}
                        choices={SEVERITY_CHOICES}
                        value={symptom.severity ?? null}
                        onChange={(severity) => setSeverity(symptom.code, severity)}
                        describedById={error ? `${id}-error` : undefined}
                        invalid={Boolean(error)}
                        columnsClass="grid-cols-3"
                      />
                      {error ? (
                        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-alert">
                          {error}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </Question>

          <Question
            id="pain"
            label="Pain"
            error={errorFor("pain")}
            answered={draft.pain !== null}
            onClear={() => update({ pain: null }, ["pain"])}
          >
            <RadioRow
              id="pain"
              name="pain"
              choices={PAIN_CHOICES}
              value={draft.pain}
              onChange={(pain) => update({ pain }, ["pain"])}
              describedById={describedBy("pain", undefined, errorFor("pain"))}
              invalid={Boolean(errorFor("pain"))}
              columnsClass="grid-cols-11"
            />
            <Anchors low="No pain" high="Worst imaginable" />
          </Question>

          {SCALE_QUESTIONS.map((scale) => (
            <Question
              key={scale.key}
              id={scale.key}
              label={scale.label}
              error={errorFor(scale.key)}
              answered={draft[scale.key] !== null}
              onClear={() => setScale(scale.key, null)}
            >
              <RadioRow
                id={scale.key}
                name={scale.key}
                choices={[1, 2, 3, 4, 5].map((n) => ({
                  value: n,
                  label: String(n),
                  spoken:
                    n === 1 ? `1, ${scale.low.toLowerCase()}` : n === 5 ? `5, ${scale.high.toLowerCase()}` : undefined,
                }))}
                value={draft[scale.key]}
                onChange={(value) => setScale(scale.key, value)}
                describedById={describedBy(scale.key, undefined, errorFor(scale.key))}
                invalid={Boolean(errorFor(scale.key))}
                columnsClass="grid-cols-5"
              />
              <Anchors low={scale.low} high={scale.high} />
            </Question>
          ))}

          <Question
            id="sleepHours"
            label="Hours slept"
            hint="Last night, to the nearest half hour."
            error={errorFor("sleepHours")}
            answered={draft.sleepHours.trim() !== ""}
            onClear={() => update({ sleepHours: "" }, ["sleepHours"])}
          >
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={draft.sleepHours}
              onChange={(event) => update({ sleepHours: event.target.value }, ["sleepHours"])}
              aria-labelledby="sleepHours-label"
              aria-describedby={describedBy("sleepHours", "hint", errorFor("sleepHours"))}
              aria-invalid={errorFor("sleepHours") ? true : undefined}
              placeholder="7.5"
              className="min-h-11 w-28 rounded-[10px] border border-line-strong bg-surface px-3 text-base placeholder:text-line-strong"
            />
          </Question>

          <div className="border-t border-line pt-5">
            <p className="text-[0.9375rem] text-ink-soft">
              {answeredCount} of {ANSWER_KEYS.length} answered.
              {answeredCount < ANSWER_KEYS.length
                ? " The rest are saved as not answered, never as zero."
                : ""}
              {saved ? " Saving replaces the check-in already stored for this day." : ""}
            </p>
            {formError ? <p className="mt-2 text-sm font-medium text-alert">{formError}</p> : null}

            <button
              type="submit"
              disabled={status.kind === "saving"}
              className="mt-3 min-h-12 w-full rounded-[10px] bg-action px-5 text-base font-semibold text-white hover:bg-ink disabled:opacity-60 sm:w-auto"
            >
              {status.kind === "saving" ? "Saving check-in" : "Save check-in"}
            </button>

            <p className="mt-3 min-h-6 text-[0.9375rem]" role="status" aria-live="polite">
              {status.kind === "saved"
                ? `Check-in saved for ${status.date === today ? "today" : formatDay(status.date)}.${
                    status.replaced ? " It replaced the earlier one." : ""
                  }`
                : status.kind === "failed"
                  ? "Check-in not saved. Your answers are still here: check the connection and save again."
                  : ""}
            </p>
          </div>
        </form>

        <p className="mt-4 text-sm text-ink-soft">
          Demo participant with generated history. Nothing here is medical advice, and no real
          person&rsquo;s data is stored.
        </p>
      </div>

      <div className="min-w-0 lg:sticky lg:top-8 lg:self-start">
        <OutputPanel
          record={record}
          bundle={bundle}
          issues={parsed.ok ? [] : parsed.issues}
          summary={observations ? summarize(observations) : null}
        />
      </div>
    </div>
  );
}
