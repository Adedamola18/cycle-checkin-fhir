"use client";

import Link from "next/link";
import { useState } from "react";
import type { Bundle } from "fhir/r4";
import { DEMO_PARTICIPANT_ID } from "@/lib/demo";
import type { FieldIssue } from "@/lib/schema/check-in";

/**
 * Shows the reviewer what the answers on the left turn into: the JSON body
 * the form sends, and the FHIR Bundle the server would export for it. Both
 * are computed in the browser from the same code the server runs.
 */

type Tab = "record" | "fhir";

/** Lines that carry an unanswered question get a highlight, so they are easy to find. */
function isAbsenceLine(line: string, tab: Tab): boolean {
  if (tab === "record") return /: null,?$/.test(line);
  return line.includes('"dataAbsentReason"') || line.includes('"asked-declined"');
}

function Json({ value, tab }: { value: unknown; tab: Tab }) {
  const lines = JSON.stringify(value, null, 2).split("\n");
  return (
    <pre
      tabIndex={0}
      aria-label={tab === "record" ? "Check-in record as JSON" : "FHIR Bundle as JSON"}
      className="max-h-[26rem] overflow-auto rounded-[10px] border border-line bg-surface p-3 font-mono text-[0.8125rem] leading-[1.55] lg:max-h-[calc(100vh-21rem)]"
    >
      <code>
        {lines.map((line, index) => (
          <span key={index} className={isAbsenceLine(line, tab) ? "block bg-mark" : "block"}>
            {line || " "}
          </span>
        ))}
      </code>
    </pre>
  );
}

export function OutputPanel({
  record,
  bundle,
  issues,
  summary,
}: {
  record: unknown;
  bundle: Bundle | null;
  issues: FieldIssue[];
  summary: { total: number; absent: number; localCoded: number } | null;
}) {
  const [tab, setTab] = useState<Tab>("fhir");

  const tabClass = (name: Tab) =>
    `rounded-full border px-3.5 py-1.5 text-[0.9375rem] ${
      tab === name
        ? "border-action bg-action font-semibold text-white"
        : "border-line-strong bg-surface hover:border-action"
    }`;

  return (
    <aside aria-labelledby="output-heading">
      <h2 id="output-heading" className="text-xl font-bold leading-tight tracking-[-0.01em]">
        What this check-in becomes
      </h2>
      <p className="mt-1.5 max-w-[60ch] text-[0.9375rem] text-ink-soft">
        The form, the API and the export read one schema. An unanswered question stays unanswered
        all the way to FHIR; it is never turned into zero or none.
      </p>

      <div className="mt-4 flex gap-2" role="tablist" aria-label="Output format">
        <button
          type="button"
          role="tab"
          id="tab-fhir"
          aria-selected={tab === "fhir"}
          aria-controls="output-panel"
          onClick={() => setTab("fhir")}
          className={tabClass("fhir")}
        >
          FHIR Bundle
        </button>
        <button
          type="button"
          role="tab"
          id="tab-record"
          aria-selected={tab === "record"}
          aria-controls="output-panel"
          onClick={() => setTab("record")}
          className={tabClass("record")}
        >
          Record sent to the API
        </button>
      </div>

      <div id="output-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="mt-3">
        {tab === "record" ? (
          <>
            <p className="mb-2 text-sm text-ink-soft">
              Highlighted lines are questions left unanswered. They are sent as null, on purpose.
            </p>
            <Json value={record} tab="record" />
          </>
        ) : bundle && summary ? (
          <>
            <p className="mb-2 text-sm text-ink-soft" aria-live="polite">
              {summary.total} Observations. {summary.absent} keep an unanswered question (highlighted).{" "}
              {summary.localCoded} use a local code, defined in the local CodeSystem.
            </p>
            <Json value={bundle} tab="fhir" />
          </>
        ) : (
          <div className="rounded-[10px] border border-dashed border-line-strong p-4 text-[0.9375rem]">
            {issues.length === 1 && issues[0].path === "" ? (
              <p>Answer any question and the FHIR output appears here.</p>
            ) : (
              <>
                <p className="font-semibold">The record does not pass the schema yet, so there is nothing to export.</p>
                <ul className="mt-2 list-disc pl-5 text-ink-soft">
                  {issues.map((issue) => (
                    <li key={`${issue.pointer}-${issue.message}`}>
                      <span className="font-mono text-[0.8125rem]">{issue.pointer || "/"}</span> {issue.message}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[0.9375rem]">
        <li>
          <Link href="/mapping" className="underline underline-offset-4">
            Which answers have a standard code
          </Link>
        </li>
        <li>
          <a href="/api/schema" className="underline underline-offset-4">
            JSON Schema
          </a>
        </li>
        <li>
          <a href={`/api/export/fhir?participantId=${DEMO_PARTICIPANT_ID}`} className="underline underline-offset-4">
            Full FHIR export
          </a>
        </li>
        <li>
          <a href={`/api/cycles?participantId=${DEMO_PARTICIPANT_ID}`} className="underline underline-offset-4">
            Derived cycles
          </a>
        </li>
        <li>
          <a href="/api/export/code-system" className="underline underline-offset-4">
            Local CodeSystem
          </a>
        </li>
      </ul>
    </aside>
  );
}
