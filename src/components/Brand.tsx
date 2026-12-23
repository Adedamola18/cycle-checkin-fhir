/** The open cycle mark and the name. The same shape is the tab icon in src/app/icon.svg. */
export function Brand() {
  return (
    <span className="flex items-center gap-2.5 font-bold">
      <svg viewBox="140 150 740 724" className="size-7" aria-hidden="true">
        <path
          d="M723 327A280 280 0 1 0 723 697"
          fill="none"
          stroke="var(--color-action)"
          strokeWidth="128"
          strokeLinecap="round"
        />
        <circle cx="792" cy="512" r="72" fill="#cf4b63" />
      </svg>
      Cycle check-in
    </span>
  );
}
