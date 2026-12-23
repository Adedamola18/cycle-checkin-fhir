"use client";

import type { CycleSummary } from "@/lib/cycles";
import { addDays, diffDays, eachDay, formatDay } from "@/lib/dates";
import type { CheckIn, FlowLevel } from "@/lib/schema/check-in";
import { FLOW_LABELS } from "@/lib/schema/labels";

/**
 * The last four weeks as a row of bars.
 *
 * Height and colour both carry the bleeding level, so the strip still reads
 * without colour. A day with no answer is hatched at full height: missing
 * data is drawn as missing, not left to look like "none".
 */

export const STRIP_DAYS = 28;

const BAR: Record<FlowLevel, string> = {
  none: "h-[6px] bg-flow-none",
  spotting: "h-[14px] bg-flow-spotting",
  light: "h-[26px] bg-flow-light",
  medium: "h-[40px] bg-flow-medium",
  heavy: "h-[56px] bg-flow-heavy",
};

function describeDay(date: string, checkIn: CheckIn | undefined, isToday: boolean): string {
  const day = isToday ? "Today" : formatDay(date);
  if (!checkIn) return `${day}: no check-in. Select to fill it in.`;
  if (checkIn.flow === null) return `${day}: bleeding not answered. Select to edit.`;
  return `${day}: ${FLOW_LABELS[checkIn.flow].toLowerCase()} bleeding. Select to edit.`;
}

/** One sentence that says what the strip shows, including what it cannot know. */
export function describeHistory(today: string, recorded: number, cycles: CycleSummary): string {
  const coverage = `${recorded} of ${STRIP_DAYS} days have a check-in.`;
  const latest = cycles.periodStarts.at(-1);
  if (!latest) return `${coverage} No period start in the record yet.`;

  const ago = diffDays(latest.date, today);
  const when = ago === 0 ? "today" : ago === 1 ? "yesterday" : `${ago} days ago`;
  return latest.confidence === "observed"
    ? `${coverage} The latest period started ${when}.`
    : `${coverage} The latest period started ${when} or earlier: the days just before it have no answer.`;
}

export function HistoryStrip({
  today,
  selected,
  history,
  cycles,
  onSelect,
}: {
  today: string;
  selected: string;
  history: CheckIn[];
  cycles: CycleSummary;
  onSelect: (date: string) => void;
}) {
  const days = eachDay(addDays(today, -(STRIP_DAYS - 1)), today);
  const byDate = new Map(history.map((checkIn) => [checkIn.date, checkIn]));
  const starts = new Map(cycles.periodStarts.map((start) => [start.date, start.confidence]));
  const recorded = days.filter((date) => byDate.has(date)).length;

  return (
    <div>
      <ol className="flex items-end gap-[3px]" aria-label="Last 28 days. Select a day to fill it in or edit it.">
        {days.map((date) => {
          const checkIn = byDate.get(date);
          const flow = checkIn?.flow ?? null;
          const start = starts.get(date);
          const isSelected = date === selected;
          return (
            <li key={date} className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onSelect(date)}
                aria-label={describeDay(date, checkIn, date === today)}
                aria-current={isSelected ? "date" : undefined}
                className="group flex w-full flex-col items-center rounded-[4px]"
              >
                <span className="flex h-3 items-center" aria-hidden="true">
                  {start ? (
                    <span
                      className={`block size-[7px] rounded-full border-[1.5px] border-ink ${
                        start === "observed" ? "bg-ink" : "bg-paper"
                      }`}
                    />
                  ) : null}
                </span>
                <span className="flex h-[56px] w-full items-end" aria-hidden="true">
                  {flow ? (
                    <span className={`block w-full rounded-[3px] ${BAR[flow]}`} />
                  ) : (
                    <span className="hatch block h-full w-full rounded-[3px] border border-dashed border-line-strong" />
                  )}
                </span>
                <span
                  className={`mt-1.5 block h-[3px] w-full rounded-full ${
                    isSelected ? "bg-action" : "bg-transparent group-hover:bg-line-strong"
                  }`}
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ol>

      <div className="mt-1 flex justify-between text-sm text-ink-soft" aria-hidden="true">
        <span>{formatDay(days[0])}</span>
        <span>Today</span>
      </div>

      <p className="mt-3 text-[0.9375rem] leading-snug">{describeHistory(today, recorded, cycles)}</p>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-ink-soft">
        <li className="flex items-center gap-1.5">
          <span className="flex items-end gap-[2px]" aria-hidden="true">
            <span className="block h-[5px] w-[5px] rounded-[1px] bg-flow-spotting" />
            <span className="block h-[8px] w-[5px] rounded-[1px] bg-flow-light" />
            <span className="block h-[11px] w-[5px] rounded-[1px] bg-flow-medium" />
            <span className="block h-[14px] w-[5px] rounded-[1px] bg-flow-heavy" />
          </span>
          Spotting to heavy
        </li>
        <li className="flex items-center gap-1.5">
          <span className="block h-[3px] w-[10px] rounded-[1px] bg-flow-none" aria-hidden="true" />
          No bleeding
        </li>
        <li className="flex items-center gap-1.5">
          <span
            className="hatch block h-[14px] w-[10px] rounded-[2px] border border-dashed border-line-strong"
            aria-hidden="true"
          />
          No answer
        </li>
        <li className="flex items-center gap-1.5">
          <span className="block size-[7px] rounded-full bg-ink" aria-hidden="true" />
          Period start
        </li>
        <li className="flex items-center gap-1.5">
          <span className="block size-[7px] rounded-full border-[1.5px] border-ink" aria-hidden="true" />
          Start uncertain
        </li>
      </ul>
    </div>
  );
}
