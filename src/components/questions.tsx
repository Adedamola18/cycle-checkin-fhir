"use client";

import type { ReactNode } from "react";

/**
 * Building blocks for the check-in form.
 *
 * Every choice is a native radio or checkbox with the visible control drawn
 * on its label, so keyboard and screen-reader behaviour come from the browser.
 */

export function Question({
  id,
  label,
  hint,
  error,
  answered,
  onClear,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  answered: boolean;
  onClear: () => void;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-line py-5 first:border-t-0 first:pt-0">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <div>
          <h2 id={`${id}-label`} className="text-[1.0625rem] font-semibold leading-snug">
            {label}
          </h2>
          {hint ? (
            <p id={`${id}-hint`} className="mt-0.5 text-sm text-ink-soft">
              {hint}
            </p>
          ) : null}
        </div>
        {answered ? (
          <button
            type="button"
            onClick={onClear}
            className="shrink-0 rounded text-sm text-ink-soft underline underline-offset-4 hover:text-ink"
            aria-label={`Clear answer for ${label}`}
          >
            Clear
          </button>
        ) : null}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-2 text-sm font-medium text-alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

/** ids a group should point at so its label, hint and error are announced. */
export function describedBy(id: string, hint?: string, error?: string): string | undefined {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

const CHOICE_BASE =
  "flex min-h-11 cursor-pointer select-none items-center justify-center rounded-[10px] border border-line-strong bg-surface px-1 text-center leading-tight transition-colors duration-100 hover:border-action peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-action";

const CHOICE_CHECKED = "peer-checked:border-action peer-checked:bg-action peer-checked:font-semibold peer-checked:text-white";

export interface Choice<T> {
  value: T;
  label: string;
  /** Read out instead of the label when the label alone is ambiguous, e.g. "3 of 5". */
  spoken?: string;
  /** Replaces the default selected style. */
  checkedClass?: string;
  adornment?: ReactNode;
}

export function RadioRow<T extends string | number>({
  id,
  name,
  choices,
  value,
  onChange,
  describedById,
  invalid,
  columnsClass,
  textClass = "text-[0.9375rem]",
}: {
  id: string;
  name: string;
  choices: Choice<T>[];
  value: T | null;
  onChange: (value: T) => void;
  describedById?: string;
  invalid?: boolean;
  columnsClass: string;
  textClass?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-labelledby={`${id}-label`}
      aria-describedby={describedById}
      aria-invalid={invalid || undefined}
      className={`grid gap-1.5 ${columnsClass}`}
    >
      {choices.map((choice) => (
        <label key={String(choice.value)} className="relative block">
          <input
            type="radio"
            name={name}
            value={String(choice.value)}
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
            aria-label={choice.spoken}
            className="peer sr-only"
          />
          <span className={`${CHOICE_BASE} ${textClass} ${choice.checkedClass ?? CHOICE_CHECKED}`}>
            {choice.adornment}
            {choice.label}
          </span>
        </label>
      ))}
    </div>
  );
}

export function CheckChip({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="relative block">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span className={`${CHOICE_BASE} ${CHOICE_CHECKED} rounded-full px-3.5 text-[0.9375rem]`}>{label}</span>
    </label>
  );
}

/** Words under the two ends of a numeric scale. */
export function Anchors({ low, high }: { low: string; high: string }) {
  return (
    <div className="mt-1.5 flex justify-between text-sm text-ink-soft" aria-hidden="true">
      <span>{low}</span>
      <span>{high}</span>
    </div>
  );
}
