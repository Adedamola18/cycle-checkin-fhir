import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/Brand";
import { FIELD_MAPPINGS, SYSTEM, type Standing } from "@/lib/fhir/terminology";

export const metadata: Metadata = {
  title: "Which answers have a standard code",
  description: "Every check-in answer, the code it is exported with, and whether that code is a published standard.",
};

const SYSTEM_NAME: Record<string, string> = {
  [SYSTEM.snomed]: "SNOMED CT",
  [SYSTEM.loinc]: "LOINC",
  [SYSTEM.phrPghd]: "HL7 PHR draft",
  [SYSTEM.local]: "Local",
};

const STANDING: Record<Standing, { label: string; swatch: string }> = {
  standard: { label: "Published codes throughout", swatch: "bg-ink" },
  partial: { label: "Question coded, answers local", swatch: "bg-[linear-gradient(90deg,var(--color-ink)_50%,transparent_50%)]" },
  local: { label: "Local code", swatch: "hatch" },
};

const count = (standing: Standing) => FIELD_MAPPINGS.filter((m) => m.standing === standing).length;

export default function MappingPage() {
  return (
    <div className="mx-auto max-w-[56rem] px-4 pb-16 pt-5 sm:px-8">
      <nav aria-label="Site" className="mb-8 flex items-center justify-between gap-4 text-[0.9375rem]">
        <Brand />
        <Link href="/" className="underline underline-offset-4">
          Back to the check-in
        </Link>
      </nav>

      <main>
        <h1 className="max-w-[18ch] text-[2rem] font-extrabold leading-[1.08] tracking-[-0.02em] sm:text-[2.5rem]">
          Which answers have a standard code
        </h1>
        <p className="mt-3 max-w-[62ch] text-ink-soft">
          Each answer is exported as a FHIR Observation. This page is generated from the same table
          the exporter reads, so it cannot disagree with the export.
        </p>

        <p className="mt-6 max-w-[62ch] text-lg leading-snug">
          Of the {FIELD_MAPPINGS.length} kinds of Observation, {count("standard")} use published codes
          for both the question and the answer, {count("partial")} has a published code for the
          question only, and {count("local")} are exported with a local code. The notes say why.
        </p>

        <ol className="mt-8 border-t border-line-strong">
          {FIELD_MAPPINGS.map((mapping) => (
            <li key={mapping.field} className="grid gap-x-8 gap-y-3 border-b border-line-strong py-6 sm:grid-cols-[14rem_minmax(0,1fr)]">
              <div>
                <h2 className="text-[1.0625rem] font-semibold leading-snug">{mapping.question}</h2>
                <p className="mt-0.5 font-mono text-[0.8125rem] text-ink-soft">{mapping.field}</p>
                <p className="mt-3 flex items-center gap-2 text-sm">
                  <span
                    className={`block size-3 shrink-0 rounded-[3px] border border-ink ${STANDING[mapping.standing].swatch}`}
                    aria-hidden="true"
                  />
                  {STANDING[mapping.standing].label}
                </p>
              </div>

              <div className="min-w-0">
                <ul className="space-y-1">
                  {mapping.codes.map((code) => (
                    <li key={`${code.system}|${code.code}`} className="flex flex-wrap items-baseline gap-x-2 text-[0.9375rem]">
                      <span className="text-ink-soft">{SYSTEM_NAME[code.system] ?? code.system}</span>
                      <span className="font-mono text-[0.8125rem]">{code.code}</span>
                      <span>{code.display}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[0.9375rem]">
                  <span className="text-ink-soft">Value: </span>
                  {mapping.value}
                </p>
                <p className="mt-2 max-w-[62ch] text-[0.9375rem] text-ink-soft">{mapping.note}</p>
                {mapping.sources.length > 0 ? (
                  <p className="mt-2 text-sm">
                    <span className="text-ink-soft">Checked against: </span>
                    {mapping.sources.map((source, index) => (
                      <span key={source.url}>
                        {index > 0 ? ", " : ""}
                        <a href={source.url} className="underline underline-offset-4" rel="noreferrer">
                          {source.label}
                        </a>
                      </span>
                    ))}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>

        <p className="mt-6 max-w-[62ch] text-[0.9375rem] text-ink-soft">
          A question left unanswered is exported with no value and the reason{" "}
          <span className="font-mono text-[0.8125rem]">asked-declined</span> from HL7&rsquo;s
          data-absent-reason codes. The SNOMED CT and LOINC codes were looked up on HL7&rsquo;s public terminology server and
          are active. A terminology specialist has not reviewed them.
        </p>
      </main>
    </div>
  );
}
